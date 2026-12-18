/**
 * Who applies to a call: finding the application for a call and a company,
 * and starting one when there is none. Starting creates the application in
 * the company's folder of the Grant Management drive (ADR 0004) and ties it
 * to the call with `setCall`, which copies the people who may act on it.
 */
import { strings } from "../../ui/strings.js";
import { aimedCutOff, defaultDecideBy } from "./cut-off.js";
import { deletableStage } from "./stage-actions.js";
import { fill } from "./text.js";
import type {
  AllowedPerson,
  ApplicationDocument,
  CallState,
  CutOff,
  Role,
} from "./types.js";

/** The drive's applications to one call, the newest first. */
export function applicationsOfCall(
  applications: readonly ApplicationDocument[],
  callId: string,
): ApplicationDocument[] {
  return applications
    .filter((application) => application.state.global.callId === callId)
    .toSorted((a, b) =>
      b.header.createdAtUtcIso.localeCompare(a.header.createdAtUtcIso),
    );
}

/**
 * Why the call can't be deleted, or null when it can: an application
 * pointing to it would lose its call, so the call stays while one does.
 * One still being considered, or turned down, can be deleted first; one
 * past that keeps its history, and the call with it.
 */
export function deleteRefusal(
  applications: readonly ApplicationDocument[],
  callId: string,
): string | null {
  const pointing = applicationsOfCall(applications, callId);
  if (pointing.length === 0) return null;
  // An application past considering can't be deleted, so its call never can.
  const kept = pointing.filter(
    (application) => !deletableStage(application.state.global.stage),
  ).length;
  if (kept > 0) {
    return fill(
      kept === 1 ? strings.call.deleteKeptOne : strings.call.deleteKeptMany,
      { count: kept },
    );
  }
  return fill(
    pointing.length === 1
      ? strings.call.deleteRefusedOne
      : strings.call.deleteRefusedMany,
    { count: pointing.length, button: strings.call.deleteApplication },
  );
}

/** The application that considers this call for this company, if there is one. */
export function applicationFor(
  applications: readonly ApplicationDocument[],
  callId: string,
  companyId: string,
): ApplicationDocument | undefined {
  return applicationsOfCall(applications, callId).find(
    (application) => application.state.global.companyId === companyId,
  );
}

/**
 * The application the screen opens on: the one asked for, or else the
 * newest one the drive has for the call.
 */
export function pickApplication(
  applications: readonly ApplicationDocument[],
  callId: string,
  wantedId: string | null,
): ApplicationDocument | undefined {
  const ofCall = applicationsOfCall(applications, callId);
  return (
    ofCall.find((application) => application.header.id === wantedId) ??
    ofCall.at(0)
  );
}

type SettingsPerson = {
  name: string;
  address?: string | null;
  mayDecide: boolean;
};

/**
 * The people an application copies from the settings: those with an
 * address, because nobody else's signature can be matched.
 */
export function peopleWithAddress(
  people: readonly SettingsPerson[],
): AllowedPerson[] {
  return people.flatMap((person) => {
    const address = person.address?.trim();
    return address
      ? [{ address, name: person.name, mayDecide: person.mayDecide }]
      : [];
  });
}

export type SetCallInput = {
  callId: string;
  companyId: string;
  role: Role;
  people: AllowedPerson[];
  cutOff?: CutOff;
  decideBy?: string;
};

/** What `setCall` is told for a call a person chose to consider. */
export function setCallInput(input: {
  callId: string;
  call: Pick<CallState, "dates">;
  companyId: string;
  role: Role;
  people: readonly SettingsPerson[];
  now: string;
}): SetCallInput {
  const cutOff = aimedCutOff(input.call, null, input.now);
  const decideBy = defaultDecideBy(cutOff, input.now);
  return {
    callId: input.callId,
    companyId: input.companyId,
    role: input.role,
    people: peopleWithAddress(input.people),
    ...(cutOff === null ? {} : { cutOff }),
    ...(decideBy === null ? {} : { decideBy }),
  };
}

/** The name the new document gets in the drive. */
export function applicationName(
  call: Pick<CallState, "title">,
  companyName: string,
): string {
  const title = call.title?.trim() || strings.call.untitledCall;
  return `${title} · ${companyName}`;
}

export type StartPorts = {
  /** Creates an empty application in the company's folder and gives its id. */
  createApplication(
    name: string,
  ): Promise<{ ok: true; id: string } | { ok: false; message: string }>;
  /** Null when `setCall` applied. Otherwise the refusal, in plain words. */
  setCall(applicationId: string, input: SetCallInput): Promise<string | null>;
};

export type StartResult =
  | { ok: true; applicationId: string }
  | {
      ok: false;
      message: string;
      /** Set when the document was created but `setCall` was refused. */
      applicationId: string | null;
    };

/** Creates the application for a call and a company, then ties it to the call. */
export async function startApplication(
  ports: StartPorts,
  input: { name: string; setCall: SetCallInput },
): Promise<StartResult> {
  const created = await ports.createApplication(input.name);
  if (!created.ok) {
    return { ok: false, message: created.message, applicationId: null };
  }
  const refused = await ports.setCall(created.id, input.setCall);
  if (refused !== null) {
    return { ok: false, message: refused, applicationId: created.id };
  }
  return { ok: true, applicationId: created.id };
}
