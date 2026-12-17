/**
 * Importing one Power BD lead into the Grant Management drive, where calls
 * live beside every other grant document (ADR 0004). The steps are ports,
 * so the screen runs them against the server and a test can stop them
 * anywhere. A lead already imported is never written again.
 *
 * A failed import gives back its progress. Importing again with it goes on
 * with the call already made: it writes only what the call doesn't hold
 * yet, so no second call is created and nothing is added twice.
 */
import type { Action } from "document-model";
import type { ServerProblem, ServerResult } from "../server.js";
import { powerBdLeadActions, type ConvertedPowerBdLead } from "./convert.js";

/** The ids a call already holds, so a retry skips what landed. */
export type HeldCall = { dateIds: string[]; conditionIds: string[] };

export type PowerBdImportPorts = {
  /** Creates a call document in the Grant Management drive on the server. */
  createCall(name: string): Promise<ServerResult<{ id: string }>>;
  /** Writes the lead's details and dates to the new call, signed by the person. */
  writeCall(callId: string, actions: Action[]): Promise<ServerResult<void>>;
  /** What a call made by an earlier try holds. */
  readCall(callId: string): Promise<ServerResult<HeldCall>>;
  /** Links the call to its Power BD record. */
  relate(
    callId: string,
    sourceId: string,
    powerBdUrl: string,
  ): Promise<ServerResult<void>>;
};

export type PowerBdImportProgress = {
  callId: string | null;
  written: boolean;
};

export const NOT_STARTED: PowerBdImportProgress = {
  callId: null,
  written: false,
};

export type PowerBdImportResult =
  | { ok: true; callId: string }
  | {
      ok: false;
      problem: ServerProblem;
      callId: string | null;
      /** Give it back to `importPowerBdLead` to go on from the failed step. */
      progress: PowerBdImportProgress;
    };

/** The lead's actions a call doesn't hold yet. The details are always sent again: they change nothing twice. */
export function remainingActions(
  lead: ConvertedPowerBdLead,
  held: HeldCall,
): Action[] {
  const dates = new Set(held.dateIds);
  const conditions = new Set(held.conditionIds);
  return powerBdLeadActions(lead).filter((action) => {
    const input = action.input as {
      id?: string;
      condition?: { id: string };
    };
    if (action.type === "ADD_DATE") return !dates.has(input.id ?? "");
    if (action.type === "ADD_ITEM") {
      return !conditions.has(input.condition?.id ?? "");
    }
    return true;
  });
}

export async function importPowerBdLead(
  lead: ConvertedPowerBdLead,
  ports: PowerBdImportPorts,
  from: PowerBdImportProgress = NOT_STARTED,
): Promise<PowerBdImportResult> {
  const progress = { ...from };
  // A call from an earlier try may hold part of the lead already.
  const resumed = from.callId !== null;
  const stop = (problem: ServerProblem): PowerBdImportResult => ({
    ok: false,
    problem,
    callId: progress.callId,
    progress: { ...progress },
  });

  if (progress.callId === null) {
    const created = await ports.createCall(lead.title);
    if (!created.ok) return stop(created.problem);
    progress.callId = created.value.id;
    progress.written = false;
  }
  const callId = progress.callId;

  if (!progress.written) {
    let actions = powerBdLeadActions(lead);
    if (resumed) {
      const held = await ports.readCall(callId);
      if (!held.ok) return stop(held.problem);
      actions = remainingActions(lead, held.value);
    }
    const written = await ports.writeCall(callId, actions);
    if (!written.ok) return stop(written.problem);
    progress.written = true;
  }

  const related = await ports.relate(callId, lead.sourceId, lead.powerBdUrl);
  if (!related.ok) return stop(related.problem);
  return { ok: true, callId };
}
