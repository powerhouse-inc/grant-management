/**
 * What a job may offer a model from a company drive: the evidence, the vault
 * notes and the company facts that `mayRead` allows. A job picks from these
 * before it asks, because `askModel` refuses the whole question when one
 * piece of it isn't readable.
 *
 * A fact counts as private when the file or note it was read from is
 * private, so a figure taken from a confidential file doesn't leave with
 * the facts.
 */
import { mayRead } from "../../../editors/grant-management/kit/rules/may-read.js";
import type { Material } from "./ask-model.js";
import {
  TYPES,
  all,
  type CompanyState,
  type EvidenceState,
  type SettingsState,
} from "./documents.js";
import type { Doc, Ports } from "./ports.js";

type Fact = CompanyState["facts"][number];
type Source = Fact["source"];

/** The kinds of evidence most likely to hold what a job looks for, best first. */
const USEFUL_KINDS = [
  "REGISTER_EXTRACT",
  "ACCOUNTS",
  "TAX_CERTIFICATE",
  "PAST_APPLICATION",
  "CONTRACT",
  "LETTER",
  "OFFER",
];

const fileOf = (evidence: Doc<EvidenceState>) =>
  ({
    kind: "FILE",
    id: evidence.id,
    evidenceKind: evidence.state.kind,
    confidential: evidence.state.confidential,
    personal: evidence.state.personal,
  }) as const;

/** Whether a model may read this evidence file. */
export function isReadable(
  evidence: Doc<EvidenceState>,
  settings: SettingsState,
): boolean {
  return mayRead(fileOf(evidence), settings).allowed;
}

/**
 * The evidence of a drive that a model may read and that has text.
 * @param first ids to put first, such as the files a row already points at
 */
export async function readableEvidence(
  ports: Pick<Ports, "documents">,
  driveId: string,
  settings: SettingsState,
  most: number,
  first: string[] = [],
): Promise<Doc<EvidenceState>[]> {
  const rank = (each: Doc<EvidenceState>) => {
    if (first.includes(each.id)) return -1;
    const index = USEFUL_KINDS.indexOf(each.state.kind ?? "");
    return index === -1 ? USEFUL_KINDS.length : index;
  };
  return (await all(ports, TYPES.evidence, driveId))
    .filter((each) => (each.state.pages ?? 0) > 0 && isReadable(each, settings))
    .toSorted((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id))
    .slice(0, most);
}

/** The notes of the vault that match the words and that a model may read. */
export async function readableNotes(
  ports: Pick<Ports, "vault">,
  settings: SettingsState,
  words: string,
  most: number,
): Promise<string[]> {
  if (settings.vaultDriveId == null || words.trim() === "") return [];
  const notes = await ports.vault.search(
    settings.vaultDriveId,
    words,
    most * 4,
  );
  return notes
    .filter(
      (note) =>
        mayRead({ kind: "NOTE", id: note.id, topics: note.topics }, settings)
          .allowed,
    )
    .slice(0, most)
    .map((note) => note.id);
}

/** The key of the data block a fact is sent in. A quote names it. */
export const factKey = (factId: string) => `fact:${factId}`;

export type Sendable = {
  facts: Fact[];
  awards: CompanyState["awards"];
};

/**
 * The facts and awards of a company a model may see: those a person gave,
 * those from a web page or a call, and those read from a file or a note
 * that a model may read itself.
 */
export async function sendable(
  ports: Pick<Ports, "documents" | "vault">,
  company: Doc<CompanyState>,
  driveId: string,
  settings: SettingsState,
): Promise<Sendable> {
  const evidence = new Map(
    (await all(ports, TYPES.evidence, driveId)).map((each) => [each.id, each]),
  );
  const held = [...company.state.facts, ...company.state.awards];
  const noteIds = held.flatMap(({ source }) =>
    source.kind === "VAULT" && source.documentId != null
      ? [source.documentId]
      : [],
  );
  const notes =
    noteIds.length > 0 && settings.vaultDriveId != null
      ? await ports.vault.notes(settings.vaultDriveId, noteIds)
      : [];
  const open = ({ source }: { source: Source }): boolean => {
    if (source.kind === "EVIDENCE") {
      const file = evidence.get(source.documentId ?? "");
      return file !== undefined && isReadable(file, settings);
    }
    if (source.kind === "VAULT") {
      const note = notes.find((each) => each.id === source.documentId);
      return (
        note !== undefined &&
        mayRead({ kind: "NOTE", id: note.id, topics: note.topics }, settings)
          .allowed
      );
    }
    return true;
  };
  return {
    facts: company.state.facts.filter(open),
    awards: company.state.awards.filter(open),
  };
}

/** The facts of a company a model may see. */
export async function sendableFacts(
  ports: Pick<Ports, "documents" | "vault">,
  company: Doc<CompanyState>,
  driveId: string,
  settings: SettingsState,
): Promise<Fact[]> {
  return (await sendable(ports, company, driveId, settings)).facts;
}

/** One data block per fact, so a quote can name the fact it rests on. */
export function factBlocks(facts: Fact[]): Material[] {
  return facts.map((fact) => ({
    kind: "OURS",
    key: factKey(fact.id),
    label: "A fact about the company",
    text: `${fact.key === "OTHER" ? (fact.label ?? "OTHER") : fact.key}${
      fact.year == null ? "" : ` (${fact.year})`
    }: ${fact.value}`,
  }));
}

/** A source as an application stores it, from the source of a fact or an award. */
export function sourceOfFact(held: { source: Source }) {
  const { kind, documentId, fileId, url, page, quote, seenAt } = held.source;
  return {
    kind,
    documentId: documentId ?? undefined,
    fileId: fileId ?? undefined,
    url: url ?? undefined,
    page: page ?? undefined,
    quote: quote ?? undefined,
    seenAt,
  };
}
