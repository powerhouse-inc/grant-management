/**
 * Reads the calls listed on a funder's web page. Code first checks whether
 * the page changed since the last good check. Only a changed page goes to a
 * model, and code then drops every call whose link isn't on the page.
 */
import { createHash } from "node:crypto";
import { z } from "zod";
import { askModel } from "../ask-model.js";
import type { SourceState } from "../documents.js";
import type { Doc, Ports, WebLink } from "../ports.js";
import { problemOf, type FoundCall, type Reading } from "./found.js";

const Answer = z.object({
  calls: z.array(
    z.object({
      title: z.string().min(1),
      url: z.string().min(1),
      summary: z.string().nullish(),
    }),
  ),
});

/** What tells two versions of a page apart: its visible text, whatever the spacing. */
export function fingerprintOf(text: string): string {
  return createHash("sha256")
    .update(text.replace(/\s+/g, " ").trim())
    .digest("hex");
}

/** A link in the form two spellings of it share, or null when it isn't a web link. */
export function sameLink(href: string, base: string): string | null {
  try {
    const url = new URL(href, base);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    url.hash = "";
    return url.href.replace(/\/$/, "");
  } catch {
    return null;
  }
}

/** The calls whose link is on the page, each once. The page's own address counts. */
export function callsOnPage(
  listed: z.infer<typeof Answer>["calls"],
  links: WebLink[],
  pageUrl: string,
): FoundCall[] {
  const onPage = new Set(
    [pageUrl, ...links.map((link) => link.href)].map((href) =>
      sameLink(href, pageUrl),
    ),
  );
  const found = new Map<string, FoundCall>();
  for (const call of listed) {
    const url = sameLink(call.url, pageUrl);
    if (url === null || !onPage.has(url) || found.has(url)) continue;
    found.set(url, {
      externalId: url,
      title: call.title.trim(),
      url,
      funder: null,
      programme: null,
      summary: call.summary?.trim() || null,
      status: "OPEN",
      dates: null,
    });
  }
  return [...found.values()];
}

export async function readWebPage(
  ports: Ports,
  source: Doc<SourceState>,
): Promise<Reading> {
  const url = source.state.url;
  if (url == null) {
    return {
      ok: false,
      problem: "UNREACHABLE",
      why: "The source has no address.",
    };
  }
  const page = await ports.web.page(url);
  const problem = problemOf(page.status);
  if (problem !== null) {
    return { ok: false, problem, why: `The page answered ${page.status}.` };
  }
  if (page.text.trim() === "") {
    return { ok: false, problem: "EMPTY", why: "The page has no text." };
  }
  // The links belong to what is compared, so a call whose link changed is seen.
  const text = [
    page.text,
    "Links on the page:",
    ...page.links.map((link) => `${link.text.trim()} -> ${link.href}`),
  ].join("\n");
  const fingerprint = fingerprintOf(text);
  if (fingerprint === source.state.fingerprint) {
    return { ok: true, unchanged: true, fingerprint };
  }

  const asked = await askModel(ports, {
    purpose: "LIST_CALLS",
    about: source.id,
    instructions: [
      "The material is the text of a funder's web page. List the calls for funding applications that it announces as open or coming.",
      'Answer {"calls": [{"title", "url", "summary"}]}. "title" is the call\'s name as the page gives it. "url" is the link the page gives for that call, copied exactly. "summary" is one or two sentences in English about what is funded, or null.',
      'If the page announces no call, answer {"calls": []}.',
    ].join("\n"),
    material: [{ kind: "WEB_PAGE", url, text }],
    shape: Answer,
    // The answer quotes no words. Its links are checked below, against the page's own.
    checkQuotes: (answer) => answer,
  });
  if (!asked.ok) {
    // At the monthly limit the source wasn't checked at all. Anything else is a page we can't read.
    return asked.stopped === "SPENDING_LIMIT"
      ? { ok: false, stopped: asked.stopped, why: asked.why }
      : { ok: false, problem: "UNREADABLE", why: asked.why };
  }
  return {
    ok: true,
    calls: callsOnPage(asked.answer.calls, page.links, url),
    fingerprint,
    // A call whose link is still on the page isn't gone, whatever the answer left out.
    shown: [url, ...page.links.map((link) => link.href)].flatMap((href) => {
      const same = sameLink(href, url);
      return same === null ? [] : [same];
    }),
  };
}
