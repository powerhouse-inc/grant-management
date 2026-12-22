/**
 * Invented applications, calls and evidence for the tests of the
 * Application screen's logic. No name here belongs to a real company,
 * funder or person.
 */
import { GrantApplication } from "document-models/grant-application";
import { GrantEvidence } from "document-models/grant-evidence";
import type { EvidenceEntry } from "../checks.js";
import type {
  ApplicationState,
  CallRequirement,
  CallView,
  EvidenceState,
  Finding,
  FunderRequest,
  Package,
  Row,
  Statement,
} from "../types.js";

export const DECIDER = "0x00000000000000000000000000000000000000d1";
export const PERSON = "0x00000000000000000000000000000000000000a2";
export const STRANGER = "0x00000000000000000000000000000000000000f3";

export const NOW = "2026-10-01T09:00:00.000Z";

export function anApplication(
  changes: Partial<ApplicationState> = {},
): ApplicationState {
  return {
    ...GrantApplication.utils.createDocument().state.global,
    callId: "call-1",
    callVersion: 1,
    companyId: "company-1",
    stage: "PREPARING",
    aiRule: "ALLOWED",
    people: [
      { address: DECIDER, name: "Mira Example", mayDecide: true },
      { address: PERSON, name: "Tomas Example", mayDecide: false },
    ],
    ...changes,
  };
}

export function statement(
  id: string,
  text: string,
  changes: Partial<Statement> = {},
): Statement {
  return { id, text, madeBy: "PERSON", edited: false, sources: [], ...changes };
}

export function row(id: string, changes: Partial<Row> = {}): Row {
  return {
    id,
    askedById: `req-${id}`,
    mandatory: true,
    ownerId: null,
    state: "OPEN",
    statements: [],
    evidenceIds: [],
    question: null,
    answer: null,
    ...changes,
  };
}

export function requirement(
  id: string,
  changes: Partial<CallRequirement> = {},
): CallRequirement {
  return {
    id,
    number: id.replace("req-", ""),
    text: `What the call asks for in ${id}`,
    kind: "ANSWER",
    mandatory: true,
    formFileId: null,
    limit: null,
    limitUnit: null,
    copies: null,
    maxAgeDays: null,
    formats: [],
    source: null,
    gone: false,
    changedIn: 1,
    ...changes,
  };
}

export function aCall(changes: Partial<CallView> = {}): CallView {
  return {
    id: "call-1",
    title: "Pilot lines for small makers",
    funder: "Harbour Innovation Fund",
    programme: "Maker pilots",
    version: 1,
    aiRule: { rule: "ALLOWED", source: null },
    amountMin: null,
    amountMax: null,
    fundingRate: null,
    fundingRatesBySize: [],
    currency: "EUR",
    languages: [],
    files: [{ id: "file-guide", name: "guide.pdf" }],
    cutOffs: [],
    requirements: [],
    conditions: [],
    criteria: [],
    ...changes,
  };
}

export function evidence(
  id: string,
  changes: Partial<EvidenceState> = {},
): EvidenceEntry {
  return {
    id,
    state: {
      ...GrantEvidence.utils.createDocument().state.global,
      title: `File ${id}`,
      kind: "TAX_CERTIFICATE",
      file: {
        ref: `attachment://v1:${id}`,
        name: `${id}.pdf`,
        mimeType: "application/pdf",
      },
      ...changes,
    },
  };
}

export function finding(id: string, changes: Partial<Finding> = {}): Finding {
  return {
    id,
    from: "CODE",
    check: "row.missing",
    blocks: false,
    rowId: null,
    quote: null,
    text: `Finding ${id}`,
    state: "OPEN",
    because: null,
    fix: null,
    serious: null,
    criterionId: null,
    ...changes,
  };
}

export function aPackage(id: string, changes: Partial<Package> = {}): Package {
  return {
    id,
    purpose: "SUBMIT",
    file: {
      ref: `attachment://v1:${id}`,
      name: `${id}.zip`,
      mimeType: "application/zip",
    },
    personalFileIds: [],
    builtAt: "2026-09-30T10:00:00.000Z",
    callVersion: 1,
    outdated: false,
    ...changes,
  };
}

export function aRequest(
  id: string,
  changes: Partial<FunderRequest> = {},
): FunderRequest {
  return {
    id,
    receivedAt: "2026-11-02T08:00:00.000Z",
    dueAt: "2026-11-12T16:00:00.000Z",
    timeZone: "Europe/Brussels",
    text: "Send the missing certificate.",
    rowIds: [],
    letterId: null,
    answeredAt: null,
    packageId: null,
    ...changes,
  };
}
