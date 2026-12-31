/**
 * The work on one file: fetch a call's file and store it, or read a stored
 * file, split it into pages and report what came of it through the model's
 * own operation.
 *
 * Everything outside the process comes in as a port: the network, the
 * attachment store, the write to the document, the pages table and the
 * clock. The `grants-files` processor passes the host's. A job of the
 * `grants` piece can pass its own, should a server ever refuse a processor
 * the upload or the write.
 *
 * Nothing here throws. A failure is reported on the file and returned.
 */
import type { Action } from "document-model";
import { GrantCall } from "../../document-models/grant-call/index.js";
import { GrantEvidence } from "../../document-models/grant-evidence/index.js";
import { documentKey } from "../../editors/grant-management/kit/files/document-links.js";
import {
  callDocumentLinks,
  callPageLinks,
  decodeHtml,
  isDocumentLink,
  isSameSite,
  isUnfilledText,
  kindOfFile,
  MAX_LINKED_FILES,
  MAX_LINKED_PAGES,
  topicDataLink,
  type FileKind,
  type FileText,
} from "../../editors/grant-management/kit/files/index.js";
import { plainError } from "../../editors/grant-management/kit/plain-words/plain-error.js";
import { safeFetch, type FetchLimits, type FetchPorts } from "./safe-fetch.js";

/** A stored file larger than this isn't read into memory. */
export const MAX_READ_BYTES = 50 * 1024 * 1024;

/** How long to wait, in turn, for an upload that hasn't finished. */
export const PENDING_WAITS_MS = [1_000, 2_000, 4_000, 8_000, 15_000];

/** The file id of an evidence document's one file in the pages table. */
export const EVIDENCE_FILE_ID = "file";

export type StoredFile = { bytes: Uint8Array; mimeType: string | null };

export type PagesRecord = {
  documentId: string;
  fileId: string;
  ref: string | null;
  kind: FileKind | null;
  pages: string[];
  problem: string | null;
  askedAt: string;
};

export type FilesPorts = FetchPorts & {
  /** Stores bytes as an attachment of the document and gives its reference. */
  storeAttachment: (input: {
    documentId: string;
    bytes: Uint8Array;
    name: string;
    mimeType: string | null;
  }) => Promise<string>;
  /** Reads an attachment. Rejects with an error named `AttachmentPending` while it uploads. */
  readAttachment: (input: {
    documentId: string;
    ref: string;
  }) => Promise<StoredFile>;
  /** Sends actions to a document, signed by the server. */
  dispatch: (documentId: string, actions: Action[]) => Promise<void>;
  readFileText: (
    bytes: Uint8Array,
    hint: { name: string; mimeType?: string | null },
  ) => Promise<FileText>;
  /** Replaces the pages of one file, and records what the reading gave. */
  savePages: (record: PagesRecord) => Promise<void>;
  now: () => string;
  wait: (ms: number) => Promise<void>;
  limits?: FetchLimits;
};

/**
 * The copy a call holds of a file, with what its pages were read as. Pages
 * and kind are null when they aren't known, so nothing is compared.
 */
export type HeldCopy = {
  copy: string;
  kind: FileKind | null;
  pages: readonly string[] | null;
};

/** A file the call already has: its id and its link. */
export type KnownFile = { id: string; url?: string | null };

/** The id prefix of a document the call's page brought (ADR 0028). */
const LINKED_ID = "linked-";
/** The id prefix of a page of its site the call's page brought (ADR 0054). */
const LINKED_PAGE_ID = "page-";
/** A page with less text than this holds a form or a menu, not rules. */
const PAGE_TEXT_LEAST = 200;

export type FileOutcome = {
  ref: string | null;
  pages: number;
  problem: string | null;
  /** False when the result couldn't be written to the document. */
  reported: boolean;
};

const said = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

const errorName = (error: unknown) =>
  typeof error === "object" && error !== null && "name" in error
    ? String(error.name)
    : "";

/** A name the reader can tell the kind of file from. */
function readableName(name: string, url: string | null): string {
  if (/\.[a-z0-9]{2,5}$/i.test(name) || url === null) return name;
  const last = new URL(url).pathname.split("/").filter(Boolean).at(-1);
  return last === undefined ? name : decodeURIComponent(last);
}

/** Reads a stored file, waiting a little for an upload that is still running. */
async function readStored(
  ports: FilesPorts,
  documentId: string,
  ref: string,
): Promise<StoredFile | { problem: string }> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      const stored = await ports.readAttachment({ documentId, ref });
      if (stored.bytes.byteLength > MAX_READ_BYTES) {
        return {
          problem: `The file is larger than ${MAX_READ_BYTES / (1024 * 1024)} MB, so it wasn't read.`,
        };
      }
      return stored;
    } catch (error) {
      const name = errorName(error);
      if (name === "AttachmentPending" && attempt < PENDING_WAITS_MS.length) {
        await ports.wait(PENDING_WAITS_MS[attempt]);
        continue;
      }
      if (name === "AttachmentPending") {
        return {
          problem:
            "The upload didn't finish, so the file couldn't be read. Add it again.",
        };
      }
      if (name === "AttachmentNotFound") {
        return { problem: "The file is no longer there. Add it again." };
      }
      return { problem: plainError(error, "read this file") };
    }
  }
}

/** The text of a file's bytes. Never throws: a failure is the text's problem. */
async function readBytes(
  ports: FilesPorts,
  file: StoredFile | { problem: string },
  name: string,
): Promise<FileText> {
  if ("problem" in file) {
    return { kind: "UNKNOWN", pages: [], problem: file.problem };
  }
  try {
    return await ports.readFileText(file.bytes, {
      name,
      mimeType: file.mimeType,
    });
  } catch (error) {
    return {
      kind: "UNKNOWN",
      pages: [],
      problem: plainError(error, "read this file"),
    };
  }
}

/** Splits bytes into pages and keeps them. The reader itself never throws. */
async function split(
  ports: FilesPorts,
  record: Omit<PagesRecord, "kind" | "pages" | "problem">,
  file: StoredFile | { problem: string },
  name: string,
): Promise<{ pages: number; problem: string | null }> {
  return keep(ports, record, await readBytes(ports, file, name));
}

/** Keeps a file's pages, and says how many were kept. */
async function keep(
  ports: FilesPorts,
  record: Omit<PagesRecord, "kind" | "pages" | "problem">,
  text: FileText,
): Promise<{ pages: number; problem: string | null }> {
  let problem = text.problem;
  let pages = text.pages;
  try {
    await ports.savePages({
      ...record,
      kind: text.kind,
      pages,
      problem,
    });
  } catch (error) {
    pages = [];
    problem = plainError(error, "keep this file's pages");
  }
  return { pages: pages.length, problem };
}

async function report(
  ports: FilesPorts,
  documentId: string,
  action: Action,
): Promise<boolean> {
  try {
    await ports.dispatch(documentId, [action]);
    return true;
  } catch (error) {
    console.error(
      `[grants-files] Could not report on ${documentId}: ${said(error)}`,
    );
    return false;
  }
}

/** Whether any page has words on it. */
const hasText = (pages: readonly string[]) =>
  pages.some((page) => page.trim() !== "");

/** Pages as text to compare: spacing and the zero bytes the table can't keep don't count. */
const comparable = (pages: readonly string[]) =>
  pages
    .map((page) => page.replaceAll("\u0000", "").replace(/\s+/g, " ").trim())
    .join("\f");

/** Sentences stored with a file whose fetch brought nothing better than the copy we hold. */
const NOT_KEPT = {
  unreadable: (problem: string) =>
    `Fetched again, the file couldn't be read, so the copy we hold is kept. ${problem}`,
  noText: "Fetched again, the file has no text, so the copy we hold is kept.",
  otherKind: (now: string, held: string) =>
    `Fetched again, the link gave another kind of file (${now}, not ${held}), so the copy we hold is kept.`,
};

/**
 * Why a new fetch mustn't replace the copy we hold, or null when it may. A
 * held copy with text is never replaced by a file that can't be read, has
 * no text, or is of another kind, such as a "not found" page served as if
 * all were well for a PDF's link.
 */
function whyNotKept(text: FileText, held: HeldCopy | null): string | null {
  if (held === null || held.pages === null || !hasText(held.pages)) {
    return null;
  }
  // What stood on the page before a script filled it was never its text.
  if (isUnfilledText(held.pages.join("\n"))) return null;
  if (text.problem !== null) return NOT_KEPT.unreadable(text.problem);
  if (!hasText(text.pages)) return NOT_KEPT.noText;
  if (held.kind !== null && text.kind !== held.kind) {
    return NOT_KEPT.otherKind(text.kind, held.kind);
  }
  return null;
}

/** A file's id from its link, so the same document is never added twice. */
function linkedFileId(url: string, prefix = LINKED_ID): string {
  // FNV-1a, twice with different seeds: short, stable and the same everywhere.
  const hash = (seed: number) => {
    let h = seed;
    for (let i = 0; i < url.length; i += 1) {
      h ^= url.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(16).padStart(8, "0");
  };
  return `${prefix}${hash(0x811c9dc5)}${hash(0x01000193)}`;
}

/** A linked document's name: the last part of its link. */
function nameOfLinked(url: string): string {
  const last = new URL(url).pathname.split("/").filter(Boolean).at(-1);
  return last === undefined ? url : decodeURIComponent(last);
}

/**
 * When the fetched file is the call's web page, adds the documents it links
 * to as files of the call (ADR 0028). Each is then fetched like any other
 * file, through the same checks. A file whose link names a document is never
 * a page, so a linked document's own links are never followed. A link is
 * compared without its query and fragment, so a signed or versioned link
 * adds nothing new, and a call gets at most `MAX_LINKED_FILES` this way,
 * however often its page changes (ADR 0033).
 */
async function addLinkedDocuments(
  ports: FilesPorts,
  callId: string,
  file: { url: string },
  fetched: { url: string; bytes: Uint8Array; mimeType: string | null },
  known: readonly KnownFile[],
): Promise<void> {
  if (isDocumentLink(file.url) || isDocumentLink(fetched.url)) return;
  if (kindOfFile(fetched.url, fetched.mimeType) !== "HTML") return;
  const have = new Set(
    [...known.map((each) => each.url ?? null), file.url, fetched.url].flatMap(
      (url) => (url === null ? [] : [documentKey(url) ?? url]),
    ),
  );
  let room =
    MAX_LINKED_FILES -
    known.filter((each) => each.id.startsWith(LINKED_ID)).length;
  const html = decodeHtml(fetched.bytes, fetched.mimeType);
  for (const link of callDocumentLinks(html, fetched.url)) {
    if (room <= 0) return;
    const key = documentKey(link.href) ?? link.href;
    if (have.has(key)) continue;
    have.add(key);
    room -= 1;
    await report(
      ports,
      callId,
      GrantCall.actions.addCallFile({
        id: linkedFileId(key),
        name: nameOfLinked(link.href),
        url: link.href,
      }),
    );
  }
}

/**
 * When the fetched file is the call's own web page, adds the pages it links
 * to that hold the rules or say who was funded (ADR 0054). Each is looked
 * at first: a page that can't be fetched, has almost no text, repeats the
 * call's page or left the site is not added, so it leaves no problem behind.
 * A page that came this way brings no further pages, only its documents.
 */
async function addLinkedPages(
  ports: FilesPorts,
  callId: string,
  file: { id: string; url: string },
  fetched: { url: string; bytes: Uint8Array; mimeType: string | null },
  text: FileText,
  known: readonly KnownFile[],
): Promise<void> {
  if (file.id.startsWith(LINKED_PAGE_ID) || text.kind !== "HTML") return;
  if (isDocumentLink(file.url) || isDocumentLink(fetched.url)) return;
  const have = new Set(
    known.map((each) => (each.url == null ? null : documentKey(each.url))),
  );
  const room =
    MAX_LINKED_PAGES -
    known.filter((each) => each.id.startsWith(LINKED_PAGE_ID)).length;
  const links = callPageLinks(
    decodeHtml(fetched.bytes, fetched.mimeType),
    fetched.url,
  )
    .filter((link) => !have.has(documentKey(link.href)))
    .slice(0, Math.max(0, room));
  const looked = await Promise.all(
    links.map(async (link) => {
      const page = await safeFetch(link.href, ports, ports.limits);
      if (!page.ok || !isSameSite(page.url, link.href)) return null;
      const read = await readBytes(ports, page, link.href);
      return read.kind === "HTML" &&
        read.problem === null &&
        read.pages.join("").trim().length >= PAGE_TEXT_LEAST
        ? { link, words: comparable(read.pages) }
        : null;
    }),
  );
  const seen = new Set([comparable(text.pages)]);
  for (const page of looked) {
    if (page === null || seen.has(page.words)) continue;
    seen.add(page.words);
    const key = documentKey(page.link.href) ?? page.link.href;
    await report(
      ports,
      callId,
      GrantCall.actions.addCallFile({
        id: linkedFileId(key, LINKED_PAGE_ID),
        name:
          page.link.text.trim().slice(0, 80) || nameOfLinked(page.link.href),
        url: page.link.href,
      }),
    );
  }
}

/**
 * Fetches a call's file from its link, stores the copy, splits it into
 * pages and reports with `setFileCopy`. A fetch that fails is reported the
 * same way, with the reason and without a copy, so the copy we hold stays.
 * So does a fetch that brings a file that can't be read, has no text, or
 * is of another kind than the copy we hold. A fetch that brings the same
 * text keeps the copy we hold and says the text isn't new, so the call
 * isn't read again (ADR 0033). When the file is the call's page, the
 * documents it links to, and the pages of its site with the rules, are
 * added to the call first, so the reading waits for them too. A link to an EU topic's page is fetched from the topic's
 * JSON, which holds the page's text (ADR 0042).
 */
export async function fetchCallFile(
  ports: FilesPorts,
  input: {
    callId: string;
    file: { id: string; name: string; url: string };
    askedAt: string;
    /** False to keep the result off the document, such as on a rebuild. */
    report?: boolean;
    /** The call's files, so a linked document is added once. */
    known?: readonly KnownFile[];
    /** The copy the call holds of this file, to compare the new one with. */
    held?: HeldCopy | null;
  },
): Promise<FileOutcome> {
  const { callId, file, askedAt } = input;
  const held = input.held ?? null;
  const fail = async (problem: string): Promise<FileOutcome> => {
    let kept = true;
    try {
      await ports.savePages({
        documentId: callId,
        fileId: file.id,
        ref: null,
        kind: null,
        pages: [],
        problem,
        askedAt,
      });
    } catch {
      kept = false;
    }
    const reported =
      input.report === false
        ? false
        : await report(
            ports,
            callId,
            GrantCall.actions.setFileCopy({
              id: file.id,
              problem,
              copiedAt: ports.now(),
            }),
          );
    if (!kept && !reported) {
      console.error(
        `[grants-files] ${callId}/${file.id} failed and nothing could record it: ${problem}`,
      );
    }
    return { ref: null, pages: 0, problem, reported };
  };
  const answer = (
    copy: string,
    read: { pages: number; problem: string | null },
    newText: boolean,
  ) =>
    input.report === false
      ? Promise.resolve(false)
      : report(
          ports,
          callId,
          GrantCall.actions.setFileCopy({
            id: file.id,
            copy: copy as `attachment://v1:${string}`,
            pages: read.pages,
            problem: read.problem,
            copiedAt: ports.now(),
            newText,
          }),
        );

  try {
    // The portal's page of an EU topic is an app shell; its text is in a JSON file (ADR 0042).
    const from = topicDataLink(file.url) ?? file.url;
    const fetched = await safeFetch(from, ports, ports.limits);
    if (!fetched.ok) return await fail(fetched.problem);
    const name = readableName(file.name, fetched.url);
    const text = await readBytes(
      ports,
      { bytes: fetched.bytes, mimeType: fetched.mimeType },
      name,
    );

    const notKept = whyNotKept(text, held);
    if (notKept !== null) return await fail(notKept);
    const record = { documentId: callId, fileId: file.id, askedAt };

    // The same words in other bytes, such as a page's daily token: keep what we hold.
    if (
      held?.pages != null &&
      text.problem === null &&
      comparable(text.pages) === comparable(held.pages)
    ) {
      const read = await keep(
        ports,
        { ...record, ref: held.copy },
        { kind: held.kind ?? text.kind, pages: [...held.pages], problem: null },
      );
      if (input.report !== false) {
        await addLinkedDocuments(
          ports,
          callId,
          file,
          fetched,
          input.known ?? [],
        );
        await addLinkedPages(
          ports,
          callId,
          file,
          fetched,
          text,
          input.known ?? [],
        );
      }
      const reported = await answer(held.copy, read, false);
      return { ref: held.copy, ...read, reported };
    }

    let ref: string;
    try {
      ref = await ports.storeAttachment({
        documentId: callId,
        bytes: fetched.bytes,
        name,
        mimeType: fetched.mimeType,
      });
    } catch (error) {
      return await fail(plainError(error, "store this file"));
    }

    const read = await keep(ports, { ...record, ref }, text);
    if (input.report !== false) {
      const known = input.known ?? [];
      await addLinkedDocuments(ports, callId, file, fetched, known);
      await addLinkedPages(ports, callId, file, fetched, text, known);
    }
    const reported = await answer(
      ref,
      read,
      read.problem === null && hasText(text.pages),
    );
    return { ref, ...read, reported };
  } catch (error) {
    /* v8 ignore next 2 -- every step above catches its own failure */
    return await fail(plainError(error, "fetch this file"));
  }
}

/**
 * Splits a call's stored copy into pages and reports with `setFileCopy`.
 * For a copy a person uploaded, and for building the pages again.
 */
export async function readCallCopy(
  ports: FilesPorts,
  input: {
    callId: string;
    file: { id: string; name: string; url?: string | null; copy: string };
    askedAt: string;
    report?: boolean;
  },
): Promise<FileOutcome> {
  const { callId, file, askedAt } = input;
  const stored = await readStored(ports, callId, file.copy);
  const text = await readBytes(
    ports,
    stored,
    readableName(file.name, file.url ?? null),
  );
  const read = await keep(
    ports,
    { documentId: callId, fileId: file.id, ref: file.copy, askedAt },
    text,
  );
  const reported =
    input.report === false
      ? false
      : await report(
          ports,
          callId,
          GrantCall.actions.setFileCopy({
            id: file.id,
            copy: file.copy as `attachment://v1:${string}`,
            pages: read.pages,
            problem: read.problem,
            copiedAt: ports.now(),
            // An upload's pages arrive for the first time.
            newText: read.problem === null && hasText(text.pages),
          }),
        );
  return { ref: file.copy, ...read, reported };
}

/** Splits an evidence file into pages and reports with `setFileText`. */
export async function readEvidenceFile(
  ports: FilesPorts,
  input: {
    evidenceId: string;
    file: { ref: string; name: string; mimeType?: string | null };
    askedAt: string;
    report?: boolean;
  },
): Promise<FileOutcome> {
  const { evidenceId, file, askedAt } = input;
  const stored = await readStored(ports, evidenceId, file.ref);
  const read = await split(
    ports,
    {
      documentId: evidenceId,
      fileId: EVIDENCE_FILE_ID,
      ref: file.ref,
      askedAt,
    },
    // The document's own type is what the person chose the file as.
    "problem" in stored
      ? stored
      : { bytes: stored.bytes, mimeType: file.mimeType ?? stored.mimeType },
    file.name,
  );
  const reported =
    input.report === false
      ? false
      : await report(
          ports,
          evidenceId,
          GrantEvidence.actions.setFileText({
            pages: read.pages,
            problem: read.problem,
          }),
        );
  return { ref: file.ref, ...read, reported };
}
