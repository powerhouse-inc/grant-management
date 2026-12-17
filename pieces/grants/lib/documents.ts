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
import type { Doc, Ports } from "./ports.js";

export const TYPES = {
  company: "grant-management/company",
  evidence: "grant-management/evidence",
  call: "grant-management/call",
  application: "grant-management/application",
  source: "grant-management/source",
  settings: "grant-management/settings",
} as const;

export type DocumentType = (typeof TYPES)[keyof typeof TYPES];

/** The slug of the single Grant Management drive. */
export const CALLS_DRIVE_SLUG = "grant-management";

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

/** The drive that holds sources and calls, or null when it isn't there yet. */
export async function callsDriveId(ports: Reader): Promise<string | null> {
  const drives = await ports.documents.drives();
  return drives.find((drive) => drive.slug === CALLS_DRIVE_SLUG)?.id ?? null;
}

export type CompanyDrive = { driveId: string; settings: Doc<SettingsState> };

/** Every drive that holds a settings document, in a steady order. */
export async function companyDrives(ports: Reader): Promise<CompanyDrive[]> {
  const drives = await ports.documents.drives();
  const found: CompanyDrive[] = [];
  for (const drive of drives.toSorted((a, b) => a.id.localeCompare(b.id))) {
    const settings = (await all(ports, TYPES.settings, drive.id)).at(0);
    if (settings !== undefined) found.push({ driveId: drive.id, settings });
  }
  return found;
}

/**
 * The settings that rule a document: those of its own drive. The calls drive
 * has none, so a source or a call falls under the first company drive.
 */
export async function settingsFor(
  ports: Reader,
  documentId: string,
): Promise<CompanyDrive | null> {
  const drives = await companyDrives(ports);
  const driveId = await ports.documents.driveOf(documentId);
  return (
    drives.find((each) => each.driveId === driveId) ?? drives.at(0) ?? null
  );
}

export function isOpen(application: Pick<ApplicationState, "stage">): boolean {
  return OPEN_STAGES.includes(application.stage);
}

/** Every application, in every company drive, that is still being worked on. */
export async function openApplications(
  ports: Reader,
): Promise<Doc<ApplicationState>[]> {
  const applications = await all(ports, TYPES.application);
  return applications.filter((each) => isOpen(each.state));
}
