/**
 * Reads the open and forthcoming calls of the EU Funding & Tenders portal
 * from its search API. No model takes part. The API is not documented, so
 * every field is read with care and a call that lacks an id or a title is
 * left out. Its deadlines carry a day and no time of day.
 */
import { z } from "zod";
import type { Ports } from "../ports.js";
import {
  isCalendarDay,
  problemOf,
  webLink,
  type FoundCall,
  type Reading,
} from "./found.js";

export const EU_SEARCH_URL =
  "https://api.tech.ec.europa.eu/search-api/prod/rest/search";
const TOPIC_PAGE =
  "https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/opportunities/topic-details/";
const PAGE_SIZE = 100;
/** Far more pages than the portal has, so a broken total can't loop forever. */
const MOST_PAGES = 40;

/** Calls for proposals, and calls for funding through funded projects. */
const TYPES_WANTED = ["1", "8"];
const FORTHCOMING = "31094501";
const OPEN = "31094502";

/** The portal's deadlines are days in Brussels. */
const ZONE = "Europe/Brussels";

const Texts = z.array(z.string()).nullish();
const Result = z.object({
  reference: z.string().nullish(),
  summary: z.string().nullish(),
  url: z.string().nullish(),
  metadata: z
    .object({
      identifier: Texts,
      title: Texts,
      callTitle: Texts,
      status: Texts,
      type: Texts,
      deadlineDate: Texts,
      startDate: Texts,
    })
    .nullish(),
});
const Page = z.object({
  totalResults: z.number().nullish(),
  results: z.array(z.unknown()).nullish(),
});

const first = (values: string[] | null | undefined) =>
  values?.find((value) => value.trim() !== "")?.trim() ?? null;

const dayIn = (value: string) => {
  const day = value.slice(0, 10);
  return isCalendarDay(day) ? day : null;
};

function toCall(raw: unknown, today: string): FoundCall | null {
  const parsed = Result.safeParse(raw);
  if (!parsed.success) return null;
  const { reference, summary, url, metadata } = parsed.data;
  const externalId = first(metadata?.identifier) ?? reference?.trim();
  const title = first(metadata?.title) ?? summary?.trim();
  if (!externalId || !title) return null;

  const deadlines = (metadata?.deadlineDate ?? []).flatMap(
    (value) => dayIn(value) ?? [],
  );
  const opens = dayIn(first(metadata?.startDate) ?? "");
  // The portal lists some calls as open although every deadline has passed.
  const over = deadlines.length > 0 && deadlines.every((day) => day < today);
  const status = over
    ? "CLOSED"
    : first(metadata?.status) === FORTHCOMING
      ? "UPCOMING"
      : "OPEN";
  return {
    externalId,
    title,
    // A call for proposals has a page per topic. The other kind gives its own link, when it is one.
    url:
      first(metadata?.type) === "1"
        ? `${TOPIC_PAGE}${encodeURIComponent(externalId.toLowerCase())}`
        : webLink(url),
    funder: "European Commission",
    programme: first(metadata?.callTitle),
    summary: summary?.trim() || null,
    status,
    dates: [
      ...(opens === null
        ? []
        : [{ kind: "OPENS" as const, day: opens, timeZone: ZONE }]),
      ...[...new Set(deadlines)].map((day) => ({
        kind: "CUT_OFF" as const,
        day,
        timeZone: ZONE,
      })),
    ],
  };
}

export async function readEuPortal(
  ports: Pick<Ports, "web" | "clock">,
): Promise<Reading> {
  const today = ports.clock.now().slice(0, 10);
  const query = JSON.stringify({
    bool: {
      must: [
        { terms: { type: TYPES_WANTED } },
        { terms: { status: [FORTHCOMING, OPEN] } },
      ],
    },
  });
  const calls = new Map<string, FoundCall>();
  let seen = 0;
  let total: number | null = null;
  // A page shorter than a full one is the last, when the portal gives no total.
  let lastWasShort = false;
  for (let page = 1; page <= MOST_PAGES; page++) {
    const answer = await ports.web.request({
      url: `${EU_SEARCH_URL}?apiKey=SEDIA&text=***&pageSize=${PAGE_SIZE}&pageNumber=${page}`,
      method: "POST",
      form: [
        { name: "query", value: query, contentType: "application/json" },
        { name: "languages", value: '["en"]', contentType: "application/json" },
      ],
    });
    const problem = problemOf(answer.status);
    if (problem !== null) {
      return {
        ok: false,
        problem,
        why: `The portal answered ${answer.status}.`,
      };
    }
    let body: unknown;
    try {
      body = JSON.parse(answer.text);
    } catch {
      body = null;
    }
    const parsed = Page.safeParse(body);
    if (!parsed.success) {
      return {
        ok: false,
        problem: "UNREADABLE",
        why: "The portal's answer isn't the list it used to be.",
      };
    }
    const results = parsed.data.results ?? [];
    for (const raw of results) {
      const call = toCall(raw, today);
      if (call !== null) calls.set(call.externalId, call);
    }
    seen += results.length;
    total = parsed.data.totalResults ?? total;
    lastWasShort = results.length < PAGE_SIZE;
    if (results.length === 0) break;
    if (total !== null ? seen >= total : lastWasShort) break;
  }
  // Results came back, but none could be read: the answer changed shape.
  if (seen > 0 && calls.size === 0) {
    return {
      ok: false,
      problem: "UNREADABLE",
      why: "None of the portal's results could be read.",
    };
  }
  // An empty page before the total, or a total past the last page: a call left out isn't gone.
  const complete = total !== null ? seen >= total : lastWasShort;
  return complete
    ? { ok: true, calls: [...calls.values()] }
    : {
        ok: true,
        calls: [...calls.values()],
        incomplete:
          total === null
            ? `The portal listed ${seen} calls, and gave more pages than are read.`
            : `The portal listed ${seen} of the ${total} calls it counts.`,
      };
}
