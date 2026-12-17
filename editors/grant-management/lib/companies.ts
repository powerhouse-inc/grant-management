/**
 * Pure helpers for grouping a drive's nodes and documents into companies,
 * reading headline company facts, and validating fact values before dispatch.
 */
import type { DocumentOf, GlobalStateOf } from "document-model";
import type { GrantCompany } from "document-models/grant-company";
import type { GrantEvidence } from "document-models/grant-evidence";
import { strings } from "../ui/strings.js";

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

const NUMBER_PATTERN = /^\d+(\.\d+)?$/;
const DAY_PATTERN = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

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
  /** True when a job's model found the value. It stays marked so after a person confirms it. */
  foundByModel: boolean;
};

/** The name an evidence file goes by on the Company screen. */
export function evidenceTitle(doc: EvidenceDocument): string {
  const state = doc.state.global;
  return state.title?.trim() || state.file?.name || doc.header.name;
}

/**
 * What to show of a fact's source: the document by its title, the page, the
 * exact words, and whether the page itself can be shown.
 */
export function factSourceView(
  fact: Pick<CompanyFact, "source">,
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
    foundByModel: source.kind !== "PERSON",
  };
}
