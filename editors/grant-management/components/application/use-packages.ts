import { useState } from "react";
import {
  useAttachmentUpload,
  useAttachments,
} from "@powerhousedao/reactor-browser";
import { generateId } from "document-model";
import { GrantApplication } from "document-models/grant-application";
import { checkApplication, checkForm } from "../../kit/rules/index.js";
import type { CodeFinding } from "../../kit/rules/index.js";
import {
  checkInput,
  placeFormFindings,
  uploadedForms,
} from "../../lib/application/checks.js";
import { toCheckFindings } from "../../lib/application/findings.js";
import type { CheckFindingInput } from "../../lib/application/findings.js";
import {
  makePackage,
  PACKAGE_MIME,
  saidAboutPackage,
} from "../../lib/application/make-package.js";
import type { PackagePorts } from "../../lib/application/make-package.js";
import { withPersonalFiles } from "../../lib/application/package.js";
import type {
  PackageLabels,
  PersonalFile,
} from "../../lib/application/package.js";
import { fill } from "../../lib/application/text.js";
import { uploadTrouble } from "../../lib/evidence.js";
import type {
  EvidenceState,
  Package,
  PackagePurpose,
} from "../../lib/application/types.js";
import { strings } from "../../ui/strings.js";
import { plainError } from "../../kit/plain-words/plain-error.js";
import type { ScreenContext } from "./context.js";
import { evidenceTitle } from "./labels.js";

const t = strings.application;

const PACKAGE_LABELS: PackageLabels = {
  purpose: t.packagePurpose,
  heading: t.packageFile.heading,
  built: t.packageFile.built,
  item: t.itemNumber,
  extraItem: t.packageFile.extraItem,
  confirmed: strings.common.confirmed,
  notConfirmed: t.packageFile.notConfirmed,
  answer: t.packageFile.answer,
  limit: t.packageFile.limit,
  units: t.units,
  personal: t.packageFile.personal,
  missing: t.packageFile.missing,
  budget: t.packageFile.budget,
  notSet: t.notSet,
  budgetColumns: [
    t.budgetCategory,
    t.budgetDescription,
    t.budgetAmount,
    t.budgetEligible,
  ],
  eligible: t.budgetEligibleYes,
  notEligible: t.budgetEligibleNo,
  disclosureHeading: t.packageFile.disclosureHeading,
  disclosureNone: t.packageFile.disclosureNone,
  disclosureRow: t.packageFile.disclosureRow,
  disclosureUses: t.packageFile.disclosureUses,
  disclosureUse: t.packageFile.disclosureUse,
  aiPurposes: t.aiPurposes,
};

export type Working = "CHECKS" | "BUILD" | "DOWNLOAD" | null;

type Outcome = { ok: boolean; message: string | null };

type StoredFile = NonNullable<EvidenceState["file"]>;

/** Hands bytes to the browser as a file download. */
function saveBytes(bytes: Uint8Array, name: string) {
  const url = URL.createObjectURL(
    new Blob([bytes as BlobPart], { type: PACKAGE_MIME }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/**
 * The work this screen does with files: running the checks, building a
 * package and downloading one. All of it happens in the browser. The
 * package is uploaded in full before the application is told about it.
 */
export function usePackages(ctx: ScreenContext) {
  const attachments = useAttachments();
  const { preprocess, upload, reset } = useAttachmentUpload();
  const [working, setWorking] = useState<Working>(null);
  const [outcome, setOutcome] = useState<
    (Outcome & { about: Exclude<Working, null> }) | null
  >(null);

  async function bytesOf(
    documentId: string,
    file: StoredFile,
  ): Promise<Uint8Array | null> {
    if (!attachments) return null;
    try {
      const { blob } = await attachments.downloadBlob({
        documentId,
        ref: file.ref,
      });
      return new Uint8Array(await blob.arrayBuffer());
    } catch {
      return null;
    }
  }

  /** Every coded finding as of now: the application's own, and each filled-in form against what was confirmed. */
  async function gatherFindings(now: string): Promise<CheckFindingInput[]> {
    if (ctx.call === null) return [];
    const found: CodeFinding[] = checkApplication(
      checkInput(ctx.state, ctx.call, ctx.evidence, ctx.company, now),
    );
    const forms = uploadedForms(ctx.state, ctx.call, ctx.evidence, {
      total: t.formTotal,
      requested: t.formRequested,
    });
    for (const form of forms) {
      const bytes = await bytesOf(form.evidenceId, form.file);
      // The readers of every kind of file, so only once there is a form to read.
      const reader =
        bytes === null
          ? null
          : await import("../../kit/files/read-form.js").catch(() => null);
      const findings =
        bytes === null || reader === null
          ? // A form that can't be fetched is said to be unchecked, never passed in silence.
            checkForm(form.confirmed, {
              readable: false,
              problem: fill(t.formNotFetched, { file: form.file.name }),
            })
          : await reader.checkUploadedForm(form.confirmed, bytes, {
              name: form.file.name,
              mimeType: form.file.mimeType,
            });
      found.push(...placeFormFindings(findings, form));
    }
    return toCheckFindings(found);
  }

  async function runChecks(): Promise<void> {
    setOutcome(null);
    const say = (said: Outcome) => setOutcome({ ...said, about: "CHECKS" });
    if (ctx.call === null) {
      say({ ok: false, message: t.checksNoCall });
      return;
    }
    setWorking("CHECKS");
    try {
      const at = new Date().toISOString();
      const findings = await gatherFindings(at);
      const result = await ctx.run(
        GrantApplication.actions.recordChecks({ findings, at }),
      );
      say(
        result.ok
          ? {
              ok: true,
              message: fill(t.checksRan, {
                count: findings.length,
                blocking: findings.filter((each) => each.blocks).length,
              }),
            }
          : result,
      );
    } finally {
      setWorking(null);
    }
  }

  async function build(purpose: PackagePurpose): Promise<void> {
    setWorking("BUILD");
    setOutcome(null);
    const say = (said: Outcome) => setOutcome({ ...said, about: "BUILD" });
    try {
      if (!attachments) {
        say({ ok: false, message: t.packageNoStorage });
        return;
      }
      const ports: PackagePorts = {
        gatherFindings,
        bytesOf,
        upload: async (bytes, fileName) => {
          const prepared = await preprocess(
            new File([bytes as BlobPart], fileName, { type: PACKAGE_MIME }),
            { documentId: ctx.applicationId },
          );
          try {
            await upload(prepared);
            return { ref: prepared.ref, trouble: null };
          } catch (uploadError) {
            return { ref: prepared.ref, trouble: uploadTrouble(uploadError) };
          }
        },
        write: ctx.run,
        newId: generateId,
        now: () => new Date().toISOString(),
      };
      const made = await makePackage(ports, {
        purpose,
        applicationId: ctx.applicationId,
        state: ctx.state,
        call: ctx.call,
        items: ctx.items,
        evidence: ctx.evidence,
        labels: PACKAGE_LABELS,
      });
      say(
        saidAboutPackage(made, (evidenceId) =>
          evidenceTitle(ctx.evidence.find((each) => each.id === evidenceId)),
        ),
      );
    } finally {
      reset();
      setWorking(null);
    }
  }

  /** Downloads a package and adds the personal files it lists, which are never stored inside it. */
  async function download(stored: Package): Promise<void> {
    setWorking("DOWNLOAD");
    setOutcome(null);
    const say = (said: Outcome) => setOutcome({ ...said, about: "DOWNLOAD" });
    try {
      const zip = await bytesOf(ctx.applicationId, stored.file);
      if (zip === null) {
        say({ ok: false, message: t.packageNotFetched });
        return;
      }
      const personal: PersonalFile[] = [];
      let gone = 0;
      for (const documentId of stored.personalFileIds) {
        const file = ctx.evidence.find((each) => each.id === documentId)?.state
          .file;
        const bytes = file == null ? null : await bytesOf(documentId, file);
        if (file == null || bytes === null) gone += 1;
        else personal.push({ documentId, name: file.name, bytes });
      }
      const whole = withPersonalFiles(zip, personal);
      if (whole.bytes === null) {
        say({ ok: false, message: whole.problem });
        return;
      }
      saveBytes(whole.bytes, stored.file.name);
      say({
        ok: gone === 0,
        message:
          gone === 0
            ? fill(t.packageDownloaded, { personal: personal.length })
            : fill(t.packagePersonalGone, { count: gone }),
      });
    } catch (error) {
      say({
        ok: false,
        message: plainError(error, "download this package"),
      });
    } finally {
      setWorking(null);
    }
  }

  return {
    working,
    outcome,
    canStore: Boolean(attachments),
    runChecks,
    build,
    download,
  };
}

export type Packages = ReturnType<typeof usePackages>;
