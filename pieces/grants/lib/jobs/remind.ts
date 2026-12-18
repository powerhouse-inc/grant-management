/**
 * Remind: every morning, without a model. It marks the applications whose
 * deadline passed as missed, looks for what was taken back on applications,
 * evidence and settings, and then sends one mail to everyone with an email
 * address in the settings, but only if something needs a person.
 *
 * The mail is built from `needsPerson`, the function the Now screen shows,
 * with the same inputs the `grantsNow` query gives it.
 *
 * A server error stops only what it touches: one application, or one
 * drive's mail. The settings keep the day a drive's mail was prepared, so a
 * second run that day prepares none. An application is marked missed only
 * when its call's own deadline passed too, since the deadline it holds
 * moves only when it is refreshed (ADR 0035).
 */
import { GrantApplication } from "../../../../document-models/grant-application/index.js";
import { GrantSettings } from "../../../../document-models/grant-settings/index.js";
import { pickCutOff } from "../../../../editors/grant-management/kit/index/call-row.js";
import {
  needsPerson,
  type NowInput,
  type NowItem,
} from "../../../../editors/grant-management/kit/now/needs-person.js";
import {
  OUR_ZONE,
  deadline,
} from "../../../../editors/grant-management/kit/rules/deadline.js";
import { asDay } from "../../../../editors/grant-management/kit/rules/types.js";
import { inZone } from "../../../../editors/grant-management/kit/rules/zones.js";
import {
  TYPES,
  all,
  companyDrives,
  grantsDrives,
  read,
  type ApplicationState,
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
    /** True when a mail was prepared for the drive earlier today, so none was now. */
    sentToday?: true;
    /** True when the drive couldn't be read, so it got no mail. */
    failed?: true;
  }[];
  /** How many mails were handed over. */
  mails: number;
  /**
   * Applications the server failed on while marking them missed, and drives
   * whose applications couldn't be read. Tried again the next run.
   */
  failed?: string[];
};

/** The stages in which a deadline can still be missed. */
const BEFORE_SENDING: readonly string[] = ["CONSIDERING", "PREPARING"];

type CutOff = ApplicationState["cutOff"];

const passed = (cutOff: CutOff, now: string) => {
  const due = deadline(cutOff, { now });
  return due.kind === "DATED" && due.passed;
};

/**
 * The deadline the call says the application aims at, the way a refresh
 * picks it: the same date, at its current time, or else the next one.
 * Null when the call has no cut-off left.
 */
function callCutOff(
  held: CutOff,
  call: Pick<CallState, "dates">,
  now: string,
): CutOff {
  const live = call.dates
    .filter((date) => date.kind === "CUT_OFF" && !date.gone)
    .map(({ id, at, timeKnown, timeZone }) => ({ id, at, timeKnown, timeZone }))
    .toSorted((a, b) => a.at.localeCompare(b.at));
  const picked =
    live.find((date) => date.id === held?.dateId) ??
    pickCutOff(live, { now })?.cutOff;
  return picked === undefined
    ? null
    : {
        dateId: picked.id,
        at: picked.at,
        timeKnown: picked.timeKnown,
        timeZone: picked.timeZone,
      };
}

/**
 * Marks every application, in every grants drive, whose deadline has passed
 * before it was sent. Both its own deadline and its call's must have passed:
 * a call that moved its deadline later keeps the application open until a
 * refresh catches up. A call that is gone leaves only the application's own.
 */
async function markMissed(
  ports: RemindPorts,
  now: string,
  failed: string[],
): Promise<string[]> {
  const missed: string[] = [];
  const applications: Doc<ApplicationState>[] = [];
  for (const drive of await grantsDrives(ports)) {
    try {
      applications.push(...(await all(ports, TYPES.application, drive.id)));
    } catch {
      // Its applications are marked the next run. The other drives go on.
      failed.push(drive.id);
    }
  }
  for (const application of applications) {
    const { stage, cutOff, callId } = application.state;
    if (!BEFORE_SENDING.includes(stage) || !passed(cutOff, now)) continue;
    try {
      const call =
        callId == null ? null : await read(ports, TYPES.call, callId);
      if (call !== null && !passed(callCutOff(cutOff, call.state, now), now)) {
        continue;
      }
      await write(ports, {
        do: "RUN",
        on: application,
        actions: [
          GrantApplication.actions.markMissed({
            at: now,
            closedOn: asDay(inZone(now, OUR_ZONE).day),
          }),
        ],
      });
      missed.push(application.id);
    } catch (error) {
      // A rejection means a person sent or closed it a moment ago.
      if (!(error instanceof WriteRejected)) failed.push(application.id);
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
  const today = asDay(inZone(now, OUR_ZONE).day);
  const failed: string[] = [];
  const result: RemindResult = {
    missed: await markMissed(ports, now, failed),
    drives: [],
    mails: 0,
  };
  const reminded: CompanyDrive[] = [];
  for (const drive of await companyDrives(ports)) {
    try {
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
      const sentToday =
        (drive.settings.state.remindedOn ?? "").slice(0, 10) >=
        today.slice(0, 10);
      const send = items.length > 0 && to.length > 0 && !sentToday;
      // One mail a day for a drive, and none when nothing waits.
      if (send) {
        await ports.mail.send(reminderMail(items, to));
        result.mails++;
        reminded.push(drive);
      }
      result.drives.push({
        driveId: drive.driveId,
        items: items.length,
        sentTo: send ? to.length : 0,
        ...(undosUnread ? { undosUnread: true as const } : {}),
        ...(sentToday ? { sentToday: true as const } : {}),
      });
    } catch {
      result.drives.push({
        driveId: drive.driveId,
        items: 0,
        sentTo: 0,
        failed: true,
      });
    }
  }
  // The days are recorded last, just before the mails are handed over, so a
  // step that fails before then prepares them again on its next attempt.
  for (const drive of reminded) {
    try {
      await write(ports, {
        do: "RUN",
        on: drive.settings,
        actions: [GrantSettings.actions.recordReminder({ on: today })],
      });
    } catch {
      // The mail still goes. A second run today would send it again.
    }
  }
  return failed.length === 0 ? result : { ...result, failed };
}
