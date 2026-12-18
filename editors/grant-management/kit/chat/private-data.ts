/**
 * Private material never reaches the chat's model (ADR 0006, ADR 0020). What
 * a tool returns is cleaned with the rule the jobs use before they ask a
 * model (`mayRead`, `pieces/grants/lib/readable.ts`), so the chat can't be
 * asked round it:
 *
 * - an evidence file a model may not read (unlabelled, confidential,
 *   personal, a CV or an employment form) keeps its labels and dates, but
 *   not its title, issuer, signer or file name;
 * - a fact, an award, a statement or a judgement that rests on a source a
 *   model may not read (such a file, a vault note whose topics are not all
 *   approved, anything kept from models) is withheld whole, since its words
 *   may carry the private ones; a source alone loses its quote;
 * - Settings keep their kept-from-models items, people's emails and the
 *   names of erased files out;
 * - a company's English, which only ranking reads, is withheld whole;
 * - an answer given back to the vault (ADR 0043) is withheld when its row
 *   rests on a private source, since it copies the row's words without
 *   their sources; in a history, every answer it gave back is;
 * - a record kept from models is withheld whole, and its history's details;
 * - a vault document is read only when it is a note approved or in review (ADR 0027) whose topics
 *   are all approved and that nobody kept from models;
 * - and whatever is left is refused whole when it quotes a kept text.
 *
 * Pure: the drive's facts come in, the cleaned value goes out.
 */
import { mayRead, type ReadSettings } from "../rules/may-read.js";
import { isVaultNote, type VaultGraphNode } from "../rules/vault-note.js";
import { quotesKeptText } from "../sensitivity/check-sensitivity.js";

/** What stands where something private was. */
export const PRIVATE_NOTE =
  "Kept out of the chat: AI may not read it. People read it in Grant Management.";

/** The refusal for a result that quotes a kept text. */
export const KEPT_TEXT_REFUSED =
  "Refused: this result quotes something a person kept from AI models, so it stays out of the chat. Tell the user to read it in Grant Management.";

/** The refusal for a vault document AI may not read. */
export const NOTE_REFUSED =
  "Refused: AI may not read that vault document. A note is read only when every one of its topics is approved in Settings and nobody kept it from models; sources, maps and other documents are never read. Say so, and answer from what you can read.";

/** A filtered read of a record that holds private parts. */
export const FILTER_ON_PRIVATE_REFUSED =
  "Refused: a filter on this kind of record could pick out what AI may not read. Read the record without a filter.";

/** An evidence file's labels, as its record holds them. */
export interface EvidenceLabels {
  kind?: string | null;
  confidential?: boolean | null;
  personal?: boolean | null;
}

/** What the chat knows of the drive to tell what a model may read. */
export interface ChatPrivacy {
  /** Settings: approved topics and what is kept from models. */
  settings: {
    approvedTopics: string[];
    keptFromModels: {
      id?: string;
      documentId?: string | null;
      text?: string | null;
    }[];
  };
  /** Each evidence record of the drive by id: its labels. */
  evidence: ReadonlyMap<string, EvidenceLabels>;
  /** The vault notes a model may read, by id. */
  vaultNotes: ReadonlySet<string>;
}

/** Nothing known: nothing private is offered. */
export const NOTHING_KNOWN: ChatPrivacy = {
  settings: { approvedTopics: [], keptFromModels: [] },
  evidence: new Map(),
  vaultNotes: new Set(),
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const SOURCE_KINDS = new Set(["EVIDENCE", "VAULT", "CALL", "WEB", "PERSON"]);

/** A source as a fact, a row or a judgement holds it. */
function isSourceRef(value: Record<string, unknown>): boolean {
  return (
    typeof value.kind === "string" &&
    SOURCE_KINDS.has(value.kind) &&
    ("documentId" in value ||
      "quote" in value ||
      "seenAt" in value ||
      "url" in value)
  );
}

const keptIds = (privacy: ChatPrivacy) =>
  new Set(
    privacy.settings.keptFromModels.flatMap((kept) =>
      kept.documentId ? [kept.documentId] : [],
    ),
  );

/** Whether a model may read an evidence file with these labels. */
export function fileReadable(
  id: string,
  labels: EvidenceLabels | undefined,
  privacy: ChatPrivacy,
): boolean {
  if (!labels) return false;
  return mayRead(
    {
      kind: "FILE",
      id,
      evidenceKind: labels.kind,
      confidential: labels.confidential === true,
      personal: labels.personal === true,
    },
    privacy.settings,
  ).allowed;
}

/** The vault notes a model may read, from the vault's index of its graph. */
export function readableVaultNotes(
  nodes: readonly (VaultGraphNode & {
    documentId: string;
    topics?: readonly string[] | null;
  })[],
  settings: ReadSettings,
): Set<string> {
  return new Set(
    nodes
      .filter(
        (node) =>
          isVaultNote(node) &&
          mayRead(
            {
              kind: "NOTE",
              id: node.documentId,
              topics: [...(node.topics ?? [])],
            },
            settings,
          ).allowed,
      )
      .map((node) => node.documentId),
  );
}

/** Whether a model may read what a source points at. */
function sourceReadable(
  source: Record<string, unknown>,
  privacy: ChatPrivacy,
  kept: Set<string>,
): boolean {
  const id = typeof source.documentId === "string" ? source.documentId : null;
  if (id && kept.has(id)) return false;
  if (source.kind === "EVIDENCE")
    return id !== null && fileReadable(id, privacy.evidence.get(id), privacy);
  if (source.kind === "VAULT") return id !== null && privacy.vaultNotes.has(id);
  return true;
}

const withheldOf = (value: Record<string, unknown>) => ({
  ...(typeof value.id === "string" ? { id: value.id } : {}),
  withheld: PRIVATE_NOTE,
});

/** Whether a value holds a source a model may not read, as `source` or in `sources`. */
function restsOnPrivate(
  value: Record<string, unknown>,
  privacy: ChatPrivacy,
  kept: Set<string>,
): boolean {
  const sources = [
    ...(isObject(value.source) ? [value.source] : []),
    ...(Array.isArray(value.sources) ? value.sources.filter(isObject) : []),
  ];
  return sources.some(
    (source) => isSourceRef(source) && !sourceReadable(source, privacy, kept),
  );
}

/**
 * Any value read from the drive (a record's state, an operation's input),
 * with what rests on private sources withheld.
 */
export function hidePrivate(value: unknown, privacy: ChatPrivacy): unknown {
  const kept = keptIds(privacy);
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk);
    if (!isObject(v)) return v;
    if (isSourceRef(v))
      return sourceReadable(v, privacy, kept)
        ? v
        : { kind: v.kind, withheld: PRIVATE_NOTE };
    if (restsOnPrivate(v, privacy, kept)) return withheldOf(v);
    if (isRecordView(v)) return recordView(v, privacy, kept, walk);
    return Object.fromEntries(
      Object.entries(v).map(([k, child]) => [k, walk(child)]),
    );
  };
  return walk(value);
}

interface RecordView extends Record<string, unknown> {
  id: string;
  documentType: string;
  state?: unknown;
}

/** A record as the reactor's read tools give it. */
function isRecordView(value: Record<string, unknown>): value is RecordView {
  return (
    typeof value.id === "string" &&
    typeof value.documentType === "string" &&
    value.documentType.startsWith("grant-management/") &&
    "state" in value
  );
}

/** Kinds of record whose parts a filter could pick out of their context. */
const PRIVATE_PARTS = new Set([
  "grant-management/settings",
  "grant-management/evidence",
  "grant-management/company",
  "grant-management/application",
]);

/** Whether a filtered read of this kind of record must be refused. */
export const filterRefusedFor = (documentType: unknown) =>
  typeof documentType === "string" && PRIVATE_PARTS.has(documentType);

function recordView(
  view: RecordView,
  privacy: ChatPrivacy,
  kept: Set<string>,
  walk: (v: unknown) => unknown,
): unknown {
  const others = Object.fromEntries(
    Object.entries(view).filter(([key]) => key !== "state"),
  );
  if (kept.has(view.id))
    return { ...others, state: { withheld: PRIVATE_NOTE } };
  const state = isObject(view.state) ? view.state : {};
  const global = isObject(state.global) ? state.global : null;
  if (!global) return { ...others, state: walk(view.state) };
  let cleaned: Record<string, unknown> = global;
  if (view.documentType === "grant-management/settings")
    cleaned = settingsState(global);
  if (
    view.documentType === "grant-management/evidence" &&
    !fileReadable(view.id, global, privacy)
  )
    cleaned = privateFile(global);
  // A company's English can keep the words of a fact since kept from models;
  // only ranking reads it (ADR 0040).
  if (
    view.documentType === "grant-management/company" &&
    global.english != null
  )
    cleaned = { ...global, english: { withheld: PRIVATE_NOTE } };
  if (
    view.documentType === "grant-management/application" &&
    isObject(global.writeBack)
  )
    cleaned = {
      ...global,
      writeBack: writeBackView(global, global.writeBack, privacy, kept),
    };
  return { ...others, state: walk({ ...state, global: cleaned }) };
}

/** A write-back with the answers withheld whose rows rest on a private source. */
function writeBackView(
  global: Record<string, unknown>,
  writeBack: Record<string, unknown>,
  privacy: ChatPrivacy,
  kept: Set<string>,
): Record<string, unknown> {
  const rows = Array.isArray(global.rows) ? global.rows.filter(isObject) : [];
  const closed = new Set(
    rows
      .filter(
        (row) =>
          Array.isArray(row.statements) &&
          row.statements.some(
            (statement: unknown) =>
              isObject(statement) && restsOnPrivate(statement, privacy, kept),
          ),
      )
      .map((row) => row.id),
  );
  return withheldAnswers(writeBack, (part) => closed.has(part.fromId));
}

/** The value with the text of each answer part that `closed` names withheld. */
function withheldAnswers(
  value: Record<string, unknown>,
  closed: (part: Record<string, unknown>) => boolean,
): Record<string, unknown> {
  if (!Array.isArray(value.parts)) return value;
  return {
    ...value,
    parts: value.parts.map((part: unknown) =>
      isObject(part) && part.kind === "ROW" && closed(part)
        ? { ...part, text: PRIVATE_NOTE }
        : part,
    ),
  };
}

/** Settings without the kept items' texts, people's emails and erased files' names. */
function settingsState(
  global: Record<string, unknown>,
): Record<string, unknown> {
  const kept = Array.isArray(global.keptFromModels)
    ? global.keptFromModels
    : [];
  return {
    ...global,
    keptFromModels: { count: kept.length, withheld: PRIVATE_NOTE },
    ...(Array.isArray(global.people)
      ? {
          people: global.people.map((person: unknown) =>
            isObject(person)
              ? { ...person, email: person.email ? PRIVATE_NOTE : null }
              : person,
          ),
        }
      : {}),
    ...(Array.isArray(global.pendingErasures)
      ? {
          pendingErasures: global.pendingErasures.map((erasure: unknown) =>
            isObject(erasure)
              ? { ...erasure, name: PRIVATE_NOTE, why: PRIVATE_NOTE }
              : erasure,
          ),
        }
      : {}),
  };
}

/** A private file's record: its labels and dates, nothing that names or quotes it. */
function privateFile(global: Record<string, unknown>): Record<string, unknown> {
  const hidden = ["title", "issuer", "signedBy", "file", "problem"];
  return Object.fromEntries(
    Object.entries(global).map(([key, value]) =>
      hidden.includes(key) && value != null
        ? [key, PRIVATE_NOTE]
        : [key, value],
    ),
  );
}

/** Settings operations whose details name kept texts, people or erased files. */
const PRIVATE_SETTINGS_CHANGES = new Set([
  "KEEP_FROM_MODELS",
  "ALLOW_TO_MODELS",
  "SET_PERSON",
  "REMOVE_PERSON",
  "RECORD_ERASURE_NEEDED",
  "CONFIRM_ERASURE",
]);

/**
 * A record's history (getRecordHistory) and the drive's recent changes
 * (getRecentChanges), with private titles and details withheld.
 */
export function hidePrivateHistory(
  value: unknown,
  privacy: ChatPrivacy,
): unknown {
  if (!isObject(value)) return hidePrivate(value, privacy);
  const kept = keptIds(privacy);
  const id = typeof value.documentId === "string" ? value.documentId : "";
  const closed =
    kept.has(id) ||
    (value.kind === "evidence" &&
      !fileReadable(id, privacy.evidence.get(id), privacy));
  const records = Array.isArray(value.records)
    ? value.records.map((record: unknown) =>
        privateTitle(record, privacy, kept),
      )
    : undefined;
  const history = Array.isArray(value.history)
    ? value.history.map((row: unknown) => {
        if (!isObject(row)) return row;
        const hidden =
          closed ||
          row.change === "SET_COMPANY_ENGLISH" ||
          (value.kind === "settings" &&
            typeof row.change === "string" &&
            PRIVATE_SETTINGS_CHANGES.has(row.change));
        // An approval copies rows' words without their sources.
        const details =
          row.change === "APPROVE_WRITE_BACK" && isObject(row.details)
            ? withheldAnswers(row.details, () => true)
            : row.details;
        return {
          ...row,
          details: hidden ? PRIVATE_NOTE : hidePrivate(details, privacy),
        };
      })
    : undefined;
  return {
    ...value,
    ...(closed && typeof value.title === "string"
      ? { title: PRIVATE_NOTE }
      : {}),
    ...(records ? { records } : {}),
    ...(history ? { history } : {}),
  };
}

function privateTitle(
  record: unknown,
  privacy: ChatPrivacy,
  kept: Set<string>,
) {
  if (!isObject(record) || typeof record.documentId !== "string") return record;
  const id = record.documentId;
  const closed =
    kept.has(id) ||
    (record.kind === "evidence" &&
      !fileReadable(id, privacy.evidence.get(id), privacy));
  return closed ? { ...record, title: PRIVATE_NOTE } : record;
}

/** Keys that name a vault document. */
const DOCUMENT_KEYS = [
  "documentId",
  "otherDocumentId",
  "targetDocumentId",
  "sourceDocumentId",
  "noteId",
];
/** Keys whose words come from a document; an object holding one must name it. */
const WORD_KEYS = ["content", "snippet", "body", "text", "claim", "excerpt"];

/**
 * A vault tool's result with every document a model may not read withheld:
 * an object naming one (or a link to or from one) is left out of a list and
 * replaced elsewhere, and words that name no document are left out too.
 */
export function hidePrivateVault(
  value: unknown,
  privacy: ChatPrivacy,
): { value: unknown; withheld: number } {
  let withheld = 0;
  const readable = (id: unknown) =>
    typeof id === "string" && privacy.vaultNotes.has(id);
  const closed = (v: Record<string, unknown>): boolean => {
    const named = DOCUMENT_KEYS.filter((key) => key in v);
    if (named.some((key) => !readable(v[key]))) return true;
    if (
      typeof v.linkType === "string" &&
      (!readable(v.from) || !readable(v.to))
    )
      return true;
    return (
      named.length === 0 && WORD_KEYS.some((key) => typeof v[key] === "string")
    );
  };
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v))
      return v.flatMap((item) => {
        if (isObject(item) && closed(item)) {
          withheld++;
          return [];
        }
        return [walk(item)];
      });
    if (!isObject(v)) return v;
    if (closed(v)) {
      withheld++;
      return { withheld: PRIVATE_NOTE };
    }
    return Object.fromEntries(
      Object.entries(v).map(([k, child]) => [k, walk(child)]),
    );
  };
  return { value: walk(value), withheld };
}

/** Whether a vault document may be read by a model. */
export const vaultNoteReadable = (id: unknown, privacy: ChatPrivacy) =>
  typeof id === "string" && privacy.vaultNotes.has(id);

/** Every text a value holds, one per line. */
function textsIn(value: unknown): string {
  const out: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === "string") out.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (isObject(v)) Object.values(v).forEach(walk);
  };
  walk(value);
  return out.join("\n");
}

/** Whether a value quotes something kept from models. */
export function quotesKept(value: unknown, privacy: ChatPrivacy): boolean {
  const kept = privacy.settings.keptFromModels.flatMap((item, index) =>
    item.text ? [{ id: item.id ?? String(index), text: item.text }] : [],
  );
  return kept.length > 0 && quotesKeptText(textsIn(value), kept);
}
