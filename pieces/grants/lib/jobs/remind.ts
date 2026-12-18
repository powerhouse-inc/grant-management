/**
 * Remind: every morning, without a model. It marks the applications whose
 * deadline passed as missed, looks for what was taken back on applications,
 * evidence and settings, and then sends one mail to everyone with an email
 * address in the settings, but only if something needs a person.
 *
 * The mail is built from `needsPerson`, the function the Now screen shows,
 * with the same inputs the `grantsNow` query gives it.
 */
import { GrantApplication } from "../../../../document-models/grant-application/index.js";
import {
  needsPerson,
  type NowInput,
  type NowItem,
} from "../../../../editors/grant-management/kit/now/needs-person.js";
import { deadline } from "../../../../editors/grant-management/kit/rules/deadline.js";
import {
  TYPES,
  all,
  companyDrives,
  inGrantsDrives,
  type CallState,
  type CompanyDrive,
} from "../documents.js";
import { reminderMail } from "../mail-text.js";
import type { Doc, Ports } from "../ports.js";
import { WriteRejected, write } from "../write.js";

type RemindPorts = Pick<
  Ports,
  "documents" | "writer" | "clock" | "mail" | "undos"
>;

export type RemindResult = {
  /** The applications marked as missed. */
  missed: string[];
  /** One entry for each company drive. */
  drives: {
    driveId: string;
    /** How many things need a person. */
    items: number;
    /** How many people the mail went to. Zero when no mail was sent. */
    sentTo: number;
    /** True when the list of what was taken back couldn't be read. The mail went out without it. */
    undosUnread?: true;
  }[];
  /** How many mails were handed over. */
  mails: number;
};

/** The stages in which a deadline can still be missed. */
const BEFORE_SENDING: readonly string[] = ["CONSIDERING", "PREPARING"];

/** Marks every application, in every grants drive, whose deadline has passed before it was sent. */
async function markMissed(ports: RemindPorts, now: string): Promise<string[]> {
  const missed: string[] = [];
  for (const application of await inGrantsDrives(ports, TYPES.application)) {
    const { stage, cutOff } = application.state;
    if (!BEFORE_SENDING.includes(stage)) continue;
    const due = deadline(cutOff, { now });
    if (due.kind !== "DATED" || !due.passed) continue;
    try {
      await write(ports, {
        do: "RUN",
        on: application,
        actions: [GrantApplication.actions.markMissed({ at: now })],
      });
      missed.push(application.id);
    } catch (error) {
      // A person sent or closed it a moment ago.
      if (!(error instanceof WriteRejected)) throw error;
    }
  }
  return missed;
}

/**
 * What `needsPerson` is given for one company drive: the same as the
 * `grantsNow` query gathers. Everything comes from that drive alone, its
 * sources and calls too.
 */
export async function nowInput(
  ports: Pick<Ports, "documents" | "undos">,
  drive: CompanyDrive,
  now: string,
): Promise<{ input: NowInput; undosUnread: boolean }> {
  const { driveId } = drive;
  const applications = await all(ports, TYPES.application, driveId);
  const callById = new Map(
    (await all(ports, TYPES.call, driveId)).map((call) => [call.id, call]),
  );
  const calls: Doc<CallState>[] = [];
  for (const id of new Set(applications.map((each) => each.state.callId))) {
    const call = callById.get(id ?? "");
    if (call !== undefined) calls.push(call);
  }
  const sources = await all(ports, TYPES.source, driveId);
  // The settings are read again, so today's spending counts.
  const settings = await all(ports, TYPES.settings, driveId);
  let undos: NowInput["undos"] = [];
  let undosUnread = false;
  try {
    undos = await ports.undos.on(driveId);
  } catch {
    // The index can't be asked. The rest still needs a person.
    undosUnread = true;
  }
  const withId = <State>(doc: Doc<State>) => ({ ...doc.state, id: doc.id });
  return {
    undosUnread,
    input: {
      now,
      applications: applications.map(withId),
      evidence: (await all(ports, TYPES.evidence, driveId)).map(withId),
      settings: settings.map(withId),
      companies: (await all(ports, TYPES.company, driveId)).map(withId),
      calls: calls.map(withId),
      sources: sources.map(withId),
      undos,
    },
  };
}

export async function remind(ports: RemindPorts): Promise<RemindResult> {
  const now = ports.clock.now();
  const result: RemindResult = {
    missed: await markMissed(ports, now),
    drives: [],
    mails: 0,
  };
  for (const drive of await companyDrives(ports)) {
    const { input, undosUnread } = await nowInput(ports, drive, now);
    const items: NowItem[] = needsPerson(input);
    const to = [
      ...new Set(
        drive.settings.state.people.flatMap((person) => {
          const email = person.email?.trim() ?? "";
          return email === "" ? [] : [email];
        }),
      ),
    ];
    const send = items.length > 0 && to.length > 0;
    // One mail a day for a drive, and none when nothing waits.
    if (send) {
      await ports.mail.send(reminderMail(items, to));
      result.mails++;
    }
    result.drives.push({
      driveId: drive.driveId,
      items: items.length,
      sentTo: send ? to.length : 0,
      ...(undosUnread ? { undosUnread: true as const } : {}),
    });
  }
  return result;
}
