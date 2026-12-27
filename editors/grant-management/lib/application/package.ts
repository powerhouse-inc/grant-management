/**
 * The package: what must hold before one can be built, which files go into
 * it, and its list of contents. The browser builds it from the rows and the
 * evidence. A personal file is listed and never included, because a copy
 * inside a package would outlive the file's deletion. The browser adds the
 * personal files again when someone downloads the package.
 */
import { unzipFiles, zipFiles } from "../../kit/files/zip-files.js";
import type { ZipEntry } from "../../kit/files/types.js";
import { rowText } from "../../kit/rules/index.js";
import type { AskedItem } from "./call.js";
import type { EvidenceEntry } from "./checks.js";
import { openRequestRowIds } from "./stages.js";
import { fill, safeFileName, slug } from "./text.js";
import type {
  AiPurpose,
  ApplicationState,
  CallView,
  LimitUnit,
  PackagePurpose,
  Row,
} from "./types.js";

/** True when nothing more is to be done on a row: it is confirmed, or not needed. */
export function isSettled(row: Pick<Row, "state">): boolean {
  return row.state === "CONFIRMED" || row.state === "NOT_NEEDED";
}

type SettleState = Pick<ApplicationState, "rows" | "requests">;

/**
 * The rows a package still waits for. To submit: every mandatory row. To
 * answer the funder: every row an open request names, mandatory or not. A
 * review package waits for none.
 */
export function unsettledFor(
  state: SettleState,
  purpose: PackagePurpose,
): Row[] {
  if (purpose === "SUBMIT") {
    return state.rows.filter((row) => row.mandatory && !isSettled(row));
  }
  if (purpose === "ANSWER") {
    const named = openRequestRowIds(state);
    return state.rows.filter((row) => named.has(row.id) && !isSettled(row));
  }
  return [];
}

export type Precondition = {
  key: "STAGE" | "CALL" | "BLOCKERS" | "ROWS";
  met: boolean;
  /** How many rows or findings are in the way. */
  count: number;
};

/**
 * What must hold before a package of this purpose can be built, as the
 * reducer checks it, each with whether it holds now. The checks run as part
 * of building the package to submit, so they only need the call to be there.
 */
export function packagePreconditions(
  state: SettleState & Pick<ApplicationState, "stage">,
  purpose: PackagePurpose,
  live: { callLoaded: boolean; blockers: number },
): Precondition[] {
  if (purpose === "REVIEW") return [];
  const waiting = unsettledFor(state, purpose).length;
  const rows: Precondition = {
    key: "ROWS",
    met: waiting === 0,
    count: waiting,
  };
  if (purpose === "ANSWER") {
    return [{ key: "STAGE", met: state.stage === "ANSWERING", count: 0 }, rows];
  }
  return [
    {
      key: "STAGE",
      met: state.stage === "PREPARING" || state.stage === "MISSED",
      count: 0,
    },
    { key: "CALL", met: live.callLoaded, count: 0 },
    rows,
    {
      key: "BLOCKERS",
      met: live.callLoaded && live.blockers === 0,
      count: live.blockers,
    },
  ];
}

export const canBuild = (preconditions: readonly Precondition[]) =>
  preconditions.every((each) => each.met);

/** The words the package's own files use. They come from the strings file. */
export type PackageLabels = {
  purpose: Record<PackagePurpose, string>;
  /** `{purpose}`, `{title}` */
  heading: string;
  /** `{builtAt}`, `{version}` */
  built: string;
  /** `{number}` */
  item: string;
  extraItem: string;
  confirmed: string;
  notConfirmed: string;
  /** `{file}`, `{characters}`, `{words}` */
  answer: string;
  /** `{limit}`, `{unit}` */
  limit: string;
  /** The words for a limit's unit, such as "characters". */
  units: Record<LimitUnit, string>;
  /** `{count}` */
  personal: string;
  /** `{count}` */
  missing: string;
  /** `{total}`, `{requested}` */
  budget: string;
  notSet: string;
  budgetColumns: readonly [string, string, string, string];
  eligible: string;
  notEligible: string;
  disclosureHeading: string;
  disclosureNone: string;
  /** `{item}`, `{written}`, `{total}`, `{edited}` */
  disclosureRow: string;
  disclosureUses: string;
  /** `{at}`, `{purpose}`, `{model}` */
  disclosureUse: string;
  /** What a model was used for, in words. */
  aiPurposes: Record<AiPurpose, string>;
};

/**
 * A moment as the funder reads it in the disclosure: "2026-10-02 08:00 UTC".
 * UTC, so the same package is built the same way wherever it is built.
 */
export function disclosureMoment(at: string): string {
  const ms = Date.parse(at);
  if (Number.isNaN(ms)) return at;
  return `${new Date(ms).toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

export type ManifestItem = {
  rowId: string;
  folder: string;
  number: string | null;
  text: string | null;
  kind: string | null;
  state: Row["state"];
  answer: { path: string; characters: number; words: number } | null;
  limit: number | null;
  limitUnit: string | null;
  files: { documentId: string; path: string }[];
  /** Listed only. A personal file's name is left out, so nothing about the person stays in the package. */
  personalFiles: { documentId: string; folder: string }[];
  /** Evidence the row points at that has no file to include. */
  missing: string[];
};

export type PackageManifest = {
  applicationId: string;
  callId: string | null;
  callTitle: string | null;
  purpose: PackagePurpose;
  builtAt: string;
  callVersion: number;
  aiRule: ApplicationState["aiRule"];
  items: ManifestItem[];
  budget: { path: string; total: number; requested: number | null } | null;
};

export type PlanEntry =
  { path: string; text: string } | { path: string; evidenceId: string };

export type PackagePlan = {
  fileName: string;
  entries: PlanEntry[];
  /** The personal files the package lists, once each, in the order of the rows. */
  personalFileIds: string[];
  manifest: PackageManifest;
};

export const MANIFEST_PATH = "manifest.json";
export const CONTENTS_PATH = "contents.txt";
const BUDGET_PATH = "budget.csv";
const DISCLOSURE_PATH = "ai-disclosure.txt";

/** The rows a package holds. A row that is not needed is never sent. */
export function packageRows(
  state: SettleState,
  items: readonly AskedItem[],
  purpose: PackagePurpose,
): AskedItem[] {
  const hasContent = (row: Row) =>
    row.statements.length > 0 || row.evidenceIds.length > 0;
  if (purpose === "ANSWER") {
    const named = openRequestRowIds(state);
    return items.filter(
      (each) => named.has(each.row.id) && each.row.state === "CONFIRMED",
    );
  }
  if (purpose === "SUBMIT") {
    return items.filter((each) => each.row.state === "CONFIRMED");
  }
  // A review reads the application as it stands, confirmed or not.
  return items.filter(
    (each) => each.row.state !== "NOT_NEEDED" && hasContent(each.row),
  );
}

function folderName(position: number, item: AskedItem): string {
  const order = String(position).padStart(2, "0");
  const name = item.number
    ? `item-${slug(item.number, 20)}`
    : slug(item.text ?? "", 40) || "item";
  return `${order}-${name}`;
}

/** A path nothing else in the folder uses: a second `offer.pdf` becomes `offer-2.pdf`. */
function freePath(folder: string, name: string, taken: Set<string>): string {
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const extension = dot > 0 ? name.slice(dot) : "";
  let path = `${folder}/${name}`;
  for (let copy = 2; taken.has(path.toLowerCase()); copy += 1) {
    path = `${folder}/${stem}-${copy}${extension}`;
  }
  taken.add(path.toLowerCase());
  return path;
}

const csvCell = (value: string) =>
  /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;

function budgetCsv(
  state: Pick<ApplicationState, "budget">,
  labels: PackageLabels,
): string {
  const lines = state.budget.map((line) =>
    [
      line.category,
      line.description,
      line.amount.toFixed(2),
      line.eligible ? labels.eligible : labels.notEligible,
    ]
      .map(csvCell)
      .join(","),
  );
  return [labels.budgetColumns.map(csvCell).join(","), ...lines, ""].join("\n");
}

function disclosure(
  state: Pick<ApplicationState, "aiUses">,
  included: readonly { item: AskedItem; label: string }[],
  labels: PackageLabels,
): string {
  const rows = included
    .map(({ item, label }) => {
      const written = item.row.statements.filter(
        (each) => each.madeBy === "MODEL",
      );
      return written.length === 0
        ? null
        : fill(labels.disclosureRow, {
            item: label,
            written: written.length,
            total: item.row.statements.length,
            edited: written.filter((each) => each.edited).length,
          });
    })
    .filter((line): line is string => line !== null);
  const uses = state.aiUses.map((use) =>
    fill(labels.disclosureUse, {
      at: disclosureMoment(use.at),
      purpose: labels.aiPurposes[use.purpose],
      model: use.model,
    }),
  );
  const body = rows.length === 0 ? [labels.disclosureNone] : rows;
  const log = uses.length === 0 ? [] : ["", labels.disclosureUses, ...uses];
  return [labels.disclosureHeading, "", ...body, ...log, ""].join("\n");
}

export type PackageInput = {
  purpose: PackagePurpose;
  applicationId: string;
  state: Pick<
    ApplicationState,
    | "callId"
    | "callVersion"
    | "aiRule"
    | "rows"
    | "requests"
    | "budget"
    | "requested"
    | "aiUses"
  >;
  call: CallView | null;
  items: readonly AskedItem[];
  evidence: readonly EvidenceEntry[];
  builtAt: string;
  labels: PackageLabels;
};

/**
 * Which files the package holds and what its list of contents says. The
 * same input always gives the same plan, and so the same zip.
 */
export function planPackage(input: PackageInput): PackagePlan {
  const { state, labels, purpose } = input;
  const entries: PlanEntry[] = [];
  const personalFileIds: string[] = [];
  const manifestItems: ManifestItem[] = [];
  const contents: string[] = [];
  const included: { item: AskedItem; label: string }[] = [];
  const taken = new Set<string>();

  packageRows(state, input.items, purpose).forEach((item, index) => {
    const folder = folderName(index + 1, item);
    const label = item.number
      ? fill(labels.item, { number: item.number })
      : labels.extraItem;
    included.push({ item, label });
    const answerText = rowText(item.row);
    const lines = [
      `${String(index + 1).padStart(2, "0")}  ${label} · ${
        item.row.state === "CONFIRMED" ? labels.confirmed : labels.notConfirmed
      }`,
    ];
    if (item.text) lines.push(`    ${item.text}`);

    let answer: ManifestItem["answer"] = null;
    if (answerText !== "") {
      const path = freePath(folder, "answer.txt", taken);
      const words = answerText.split(/\s+/).filter(Boolean).length;
      answer = { path, characters: answerText.length, words };
      entries.push({ path, text: answerText });
      const limit =
        item.limit !== null && item.limitUnit !== null
          ? ` ${fill(labels.limit, {
              limit: item.limit,
              unit: labels.units[item.limitUnit],
            })}`
          : "";
      lines.push(
        `    ${fill(labels.answer, {
          file: path,
          characters: answerText.length,
          words,
        })}${limit}`,
      );
    }

    const files: ManifestItem["files"] = [];
    const personal: ManifestItem["personalFiles"] = [];
    const missing: string[] = [];
    for (const evidenceId of item.row.evidenceIds) {
      const found = input.evidence.find((each) => each.id === evidenceId);
      const file = found?.state.file;
      if (found === undefined || file == null) {
        missing.push(evidenceId);
        continue;
      }
      // A file marked as a CV or an employment form is personal even if its label was lost.
      const isPersonal =
        found.state.personal ||
        found.state.kind === "CV" ||
        found.state.kind === "EMPLOYMENT_FORM";
      if (isPersonal) {
        personal.push({ documentId: evidenceId, folder });
        if (!personalFileIds.includes(evidenceId)) {
          personalFileIds.push(evidenceId);
        }
        continue;
      }
      const path = freePath(
        folder,
        safeFileName(file.name, `file-${files.length + 1}`),
        taken,
      );
      files.push({ documentId: evidenceId, path });
      entries.push({ path, evidenceId });
      lines.push(`    ${path}`);
    }
    if (personal.length > 0) {
      lines.push(`    ${fill(labels.personal, { count: personal.length })}`);
    }
    if (missing.length > 0) {
      lines.push(`    ${fill(labels.missing, { count: missing.length })}`);
    }

    contents.push(lines.join("\n"));
    manifestItems.push({
      rowId: item.row.id,
      folder,
      number: item.number,
      text: item.text,
      kind: item.kind,
      state: item.row.state,
      answer,
      limit: item.limit,
      limitUnit: item.limitUnit,
      files,
      personalFiles: personal,
      missing,
    });
  });

  let budget: PackageManifest["budget"] = null;
  if (purpose !== "ANSWER" && state.budget.length > 0) {
    const total =
      state.budget.reduce(
        (sum, line) => sum + Math.round(line.amount * 100),
        0,
      ) / 100;
    budget = {
      path: BUDGET_PATH,
      total,
      requested: state.requested ?? null,
    };
    entries.push({ path: BUDGET_PATH, text: budgetCsv(state, labels) });
    contents.push(
      `${BUDGET_PATH} · ${fill(labels.budget, {
        total: total.toFixed(2),
        requested:
          state.requested == null ? labels.notSet : state.requested.toFixed(2),
      })}`,
    );
  }

  const mustDisclose =
    state.aiRule === "DISCLOSE" || input.call?.aiRule?.rule === "DISCLOSE";
  if (mustDisclose) {
    entries.push({
      path: DISCLOSURE_PATH,
      text: disclosure(state, included, labels),
    });
    contents.push(`${DISCLOSURE_PATH} · ${labels.disclosureHeading}`);
  }

  const manifest: PackageManifest = {
    applicationId: input.applicationId,
    callId: state.callId ?? null,
    callTitle: input.call?.title ?? null,
    purpose,
    builtAt: input.builtAt,
    callVersion: state.callVersion,
    aiRule: state.aiRule,
    items: manifestItems,
    budget,
  };
  const head = [
    fill(labels.heading, {
      purpose: labels.purpose[purpose],
      title: input.call?.title ?? input.applicationId,
    }),
    fill(labels.built, {
      builtAt: input.builtAt,
      version: state.callVersion,
    }),
  ].join("\n");

  return {
    fileName: packageFileName(purpose, input.builtAt),
    entries: [
      { path: CONTENTS_PATH, text: [head, ...contents, ""].join("\n\n") },
      { path: MANIFEST_PATH, text: `${JSON.stringify(manifest, null, 2)}\n` },
      ...entries,
    ],
    personalFileIds,
    manifest,
  };
}

/** The package's file name, such as `submit-2026-12-17-1030.zip`. The time is UTC. */
export function packageFileName(
  purpose: PackagePurpose,
  builtAt: string,
): string {
  const stamp = builtAt.slice(0, 16).replace("T", "-").replace(":", "");
  return `${purpose.toLowerCase()}-${stamp}.zip`;
}

/** The evidence whose bytes the plan needs, once each. */
export function neededEvidence(plan: PackagePlan): string[] {
  const ids = plan.entries.flatMap((entry) =>
    "evidenceId" in entry ? [entry.evidenceId] : [],
  );
  return [...new Set(ids)];
}

/**
 * The plan as a zip. Every planned file must have its bytes: a package with
 * a file missing is not built, and `missing` names the evidence instead.
 */
export function buildPackage(
  plan: PackagePlan,
  bytesOf: (evidenceId: string) => Uint8Array | undefined,
): { ok: true; bytes: Uint8Array } | { ok: false; missing: string[] } {
  const encoder = new TextEncoder();
  const files: ZipEntry[] = [];
  const missing: string[] = [];
  for (const entry of plan.entries) {
    if ("text" in entry) {
      files.push({ path: entry.path, bytes: encoder.encode(entry.text) });
      continue;
    }
    const bytes = bytesOf(entry.evidenceId);
    if (bytes === undefined) missing.push(entry.evidenceId);
    else files.push({ path: entry.path, bytes });
  }
  if (missing.length > 0) return { ok: false, missing: [...new Set(missing)] };
  return { ok: true, bytes: zipFiles(files) };
}

/** A personal file to put back into a downloaded package. */
export type PersonalFile = {
  documentId: string;
  name: string;
  bytes: Uint8Array;
};

/**
 * Reads the folders the package's own list gives its personal files. The
 * list is read as plain JSON: a package from an older build may lack a part.
 */
function personalFolders(files: readonly ZipEntry[]): Map<string, string[]> {
  const folders = new Map<string, string[]>();
  const listed = files.find((file) => file.path === MANIFEST_PATH);
  if (listed === undefined) return folders;
  let manifest: unknown;
  try {
    manifest = JSON.parse(new TextDecoder().decode(listed.bytes));
  } catch {
    // A list that can't be read places nothing: the files go to the fallback folder.
    return folders;
  }
  const items = (manifest as { items?: unknown } | null)?.items;
  for (const item of Array.isArray(items) ? (items as unknown[]) : []) {
    const personal = (item as { personalFiles?: unknown } | null)
      ?.personalFiles;
    for (const each of Array.isArray(personal) ? (personal as unknown[]) : []) {
      const { documentId, folder } = (each ?? {}) as Record<string, unknown>;
      if (typeof documentId !== "string" || typeof folder !== "string") {
        continue;
      }
      // Only a plain folder name is taken, so a file can never land outside the package.
      if (!/^[a-z0-9][a-z0-9.-]*$/i.test(folder) || folder.includes("..")) {
        continue;
      }
      folders.set(documentId, [...(folders.get(documentId) ?? []), folder]);
    }
  }
  return folders;
}

const PERSONAL_FOLDER = "personal-files";

/**
 * A stored package with its personal files added, for the person who
 * downloads it. Each file goes into the folder of every row that lists it.
 * The stored package is never changed.
 */
export function withPersonalFiles(
  zip: Uint8Array,
  personal: readonly PersonalFile[],
): { bytes: Uint8Array; problem: null } | { bytes: null; problem: string } {
  const unpacked = unzipFiles(zip);
  if (unpacked.problem !== null)
    return { bytes: null, problem: unpacked.problem };
  const files = [...unpacked.files];
  const taken = new Set(files.map((file) => file.path.toLowerCase()));
  const folders = personalFolders(files);
  for (const file of personal) {
    const name = safeFileName(file.name, `personal-${file.documentId}`);
    for (const folder of folders.get(file.documentId) ?? [PERSONAL_FOLDER]) {
      files.push({ path: freePath(folder, name, taken), bytes: file.bytes });
    }
  }
  return { bytes: zipFiles(files), problem: null };
}
