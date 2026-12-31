/**
 * Making a package, as one sequence: for a package to submit, run the
 * checks first; plan the zip and fetch its files; upload it in full; then
 * tell the application, with the checks ahead of the package in the same
 * write.
 *
 * The order is the rule. A package to submit needs current checks with no
 * blocker (ADR 0016), and the reducer reads the checks that the same write
 * stores just before, so the package never rests on older ones. Checks that
 * find a blocker or an item not settled are stored alone, so the person
 * sees what to fix, and no package is built.
 *
 * The reactor applies the other actions of a write when one is refused. So
 * when the package is refused, the checks of the same write stay stored.
 * `recordChecks` refuses nobody, and an input it can't take throws before
 * anything is sent, so a package never lands without the checks it came
 * with.
 *
 * Everything outside (the files, the server, the reactor, the clock and
 * ids) comes in as ports, so the order can be tested over the real reducer.
 */
import { GrantApplication } from "document-models/grant-application";
import { formatUploadTrouble } from "../errors.js";
import type { UploadTrouble } from "../evidence.js";
import { strings } from "../../ui/strings.js";
import { plainError } from "../../kit/plain-words/plain-error.js";
import { blockers } from "./findings.js";
import type { CheckFindingInput } from "./findings.js";
import {
  buildPackage,
  neededEvidence,
  planPackage,
  unsettledFor,
} from "./package.js";
import type { PackageInput } from "./package.js";
import { fill } from "./text.js";
import type { ApplicationAction, EvidenceState, Package } from "./types.js";

/** Every package is a zip. */
export const PACKAGE_MIME = "application/zip";

type FileRef = Package["file"]["ref"];
type StoredFile = NonNullable<EvidenceState["file"]>;

/** Whether every action of a write applied, and the refusal in plain words when one didn't. */
export type WriteResult = { ok: boolean; message: string | null };

export type PackagePorts = {
  /** Every coded finding as of `at`: the application's own, and each filled-in form's. */
  gatherFindings(at: string): Promise<CheckFindingInput[]>;
  /** The bytes of an evidence document's file, or null when they can't be fetched. */
  bytesOf(evidenceId: string, file: StoredFile): Promise<Uint8Array | null>;
  /**
   * Uploads the zip in full. `ref` is the reference it was prepared under,
   * and `trouble` says why the upload failed, or null when it didn't.
   */
  upload(
    bytes: Uint8Array,
    fileName: string,
  ): Promise<{ ref: FileRef; trouble: UploadTrouble | null }>;
  /** Sends actions to the application in one write, in their order. */
  write(actions: ApplicationAction[]): Promise<WriteResult>;
  newId(): string;
  now(): string;
};

/** What the package is built from. It is built at `now()`. */
export type MakePackageInput = Omit<PackageInput, "builtAt">;

export type MadePackage =
  | { outcome: "BUILT"; packageId: string; fileName: string; personal: number }
  /** A package to submit is checked against the call, and the call isn't there. */
  | { outcome: "NO_CALL" }
  /** Not ready to submit. The findings were stored. */
  | { outcome: "NOT_READY"; blocking: number; waiting: number }
  /** Not ready to submit, and storing the findings was refused. */
  | { outcome: "CHECKS_REFUSED"; message: string | null }
  /** A file the package holds could not be fetched. Nothing was written. */
  | { outcome: "FILE_NOT_FETCHED"; evidenceId: string }
  /** The zip lacks a planned file. Nothing was written. */
  | { outcome: "FILES_MISSING"; missing: string[] }
  /** The upload failed. Nothing was written. */
  | { outcome: "UPLOAD_FAILED"; trouble: UploadTrouble }
  /** The write with the package was refused. Its checks, if any, still applied. */
  | { outcome: "REFUSED"; message: string | null }
  /** A step threw. Nothing was written after it. */
  | { outcome: "FAILED"; why: string };

/**
 * Builds a package of `input.purpose` and records it on the application.
 *
 * A package to submit runs the checks at the time it is built. With a
 * blocker or an item not settled, only the checks are written. Otherwise
 * the zip is uploaded, and then `recordChecks` and `addPackage` go in one
 * write, in that order, with the same time. A review package or one that
 * answers the funder needs no checks, and `addPackage` goes alone.
 */
export async function makePackage(
  ports: PackagePorts,
  input: MakePackageInput,
): Promise<MadePackage> {
  try {
    const builtAt = ports.now();
    let checks: { findings: CheckFindingInput[]; at: string } | null = null;
    if (input.purpose === "SUBMIT") {
      if (input.call === null) return { outcome: "NO_CALL" };
      checks = { findings: await ports.gatherFindings(builtAt), at: builtAt };
      const blocking = blockers(checks.findings).length;
      const waiting = unsettledFor(input.state, "SUBMIT").length;
      if (blocking > 0 || waiting > 0) {
        // The findings are stored all the same, so the person sees what to fix.
        const stored = await ports.write([
          GrantApplication.actions.recordChecks(checks),
        ]);
        return stored.ok
          ? { outcome: "NOT_READY", blocking, waiting }
          : { outcome: "CHECKS_REFUSED", message: stored.message };
      }
    }

    const plan = planPackage({ ...input, builtAt });
    const fetched = new Map<string, Uint8Array>();
    for (const evidenceId of neededEvidence(plan)) {
      const file = input.evidence.find((each) => each.id === evidenceId)?.state
        .file;
      const bytes = file == null ? null : await ports.bytesOf(evidenceId, file);
      if (bytes === null) return { outcome: "FILE_NOT_FETCHED", evidenceId };
      fetched.set(evidenceId, bytes);
    }
    const built = buildPackage(plan, (id) => fetched.get(id));
    if (!built.ok) return { outcome: "FILES_MISSING", missing: built.missing };

    // The package is uploaded in full before the application is told about it.
    const sent = await ports.upload(built.bytes, plan.fileName);
    let ref = sent.ref;
    if (sent.trouble !== null) {
      if (sent.trouble.kind !== "ALREADY_STORED") {
        return { outcome: "UPLOAD_FAILED", trouble: sent.trouble };
      }
      // The same package built twice has the same bytes. The server keeps one copy, and its reference is good.
      ref = (sent.trouble.ref as FileRef | null) ?? ref;
    }

    const packageId = ports.newId();
    const addPackage = GrantApplication.actions.addPackage({
      id: packageId,
      purpose: input.purpose,
      file: { ref, name: plan.fileName, mimeType: PACKAGE_MIME },
      personalFileIds: plan.personalFileIds,
      builtAt,
      callVersion: input.state.callVersion,
    });
    // The checks and the package go in one write, so the package never rests on older checks.
    const result = await ports.write(
      checks === null
        ? [addPackage]
        : [GrantApplication.actions.recordChecks(checks), addPackage],
    );
    if (!result.ok) return { outcome: "REFUSED", message: result.message };
    return {
      outcome: "BUILT",
      packageId,
      fileName: plan.fileName,
      personal: plan.personalFileIds.length,
    };
  } catch (error) {
    return {
      outcome: "FAILED",
      why: plainError(error, "build the package"),
    };
  }
}

/**
 * What the screen says after making a package, and whether it went well.
 * `titleOf` names an evidence document the way the screen does.
 */
export function saidAboutPackage(
  made: MadePackage,
  titleOf: (evidenceId: string) => string,
): WriteResult {
  const t = strings.application;
  switch (made.outcome) {
    case "BUILT":
      return {
        ok: true,
        message: fill(t.packageBuilt, {
          file: made.fileName,
          personal: made.personal,
        }),
      };
    case "NO_CALL":
      return { ok: false, message: t.checksNoCall };
    case "NOT_READY":
      return {
        ok: false,
        message: fill(t.packageNotBuilt, {
          blocking: made.blocking,
          waiting: made.waiting,
        }),
      };
    case "CHECKS_REFUSED":
    case "REFUSED":
      return { ok: false, message: made.message };
    case "FILE_NOT_FETCHED":
      return {
        ok: false,
        message: fill(t.packageFileNotFetched, {
          file: titleOf(made.evidenceId),
        }),
      };
    case "FILES_MISSING":
      return {
        ok: false,
        message: fill(t.packageFileNotFetched, {
          file: made.missing.join(", "),
        }),
      };
    case "UPLOAD_FAILED":
      return { ok: false, message: formatUploadTrouble(made.trouble) };
    case "FAILED":
      return { ok: false, message: made.why };
  }
}
