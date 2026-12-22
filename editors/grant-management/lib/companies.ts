/**
 * Pure helpers for grouping a drive's nodes and documents into companies,
 * reading headline company facts, and validating fact values before dispatch.
 */
import type { DocumentOf, GlobalStateOf } from "document-model";
import type { GrantCompany } from "document-models/grant-company";
import type { GrantEvidence } from "document-models/grant-evidence";
import { strings } from "../ui/strings.js";
import { companySizes, isCompanySize } from "../ui/vocabulary.js";
import { fill } from "./call/text.js";
import { formatDay, formatDayTime } from "./dates.js";

export type CompanyDocument = DocumentOf<typeof GrantCompany>;
export type CompanyState = GlobalStateOf<typeof GrantCompany>;
export type CompanyFact = CompanyState["facts"][number];
export type CompanyAward = CompanyState["awards"][number];
export type CompanySigner = CompanyState["signers"][number];
export type EvidenceDocument = DocumentOf<typeof GrantEvidence>;

export type DriveNodeLike = {
  id: string;
  name: string;
  kind: string;
  parentFolder?: string | null;
  documentType?: string;
};

export type DriveCompanyEntry = {
  folderId: string | null;
  folderName: string;
  displayName: string;
  company: CompanyDocument;
  evidence: EvidenceDocument[];
};

const COMPANY_TYPE = "grant-management/company";
const EVIDENCE_TYPE = "grant-management/evidence";

function isFolder(node: DriveNodeLike): boolean {
  return node.kind.toUpperCase() === "FOLDER";
}

function isFile(node: DriveNodeLike): boolean {
  return node.kind.toUpperCase() === "FILE";
}

/** Finds a confirmed fact for `key`, falling back to the first unconfirmed one. */
export function primaryFactForKey(
  facts: readonly CompanyFact[],
  key: CompanyFact["key"],
): CompanyFact | undefined {
  return (
    facts.find((f) => f.key === key && f.confirmedBy != null) ??
    facts.find((f) => f.key === key)
  );
}

/** Resolves a company's display name from its NAME fact, document header, or folder name. */
export function companyDisplayName(
  company: CompanyDocument,
  folderName?: string,
): string {
  const nameFact = primaryFactForKey(company.state.global.facts, "NAME");
  return (
    nameFact?.value.trim() ||
    company.header.name.trim() ||
    folderName?.trim() ||
    strings.company.untitledCompany
  );
}

/**
 * Groups drive nodes and loaded documents into companies.
 *
 * A company is a folder holding one `grant-management/company` document and its
 * `grant-management/evidence` documents. Any company document placed at the
 * drive root (outside a folder) is still returned with `folderId: null` so it
 * is never silently hidden.
 */
export function groupDriveCompanies(
  nodes: readonly DriveNodeLike[],
  companyDocs: readonly CompanyDocument[],
  evidenceDocs: readonly EvidenceDocument[],
): DriveCompanyEntry[] {
  const foldersById = new Map<string, DriveNodeLike>();
  const fileNodeById = new Map<string, DriveNodeLike>();
  const evidenceNodeIdsByFolder = new Map<string, string[]>();

  for (const node of nodes) {
    if (isFolder(node)) {
      foldersById.set(node.id, node);
    } else if (isFile(node)) {
      fileNodeById.set(node.id, node);
      if (node.documentType === EVIDENCE_TYPE && node.parentFolder) {
        const list = evidenceNodeIdsByFolder.get(node.parentFolder) ?? [];
        list.push(node.id);
        evidenceNodeIdsByFolder.set(node.parentFolder, list);
      }
    }
  }

  const evidenceById = new Map<string, EvidenceDocument>(
    evidenceDocs.map((doc) => [doc.header.id, doc]),
  );

  const entries: DriveCompanyEntry[] = [];

  for (const company of companyDocs) {
    const fileNode = fileNodeById.get(company.header.id);
    if (fileNode?.documentType && fileNode.documentType !== COMPANY_TYPE) {
      continue;
    }
    const folderId = fileNode?.parentFolder ?? null;
    const folder = folderId ? foldersById.get(folderId) : undefined;
    const folderName = folder?.name ?? company.header.name;
    const evidenceIds = folderId
      ? (evidenceNodeIdsByFolder.get(folderId) ?? [])
      : [];
    const evidence = evidenceIds
      .map((id) => evidenceById.get(id))
      .filter((doc): doc is EvidenceDocument => doc !== undefined)
      .sort((a, b) => {
        const aTime = a.state.global.addedAt ?? a.header.createdAtUtcIso;
        const bTime = b.state.global.addedAt ?? b.header.createdAtUtcIso;
        return bTime.localeCompare(aTime);
      });

    entries.push({
      folderId,
      folderName,
      displayName: companyDisplayName(company, folderName),
      company,
      evidence,
    });
  }

  return entries.sort((a, b) =>
    a.displayName.localeCompare(b.displayName, undefined, {
      sensitivity: "base",
    }),
  );
}

/**
 * Evidence that belongs to no company: at the drive's top level, or in a
 * folder without a company document. It is shown on its own so that no file
 * is ever out of sight.
 */
export function evidenceOutsideCompanies(
  entries: readonly Pick<DriveCompanyEntry, "evidence">[],
  evidenceDocs: readonly EvidenceDocument[],
): EvidenceDocument[] {
  const held = new Set(
    entries.flatMap((entry) => entry.evidence.map((doc) => doc.header.id)),
  );
  return evidenceDocs
    .filter((doc) => !held.has(doc.header.id))
    .toSorted((a, b) =>
      (b.state.global.addedAt ?? b.header.createdAtUtcIso).localeCompare(
        a.state.global.addedAt ?? a.header.createdAtUtcIso,
      ),
    );
}

/** True when another company already goes by this name, whatever its case and spacing. */
export function companyNameTaken(
  name: string,
  companies: readonly Pick<DriveCompanyEntry, "displayName">[],
): boolean {
  const wanted = name.trim().replace(/\s+/g, " ").toLocaleLowerCase();
  return companies.some(
    (each) =>
      each.displayName.trim().replace(/\s+/g, " ").toLocaleLowerCase() ===
      wanted,
  );
}

const NUMBER_PATTERN = /^\d+(\.\d+)?$/;
const DAY_PATTERN = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/** A GitHub organisation, person or repository, as the reducer takes it. */
const CODE_PAGE_PATTERN =
  /^https:\/\/(www\.)?github\.com\/[\w.-]+(\/[\w.-]+)?\/?$/;

const FACT_VALUE_RULES: Partial<
  Record<CompanyFact["key"], { test: (v: string) => boolean; hint: string }>
> = {
  PARTICIPANT_CODE: {
    test: (v) => /^\d{9}$/.test(v),
    hint: strings.company.factHintParticipantCode,
  },
  COUNTRY: {
    test: (v) => /^[A-Z]{2}$/.test(v),
    hint: strings.company.factHintCountry,
  },
  REGISTERED_ON: {
    test: (v) => DAY_PATTERN.test(v),
    hint: strings.company.factHintRegisteredOn,
  },
  SIZE: {
    test: (v) => ["MICRO", "SMALL", "MEDIUM", "LARGE"].includes(v),
    hint: strings.company.factHintSize,
  },
  EMPLOYEES: {
    test: (v) => NUMBER_PATTERN.test(v),
    hint: strings.company.factHintNumber,
  },
  RESEARCH_STAFF: {
    test: (v) => NUMBER_PATTERN.test(v),
    hint: strings.company.factHintNumber,
  },
  TURNOVER: {
    test: (v) => NUMBER_PATTERN.test(v),
    hint: strings.company.factHintAmount,
  },
  BALANCE_SHEET_TOTAL: {
    test: (v) => NUMBER_PATTERN.test(v),
    hint: strings.company.factHintAmount,
  },
  SHARE_CAPITAL: {
    test: (v) => NUMBER_PATTERN.test(v),
    hint: strings.company.factHintAmount,
  },
  CODE_PAGE: {
    test: (v) => CODE_PAGE_PATTERN.test(v),
    hint: strings.company.factHintCodePage,
  },
};

/** Validates a fact's value against the reducer's shape rules. Returns an error message or null. */
export function validateFactValue(
  key: CompanyFact["key"],
  value: string,
): string | null {
  const trimmed = value.trim();
  if (!trimmed) return strings.company.factValueRequired;
  const rule = FACT_VALUE_RULES[key];
  if (rule && !rule.test(trimmed)) return rule.hint;
  return null;
}

/** Optional format hint shown under the value input for structured fact keys. */
export function factValueHint(key: CompanyFact["key"]): string | undefined {
  return FACT_VALUE_RULES[key]?.hint;
}

/** The keys a search for facts looks for. `OTHER` is named by its label, so it is never "missing". */
export const SEARCHED_FACT_KEYS = [
  "NAME",
  "TAX_NUMBER",
  "REGISTRATION_NUMBER",
  "PARTICIPANT_CODE",
  "COUNTRY",
  "REGION",
  "ADDRESS",
  "LEGAL_FORM",
  "REGISTERED_ON",
  "MAIN_ACTIVITY",
  "SIZE",
  "EMPLOYEES",
  "TURNOVER",
  "BALANCE_SHEET_TOTAL",
  "SHARE_CAPITAL",
  "RESEARCH_STAFF",
] as const satisfies readonly CompanyFact["key"][];

/** The keys the company has no fact for yet, in any year, confirmed or not. */
export function missingFactKeys(
  facts: readonly Pick<CompanyFact, "key">[],
): CompanyFact["key"][] {
  const held = new Set(facts.map((fact) => fact.key));
  return SEARCHED_FACT_KEYS.filter((key) => !held.has(key));
}

type Maker = "MODEL" | "PERSON";

/** Who found a fact. Older facts don't say: a source other than a person then means a model. */
export function factMaker(
  fact: Pick<CompanyFact, "source"> & { madeBy?: Maker | null },
): Maker {
  return fact.madeBy ?? (fact.source.kind === "PERSON" ? "PERSON" : "MODEL");
}

const NUMBER_FORMAT = new Intl.NumberFormat("en-IE", {
  maximumFractionDigits: 2,
});

const AMOUNT_KEYS: readonly CompanyFact["key"][] = [
  "TURNOVER",
  "BALANCE_SHEET_TOTAL",
  "SHARE_CAPITAL",
];
const COUNT_KEYS: readonly CompanyFact["key"][] = [
  "EMPLOYEES",
  "RESEARCH_STAFF",
];

/**
 * A fact's value as a person reads it: a size by its name, a day as a day,
 * a number with its thousands marked, and an amount in euros. Anything else,
 * and a value that doesn't fit its key, shows as it is.
 */
export function formatFactValue(
  fact: Pick<CompanyFact, "key" | "value">,
): string {
  const value = fact.value.trim();
  if (fact.key === "SIZE" && isCompanySize(value)) {
    return companySizes[value][0];
  }
  if (fact.key === "REGISTERED_ON") return formatDay(value) || value;
  if (!NUMBER_PATTERN.test(value)) return value;
  if (AMOUNT_KEYS.includes(fact.key)) {
    return new Intl.NumberFormat("en-IE", {
      style: "currency",
      currency: "EUR",
      maximumFractionDigits: 2,
    }).format(Number(value));
  }
  if (COUNT_KEYS.includes(fact.key)) {
    return NUMBER_FORMAT.format(Number(value));
  }
  return value;
}

export type FactSourceView = {
  kind: CompanyFact["source"]["kind"];
  /** The evidence file's title, when the source is one of this company's files. */
  documentTitle: string | null;
  /** The document's id, when there is one and no title for it. */
  documentId: string | null;
  page: number | null;
  url: string | null;
  quote: string | null;
  seenAt: string;
  /** The evidence document whose page can be shown, when the source names one and a page. */
  pageOf: string | null;
  /** True when a job's model found the value. It stays marked so after a person confirms or changes it. */
  foundByModel: boolean;
  /** True when a person changed a value a model found. */
  editedByPerson: boolean;
};

/** The name an evidence file goes by on the Company screen. */
export function evidenceTitle(doc: EvidenceDocument): string {
  const state = doc.state.global;
  return state.title?.trim() || state.file?.name || doc.header.name;
}

/**
 * What to show of a fact's source: the document by its title, the page, the
 * exact words, and whether the page itself can be shown. `evidence` is every
 * evidence file in the drive, so a file of another company is named too.
 */
export function factSourceView(
  fact: Pick<CompanyFact, "source"> & {
    madeBy?: Maker | null;
    edited?: boolean | null;
  },
  evidence: readonly EvidenceDocument[],
): FactSourceView {
  const { source } = fact;
  const doc =
    source.kind === "EVIDENCE" && source.documentId
      ? evidence.find((each) => each.header.id === source.documentId)
      : undefined;
  const title = doc === undefined ? null : evidenceTitle(doc);
  return {
    kind: source.kind,
    documentTitle: title,
    documentId: title === null ? (source.documentId ?? null) : null,
    page: source.page ?? null,
    url: source.url ?? null,
    quote: source.quote?.trim() || null,
    seenAt: source.seenAt,
    pageOf:
      source.kind === "EVIDENCE" && source.documentId && source.page != null
        ? source.documentId
        : null,
    foundByModel: factMaker(fact) === "MODEL",
    editedByPerson: factMaker(fact) === "MODEL" && fact.edited === true,
  };
}

/** A source a person can give: a note, a web page, or a page of an evidence file. */
export type SourceDraft = {
  /** AS_IS keeps a vault note or a call as the source, which a person can't pick. */
  kind: "PERSON" | "WEB" | "EVIDENCE" | "AS_IS";
  url: string;
  documentId: string;
  /** The page, as typed. Empty when none. */
  page: string;
  /** The exact words, or a person's note. */
  quote: string;
};

export type CompanySource = CompanyFact["source"];
export type SourceInput = {
  kind: CompanySource["kind"];
  documentId?: string | null;
  fileId?: string | null;
  url?: string | null;
  page?: number | null;
  quote?: string | null;
  seenAt: string;
};

/** The draft a source dialog starts from: the source as it is, or a person's note for a new value. */
export function sourceDraftOf(source: CompanySource | undefined): SourceDraft {
  const blank: SourceDraft = {
    kind: "PERSON",
    url: "",
    documentId: "",
    page: "",
    quote: "",
  };
  if (source === undefined) return blank;
  const kind =
    source.kind === "VAULT" || source.kind === "CALL" ? "AS_IS" : source.kind;
  return {
    kind,
    url: source.url ?? "",
    documentId: source.documentId ?? "",
    page: source.page == null ? "" : String(source.page),
    quote: source.quote ?? "",
  };
}

const sameDraft = (a: SourceDraft, b: SourceDraft) =>
  a.kind === b.kind &&
  a.url.trim() === b.url.trim() &&
  a.documentId === b.documentId &&
  a.page.trim() === b.page.trim() &&
  a.quote.trim() === b.quote.trim();

/** Why a source draft can't be saved, or null. A web page needs its link, a file needs to be chosen, a page is a whole number from 1. */
export function sourceDraftProblem(draft: SourceDraft): string | null {
  if (draft.kind === "WEB") {
    let url: URL | null = null;
    try {
      url = new URL(draft.url.trim());
    } catch {
      url = null;
    }
    if (url === null || (url.protocol !== "https:" && url.protocol !== "http:"))
      return strings.company.sourceUrlRequired;
  }
  if (draft.kind === "EVIDENCE") {
    if (draft.documentId === "") return strings.company.sourceFileRequired;
    const page = draft.page.trim();
    if (page !== "" && !/^[1-9]\d{0,4}$/.test(page))
      return strings.company.sourcePageInvalid;
  }
  return null;
}

/**
 * The source to save. Null when the person left the source as it was, so the
 * old one stays exactly, with its kind and the day it was seen.
 */
export function sourceFromDraft(
  draft: SourceDraft,
  existing: CompanySource | undefined,
  now: string,
): SourceInput | null {
  if (existing !== undefined && sameDraft(draft, sourceDraftOf(existing)))
    return null;
  const quote = draft.quote.trim() || null;
  switch (draft.kind) {
    case "WEB":
      return { kind: "WEB", url: draft.url.trim(), quote, seenAt: now };
    case "EVIDENCE":
      return {
        kind: "EVIDENCE",
        documentId: draft.documentId,
        page: draft.page.trim() === "" ? null : Number(draft.page.trim()),
        quote,
        seenAt: now,
      };
    case "AS_IS":
      // Only an unchanged vault note or call is kept as it is; a changed note is a person's.
      return existing !== undefined &&
        (existing.kind === "VAULT" || existing.kind === "CALL")
        ? { ...existing, quote }
        : { kind: "PERSON", quote, seenAt: now };
    default:
      return { kind: "PERSON", quote, seenAt: now };
  }
}

/** The values a person saves for a fact. A null source keeps the one it has. */
export type FactSave = {
  key: CompanyFact["key"];
  label?: string;
  year?: number;
  value: string;
  source: SourceInput | null;
};

export type SetFactInput = {
  id: string;
  key: CompanyFact["key"];
  label?: string | null;
  year?: number | null;
  value: string;
  source: SourceInput;
  madeBy: "PERSON";
  replaces?: string;
};

/**
 * What saving a fact does. Nothing when nothing changed, so a confirmed fact
 * keeps its confirmation. An unconfirmed fact changes in place. A confirmed
 * one is replaced by a new fact in one step (ADR 0013). A value a model found
 * keeps its source unless the person gives another, and the reducer keeps the
 * model's mark.
 *
 * A value that is the person's own, new or one they set before, is confirmed
 * in the same step: typing it is agreeing with it. A value a model found stays
 * unconfirmed after a person edits it, so it is still checked against its
 * source.
 */
export function planFactSave(
  existing: CompanyFact | undefined,
  values: FactSave,
  next: { id: string; now: string },
):
  { kind: "NOTHING" } | { kind: "SET"; input: SetFactInput; confirm: boolean } {
  const label = values.key === "OTHER" ? values.label?.trim() || null : null;
  const fields = {
    key: values.key,
    label,
    year: values.year ?? null,
    value: values.value.trim(),
    madeBy: "PERSON" as const,
  };
  if (existing === undefined) {
    return {
      kind: "SET",
      input: {
        id: next.id,
        ...fields,
        source: values.source ?? { kind: "PERSON", seenAt: next.now },
      },
      confirm: true,
    };
  }
  const unchanged =
    values.source === null &&
    existing.key === fields.key &&
    (existing.year ?? null) === fields.year &&
    existing.value.trim() === fields.value &&
    (fields.key !== "OTHER" || (existing.label?.trim() || null) === label);
  if (unchanged) return { kind: "NOTHING" };
  const source: SourceInput = values.source ?? { ...existing.source };
  const confirm = factMaker(existing) === "PERSON";
  return existing.confirmedBy == null
    ? { kind: "SET", input: { id: existing.id, ...fields, source }, confirm }
    : {
        kind: "SET",
        input: { id: next.id, ...fields, source, replaces: existing.id },
        confirm,
      };
}

export type FactsOutcome = NonNullable<CompanyState["factsOutcome"]>;

/** How the last search for facts ended, in words, or null when it isn't known. */
export function factsOutcomeSentence(
  outcome: FactsOutcome | null | undefined,
): { tone: "green" | "amber" | "blue"; text: string } | null {
  if (outcome == null) return null;
  const when = formatDayTime(outcome.at);
  const words = strings.company;
  switch (outcome.outcome) {
    case "FOUND":
      return {
        tone: "green",
        text:
          outcome.count === 1
            ? fill(words.factsOutcomeFoundOne, { when })
            : fill(words.factsOutcomeFoundMany, {
                when,
                n: outcome.count ?? 0,
              }),
      };
    case "NOTHING_FOUND":
      return {
        tone: "blue",
        text: fill(words.factsOutcomeNothingFound, { when }),
      };
    case "NOTHING_TO_READ":
      return {
        tone: "amber",
        text: fill(words.factsOutcomeNothingToRead, { when }),
      };
    case "NOTHING_MISSING":
      return {
        tone: "blue",
        text: fill(words.factsOutcomeNothingMissing, { when }),
      };
    default: {
      const reasons: Record<string, string> = words.factsStopReasons;
      const why =
        outcome.reason != null && Object.hasOwn(reasons, outcome.reason)
          ? reasons[outcome.reason]
          : words.factsStopUnknown;
      return {
        tone: "amber",
        text: fill(words.factsOutcomeStopped, { when, why }),
      };
    }
  }
}

/** An application as far as a fact change cares: whom it applies as, and its stage. */
type AppliesAs = {
  header: { id: string };
  state: { global: { companyId?: string | null; stage: string } };
};

/** Stages in which a changed fact can still change a check. */
const CHECKED_STAGES = new Set(["CONSIDERING", "PREPARING"]);

/**
 * The applications whose checks a changed fact of this company may change:
 * those that apply as it and are still being decided or prepared.
 */
export function applicationsToRecheck(
  applications: readonly AppliesAs[],
  companyId: string,
): string[] {
  return applications
    .filter(
      (each) =>
        each.state.global.companyId === companyId &&
        CHECKED_STAGES.has(each.state.global.stage),
    )
    .map((each) => each.header.id);
}
