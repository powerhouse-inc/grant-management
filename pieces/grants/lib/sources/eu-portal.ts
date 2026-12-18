/**
 * Reads the open and forthcoming calls of the EU Funding & Tenders portal
 * from its search API. No model takes part. The API is not documented, so
 * every field is read with care and a call that lacks an id or a title is
 * left out. Its deadlines carry a day and no time of day.
 *
 * The portal lists two kinds of call (ADR 0042). A topic is a call of the
 * European Commission, known by its topic id. A cascade funding call is one
 * an EU-funded project runs with money it got for that. Its `identifier`
 * and `title` are those of the EU topic the project was funded under, which
 * many such calls share, so it is known by its own number and named by its
 * own name. Each call gets a summary from its own text, so ranking has more
 * than a title to go by.
 */
import { z } from "zod";
import { readHtml } from "../../../../editors/grant-management/kit/files/read-html.js";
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
const PORTAL_SCREENS =
  "https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/opportunities/";
const TOPIC_PAGE = `${PORTAL_SCREENS}topic-details/`;
const CASCADE_PAGE = `${PORTAL_SCREENS}competitive-calls-cs/`;
const PAGE_SIZE = 100;
/** Far more pages than the portal has, so a broken total can't loop forever. */
const MOST_PAGES = 40;

/** Calls for proposals, and calls for funding through funded projects. */
const TOPIC = "1";
const CASCADE = "8";
const TYPES_WANTED = [TOPIC, CASCADE];
const FORTHCOMING = "31094501";
const OPEN = "31094502";

/** The portal's deadlines are days in Brussels. */
const ZONE = "Europe/Brussels";

/** The most characters of a summary: what Suggest sends a model of it. */
export const SUMMARY_MOST = 1500;
/** A project's name longer than this is left out of the funder, which keeps the acronym. */
const PROJECT_NAME_MOST = 80;

const Texts = z.array(z.string()).nullish();
/** Text that only adds to a call. An odd shape there loses the text, never the call. */
const Extra = Texts.catch(null);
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
      // A cascade call's own number and name, and the project that runs it.
      callccm2Id: Extra,
      caName: Extra,
      projectAcronym: Extra,
      projectName: Extra,
      // The call's own text, as HTML: a topic's, then a cascade call's.
      descriptionByte: Extra,
      description: Extra,
      furtherInformation: Extra,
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

/** Text on one line, without the HTML around it. */
const plainText = (html: string | null | undefined) =>
  html == null ? "" : readHtml(html).text.replace(/\s+/g, " ").trim();

/** A summary from a call's own text: at most `SUMMARY_MOST` characters, cut at a word. */
function summaryOf(html: string | null | undefined): string | null {
  const text = plainText(html);
  if (text === "") return null;
  if (text.length <= SUMMARY_MOST) return text;
  const cut = text.slice(0, SUMMARY_MOST - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > SUMMARY_MOST / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** The result's own summary, unless it only repeats the title or cuts it short. */
function ownSummary(summary: string | null | undefined, title: string) {
  const text = plainText(summary);
  return text === "" ||
    title.toLowerCase().startsWith(text.replace(/…$/, "").toLowerCase())
    ? null
    : summaryOf(summary);
}

/** Who pays a cascade call: the project that runs it, by its acronym, and its name when that is short. */
function projectOf(acronym: string | null, name: string | null) {
  if (acronym === null) return name;
  return name === null ||
    name.length > PROJECT_NAME_MOST ||
    name.toLowerCase() === acronym.toLowerCase()
    ? acronym
    : `${acronym} (${name})`;
}

/** A cascade call's own number: its field, or else its reference, such as "4321COMPETITIVE_CALLen". */
const cascadeNumber = (field: string | null, reference: string | null) =>
  field ?? /^(\d+)COMPETITIVE_CALL/i.exec(reference ?? "")?.[1] ?? null;

/** One result as a call, before the results of the same call are merged. */
type Listing = Omit<FoundCall, "status" | "dates"> & {
  forthcoming: boolean;
  opens: string | null;
  deadlines: string[];
};

function toListing(raw: unknown): Listing | null {
  const parsed = Result.safeParse(raw);
  if (!parsed.success) return null;
  const { summary, url, metadata } = parsed.data;
  const reference = parsed.data.reference?.trim() || null;
  const type = first(metadata?.type);
  const listing = {
    forthcoming: first(metadata?.status) === FORTHCOMING,
    opens: dayIn(first(metadata?.startDate) ?? ""),
    deadlines: (metadata?.deadlineDate ?? []).flatMap(
      (value) => dayIn(value) ?? [],
    ),
  };

  if (type === CASCADE) {
    const number = cascadeNumber(first(metadata?.callccm2Id), reference);
    const title =
      first(metadata?.caName) ??
      first(metadata?.callTitle) ??
      (summary?.trim() || null);
    if (number === null || title === null) return null;
    // How the reader before ADR 0042 listed it, so Watch moves the call it made then.
    const formerId = first(metadata?.identifier) ?? reference;
    return {
      ...listing,
      externalId: `CASCADE-${number}`,
      title,
      url: `${CASCADE_PAGE}${encodeURIComponent(number)}`,
      funder: projectOf(
        first(metadata?.projectAcronym),
        first(metadata?.projectName),
      ),
      // The EU topic the project was funded under: the scheme the call belongs to.
      programme: first(metadata?.title),
      summary:
        summaryOf(first(metadata?.description)) ??
        summaryOf(first(metadata?.furtherInformation)) ??
        ownSummary(summary, title),
      ...(formerId === null
        ? {}
        : {
            formerly: {
              externalId: formerId,
              url: webLink(url),
              summary: summary?.trim() || null,
            },
          }),
    };
  }

  const externalId = first(metadata?.identifier) ?? reference;
  const title = first(metadata?.title) ?? (summary?.trim() || null);
  if (externalId === null || title === null) return null;
  return {
    ...listing,
    externalId,
    title,
    // A topic has a page of its own. Another kind gives its own link, when it is one.
    url:
      type === TOPIC
        ? `${TOPIC_PAGE}${encodeURIComponent(externalId.toLowerCase())}`
        : webLink(url),
    funder: "European Commission",
    programme: first(metadata?.callTitle),
    summary:
      summaryOf(first(metadata?.descriptionByte)) ?? ownSummary(summary, title),
  };
}

/** Two results of one call as one: the first one's details, every deadline, the earliest opening. */
function merge(held: Listing, more: Listing): Listing {
  return {
    ...held,
    url: held.url ?? more.url,
    funder: held.funder ?? more.funder,
    programme: held.programme ?? more.programme,
    summary: held.summary ?? more.summary,
    forthcoming: held.forthcoming && more.forthcoming,
    opens:
      held.opens === null || (more.opens !== null && more.opens < held.opens)
        ? more.opens
        : held.opens,
    deadlines: [...held.deadlines, ...more.deadlines],
  };
}

function toCall(listing: Listing, today: string): FoundCall {
  const { forthcoming, opens, deadlines, ...call } = listing;
  // The portal lists some calls as open although every deadline has passed.
  const over = deadlines.length > 0 && deadlines.every((day) => day < today);
  return {
    ...call,
    status: over ? "CLOSED" : forthcoming ? "UPCOMING" : "OPEN",
    dates: [
      ...(opens === null
        ? []
        : [{ kind: "OPENS" as const, day: opens, timeZone: ZONE }]),
      ...[...new Set(deadlines)].toSorted().map((day) => ({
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
  const listings = new Map<string, Listing>();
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
      const listing = toListing(raw);
      if (listing === null) continue;
      const held = listings.get(listing.externalId);
      listings.set(
        listing.externalId,
        held === undefined ? listing : merge(held, listing),
      );
    }
    seen += results.length;
    total = parsed.data.totalResults ?? total;
    lastWasShort = results.length < PAGE_SIZE;
    if (results.length === 0) break;
    if (total !== null ? seen >= total : lastWasShort) break;
  }
  // Results came back, but none could be read: the answer changed shape.
  if (seen > 0 && listings.size === 0) {
    return {
      ok: false,
      problem: "UNREADABLE",
      why: "None of the portal's results could be read.",
    };
  }
  const calls = [...listings.values()].map((listing) => toCall(listing, today));
  // An empty page before the total, or a total past the last page: a call left out isn't gone.
  const complete = total !== null ? seen >= total : lastWasShort;
  return complete
    ? { ok: true, calls }
    : {
        ok: true,
        calls,
        incomplete:
          total === null
            ? `The portal listed ${seen} calls, and gave more pages than are read.`
            : `The portal listed ${seen} of the ${total} calls it counts.`,
      };
}
