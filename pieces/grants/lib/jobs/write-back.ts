/**
 * Give back to the vault: sends the write-back a person approved, when
 * `APPROVE_WRITE_BACK` asks for it (ADR 0043). It asks no model.
 *
 * Before anything leaves, it builds the parts again from the application as
 * it is now, with the same function the screen showed them with, and sends
 * only when every approved part is still exactly what may go: no budget, no
 * private file's name, no text kept from models, and every statement a model
 * wrote marked as AI's. The vault's own intake takes it as a source, so the
 * vault's pipeline makes notes of it under its own rules.
 *
 * Without a vault in the drive's settings, nothing is sent and nothing is
 * recorded: that company gives nothing back.
 */
import { GrantApplication } from "../../../../document-models/grant-application/index.js";
import {
  prepareWriteBack,
  recheckWriteBack,
  writeBackContent,
  type RecheckProblem,
  type WriteBackInput,
} from "../../../../editors/grant-management/lib/application/write-back.js";
import {
  TYPES,
  all,
  read,
  settingsFor,
  type ApplicationState,
  type SettingsState,
} from "../documents.js";
import { companyName } from "../facts.js";
import type { IntakeAnswer, Ports } from "../ports.js";
import { write } from "../write.js";

type WriteBackPorts = Pick<
  Ports,
  "documents" | "writer" | "vaultIntake" | "clock"
>;

export type WriteBackResult = {
  skipped?: "NO_APPLICATION" | "NOT_ASKED" | "NO_VAULT";
  /** The id of the source the vault made. */
  sent?: string;
  /** False when the vault wrote the source but couldn't read it back yet. */
  confirmed?: boolean;
  /** Why it wasn't sent, as recorded on the application. */
  failed?: string;
};

/** What the application records when a check before sending stops it. */
export const RECHECK_PROBLEMS: Record<RecheckProblem, string> = {
  NO_RESULT: "The application has no result now, so nothing was sent.",
  BLOCKED:
    "The application is kept from models now, so nothing of it goes to the vault.",
  KEPT_TEXT:
    "It quotes text kept from models, so nothing was sent. Approve again without that part.",
  CHANGED:
    "A part changed after it was approved, such as a file made confidential, so nothing was sent. Approve again to send what may go now.",
  NOTHING_INCLUDED: "No part was included, so nothing was sent.",
};

/**
 * The source's description: what it covers and why it is in the vault. The
 * title already names the call, the company and how it fared.
 */
export const WRITE_BACK_DESCRIPTION =
  "What a person approved to give back after the funder's decision on one grant application: the confirmed answers, the decision and the lessons, with AI-written text marked. It is here so a later application that asks for similar things can cite it, with how this one fared.";

/** What the application records when the vault's intake didn't take it. */
export function intakeProblem(
  answer: Extract<IntakeAnswer, { ok: false }>,
): string {
  switch (answer.why) {
    case "NOT_SET_UP":
      return "The jobs have no access to the vault's intake. An admin sets the vault intake address and key in the grants connection.";
    case "REFUSED":
      return `${answer.message ? `The vault refused it: ${answer.message}.` : "The vault refused it."} Nothing was written.`;
    case "NO_ACCESS":
      return "The vault refused the jobs' access. An admin checks the vault intake key and its write access to the vault drive.";
    case "UNREACHABLE":
      return "The vault couldn't be reached. Approve again to try again.";
    case "FAILED":
      return "The vault couldn't take it. Approve again to try again.";
  }
}

export async function writeBack(
  ports: WriteBackPorts,
  applicationId: string,
): Promise<WriteBackResult> {
  const application = await read(ports, TYPES.application, applicationId);
  if (application === null) return { skipped: "NO_APPLICATION" };
  const { state } = application;
  const approved = state.writeBack ?? null;
  if (
    approved === null ||
    approved.sentAt != null ||
    state.writeBackAskedAt == null
  ) {
    return { skipped: "NOT_ASKED" };
  }
  const drive = await settingsFor(ports, application.id);
  const vaultDriveId = drive?.settings.state.vaultDriveId ?? null;
  if (drive === null || vaultDriveId === null) return { skipped: "NO_VAULT" };
  const settings = drive.settings.state;

  const on = { id: application.id, type: TYPES.application };
  const askedAt = approved.approvedAt;
  const fail = async (problem: string): Promise<WriteBackResult> => {
    await write(ports, {
      do: "RUN",
      on,
      actions: [
        GrantApplication.actions.recordWriteBackFailed({
          problem,
          at: ports.clock.now(),
          askedAt,
        }),
      ],
    });
    return { failed: problem };
  };

  const input = await writeBackInput(
    ports,
    application.id,
    state,
    drive.driveId,
    settings,
  );
  const fresh = prepareWriteBack(input);
  const problem = recheckWriteBack(approved, fresh, settings.keptFromModels);
  if (problem !== null) return fail(RECHECK_PROBLEMS[problem]);

  const answer = await ports.vaultIntake.add({
    driveId: vaultDriveId,
    title: approved.title,
    content: writeBackContent(approved),
    description: WRITE_BACK_DESCRIPTION,
    author: input.companyName,
    publishedAt: approved.approvedAt,
  });
  if (!answer.ok) {
    console.error("The knowledge vault didn't take a write-back:", answer);
    return fail(intakeProblem(answer));
  }
  await write(ports, {
    do: "RUN",
    on,
    actions: [
      GrantApplication.actions.recordWriteBackSent({
        sourceId: answer.sourceId,
        at: ports.clock.now(),
        askedAt,
      }),
    ],
  });
  return { sent: answer.sourceId, confirmed: answer.confirmed };
}

/**
 * What the builder needs, read from the application's drive: the same the
 * Application screen gives it, so both build the same parts.
 */
export async function writeBackInput(
  ports: Pick<Ports, "documents">,
  applicationId: string,
  state: ApplicationState,
  driveId: string,
  settings: Pick<SettingsState, "keptFromModels">,
): Promise<WriteBackInput> {
  const call =
    state.callId == null ? null : await read(ports, TYPES.call, state.callId);
  const company =
    state.companyId == null
      ? null
      : await read(ports, TYPES.company, state.companyId);
  const evidence = await all(ports, TYPES.evidence, driveId);
  return {
    applicationId,
    application: state,
    call:
      call === null
        ? null
        : {
            title: call.state.title,
            funder: call.state.funder,
            requirements: call.state.requirements,
            criteria: call.state.criteria,
          },
    companyName: company === null ? null : companyName(company),
    evidence: evidence.map((each) => ({
      id: each.id,
      title: each.state.title,
      kind: each.state.kind,
      confidential: each.state.confidential,
      personal: each.state.personal,
    })),
    keptFromModels: settings.keptFromModels,
  };
}
