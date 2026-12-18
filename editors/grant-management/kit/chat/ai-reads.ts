import type { FoundRecord } from "./tools.js";

const CALL = "grant-management/call";
const APPLICATION = "grant-management/application";
const UNKNOWN = "[withheld: the AI rule could not be checked]";

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/**
 * Chat can be asked to rewrite anything it sees, so use the jobs' DRAFT
 * rule even for a question. A readable call may have no stated rule.
 */
export function aiReadNotice(
  call: unknown,
  application?: Record<string, unknown>,
): string | null {
  if (!isObject(call) || !("aiRule" in call)) return UNKNOWN;
  if (
    call.aiRule !== null &&
    (!isObject(call.aiRule) || typeof call.aiRule.rule !== "string")
  )
    return UNKNOWN;
  if (call.aiRule?.rule === "BANNED")
    return "[withheld: the funder bans AI for this call]";
  if (!application) return null;
  if (application.aiRule === "BANNED")
    return "[withheld: AI is banned for this application]";
  return application.aiRule === "ALLOWED" || application.aiRule === "DISCLOSE"
    ? null
    : "[withheld: a decider hasn't allowed AI for this application]";
}

/**
 * Check a whole record before exposing any of it, including its name, file
 * pages, filtered state, or history. Resolve by real id on the drive that
 * answered. Share lookups only within this result, as rules may change.
 */
export async function hideByAiRule(
  value: unknown,
  load: (ids: string[]) => Promise<FoundRecord[]>,
): Promise<unknown> {
  const reads = new Map<string, Promise<FoundRecord | undefined>>();
  // Sibling records request their rules together. The next batch looks up
  // any linked calls that were not already among those records.
  let batch: Promise<Map<string, FoundRecord>> | undefined;
  const waiting = new Set<string>();
  function read(id: unknown) {
    if (typeof id !== "string" || !id) return;
    const known = reads.get(id);
    if (known) return known;
    waiting.add(id);
    batch ??= Promise.resolve().then(async () => {
      const ids = [...waiting];
      waiting.clear();
      batch = undefined;
      const records = await load(ids);
      return new Map(records.map((record) => [record.id, record]));
    });
    const pending = batch.then((records) => records.get(id));
    reads.set(id, pending);
    return pending;
  }

  async function checkCall(id: unknown, application?: Record<string, unknown>) {
    const call = await read(id);
    return aiReadNotice(
      call?.documentType === CALL ? call.global : null,
      application,
    );
  }

  async function checkById(id: unknown) {
    const doc = await read(id);
    if (!doc) return UNKNOWN;
    if (doc.documentType === CALL) return aiReadNotice(doc.global);
    if (doc.documentType === APPLICATION)
      return isObject(doc.global)
        ? checkCall(doc.global.callId, doc.global)
        : UNKNOWN;
    return null;
  }

  async function checkRecord(v: Record<string, unknown>) {
    const header = isObject(v.header) ? v.header : v;
    const id = header.documentId ?? header.id;
    const global = isObject(v.state) ? v.state.global : undefined;
    if (
      header.documentType === CALL ||
      v.kind === "call" ||
      v.kind === "CALL"
    ) {
      if (isObject(global) && "aiRule" in global) return aiReadNotice(global);
      return checkCall(id);
    }
    if (header.documentType === APPLICATION || v.kind === "application") {
      if (isObject(global) && "aiRule" in global)
        return checkCall(global.callId, global);
      const doc = await read(id);
      return doc?.documentType === APPLICATION && isObject(doc.global)
        ? checkCall(doc.global.callId, doc.global)
        : UNKNOWN;
    }
    if (
      typeof id === "string" &&
      !header.documentType &&
      !v.kind &&
      ("history" in v || (isObject(global) && "aiRule" in global))
    )
      return checkById(id);
    // A drive rename or copy records a name without the document type.
    if (isObject(v.details)) {
      if (
        v.change === "UPDATE_NODE" ||
        v.change === "UPDATE_FILE" ||
        v.change === "ADD_FILE"
      )
        return checkById(v.details.id);
      if (v.change === "COPY_NODE")
        return (
          (await checkById(v.details.srcId)) ?? checkById(v.details.targetId)
        );
    }
    // A company fact or statement can repeat its source's exact words.
    const sources: unknown[] = Array.isArray(v.sources)
      ? v.sources
      : [v.source];
    for (const source of sources) {
      if (!isObject(source) || source.kind !== "CALL") continue;
      const notice = await checkCall(source.documentId);
      if (notice) return notice;
    }
    return null;
  }

  const flags = { aiWithheld: false };
  async function walk(v: unknown): Promise<unknown> {
    if (Array.isArray(v)) return Promise.all(v.map(walk));
    if (!isObject(v)) return v;
    const notice = await checkRecord(v);
    if (notice) {
      flags.aiWithheld = true;
      return {
        ...(typeof v.id === "string" ? { id: v.id } : {}),
        ...(typeof v.documentId === "string"
          ? { documentId: v.documentId }
          : {}),
        withheld: notice,
      };
    }
    const entries = await Promise.all(
      Object.entries(v).map(
        async ([key, child]) => [key, await walk(child)] as const,
      ),
    );
    return Object.fromEntries(entries);
  }

  const result = await walk(value);
  return flags.aiWithheld && isObject(result)
    ? { ...flags, ...result }
    : result;
}

/** The stack turns a long result into truncated JSON text. Keep the flag first. */
export function hasAiNotice(value: unknown): boolean {
  return typeof value === "string"
    ? value.startsWith('{"aiWithheld":true,')
    : isObject(value) && value.aiWithheld === true;
}
