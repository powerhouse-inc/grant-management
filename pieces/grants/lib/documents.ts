/**
 * Typed reads of the six Grant Management document types, over the
 * documents port. Jobs read through these, so the type id of each model is
 * written in one place.
 */
import type { GlobalStateOf } from "document-model";
import type { GrantApplication } from "../../../document-models/grant-application/index.js";
import type { GrantCall } from "../../../document-models/grant-call/index.js";
import type { GrantCompany } from "../../../document-models/grant-company/index.js";
import type { GrantEvidence } from "../../../document-models/grant-evidence/index.js";
import type { GrantSettings } from "../../../document-models/grant-settings/index.js";
import type { GrantSource } from "../../../document-models/grant-source/index.js";
import { isGrantsDrive } from "../../../editors/grant-management/kit/drive/grants-drive.js";
import type { Doc, Drive, Ports } from "./ports.js";

export const TYPES = {
  company: "grant-management/company",
  evidence: "grant-management/evidence",
  call: "grant-management/call",
  application: "grant-management/application",
  source: "grant-management/source",
  settings: "grant-management/settings",
} as const;

export type DocumentType = (typeof TYPES)[keyof typeof TYPES];

export type CompanyState = GlobalStateOf<typeof GrantCompany>;
export type EvidenceState = GlobalStateOf<typeof GrantEvidence>;
export type CallState = GlobalStateOf<typeof GrantCall>;
export type ApplicationState = GlobalStateOf<typeof GrantApplication>;
export type SourceState = GlobalStateOf<typeof GrantSource>;
export type SettingsState = GlobalStateOf<typeof GrantSettings>;

type StateOf = {
  [TYPES.company]: CompanyState;
  [TYPES.evidence]: EvidenceState;
  [TYPES.call]: CallState;
  [TYPES.application]: ApplicationState;
  [TYPES.source]: SourceState;
  [TYPES.settings]: SettingsState;
};

/** The stages in which an application is still being worked on. */
const OPEN_STAGES: readonly string[] = [
  "CONSIDERING",
  "PREPARING",
  "SUBMITTED",
  "ANSWERING",
];

type Reader = Pick<Ports, "documents">;

/** The document when it exists and has this type, or null. */
export async function read<T extends DocumentType>(
  ports: Reader,
  type: T,
  id: string,
): Promise<Doc<StateOf[T]> | null> {
  const found = await ports.documents.get(id);
  // The type was checked on the line before, so the state is that type's.
  return found?.type === type ? (found as Doc<StateOf[T]>) : null;
}

/** Every document of a type, in one drive or in all of them. */
export async function all<T extends DocumentType>(
  ports: Reader,
  type: T,
  driveId?: string,
): Promise<Doc<StateOf[T]>[]> {
  const found = await ports.documents.find({ type, driveId });
  return found.filter((each) => each.type === type) as Doc<StateOf[T]>[];
}

/**
 * The Grant Management drives, in a steady order: those whose preferred
 * editor is this app's (ADR 0023). Each holds its own settings, sources,
 * calls, companies, evidence and applications, and nothing of one is read
 * for another. A document in any other drive is no job's business.
 */
export async function grantsDrives(ports: Reader): Promise<Drive[]> {
  const drives = await ports.documents.drives();
  return drives
    .filter((drive) =>
      isGrantsDrive({ meta: { preferredEditor: drive.preferredEditor } }),
    )
    .toSorted((a, b) => a.id.localeCompare(b.id));
}

/** The grants drive that holds the document, or null when it is in no grants drive. */
export async function grantsDriveOf(
  ports: Reader,
  documentId: string,
): Promise<string | null> {
  const driveId = await ports.documents.driveOf(documentId);
  const drives = await grantsDrives(ports);
  return drives.some((drive) => drive.id === driveId) ? driveId : null;
}

export type CompanyDrive = { driveId: string; settings: Doc<SettingsState> };

/** Every grants drive that holds a settings document, in a steady order. */
export async function companyDrives(ports: Reader): Promise<CompanyDrive[]> {
  const found: CompanyDrive[] = [];
  for (const drive of await grantsDrives(ports)) {
    const settings = (await all(ports, TYPES.settings, drive.id)).at(0);
    if (settings !== undefined) found.push({ driveId: drive.id, settings });
  }
  return found;
}

/**
 * The settings that rule a document: those of its own grants drive, or null
 * when that drive has none or the document is in no grants drive. Another
 * drive's settings never rule it.
 */
export async function settingsFor(
  ports: Reader,
  documentId: string,
): Promise<CompanyDrive | null> {
  const driveId = await ports.documents.driveOf(documentId);
  const drives = await companyDrives(ports);
  return drives.find((each) => each.driveId === driveId) ?? null;
}

export function isOpen(application: Pick<ApplicationState, "stage">): boolean {
  return OPEN_STAGES.includes(application.stage);
}

/** Every document of a type in the grants drives, drive by drive. */
export async function inGrantsDrives<T extends DocumentType>(
  ports: Reader,
  type: T,
): Promise<Doc<StateOf[T]>[]> {
  const found: Doc<StateOf[T]>[] = [];
  for (const drive of await grantsDrives(ports)) {
    found.push(...(await all(ports, type, drive.id)));
  }
  return found;
}

/** Every application, in every grants drive, that is still being worked on. */
export async function openApplications(
  ports: Reader,
): Promise<Doc<ApplicationState>[]> {
  const applications = await inGrantsDrives(ports, TYPES.application);
  return applications.filter((each) => isOpen(each.state));
}
