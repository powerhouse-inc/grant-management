/**
 * Importing one Power BD lead into the Grant calls drive. The steps are
 * ports, so the screen runs them against the server and a test can stop
 * them anywhere. A lead already imported is never written again.
 */
import type { Action } from "document-model";
import type { ServerProblem, ServerResult } from "../server.js";
import { powerBdLeadActions, type ConvertedPowerBdLead } from "./convert.js";

export type PowerBdImportPorts = {
  /** Creates a call document in the Grant Management drive on the server. */
  createCall(name: string): Promise<ServerResult<{ id: string }>>;
  /** Writes the lead's details and dates to the new call, signed by the person. */
  writeCall(callId: string, actions: Action[]): Promise<ServerResult<void>>;
  /** Links the call to its Power BD record. */
  relate(
    callId: string,
    sourceId: string,
    powerBdUrl: string,
  ): Promise<ServerResult<void>>;
};

export type PowerBdImportResult =
  | { ok: true; callId: string }
  | { ok: false; problem: ServerProblem; callId: string | null };

export async function importPowerBdLead(
  lead: ConvertedPowerBdLead,
  ports: PowerBdImportPorts,
): Promise<PowerBdImportResult> {
  const created = await ports.createCall(lead.title);
  if (!created.ok) {
    return { ok: false, problem: created.problem, callId: null };
  }
  const callId = created.value.id;
  const written = await ports.writeCall(callId, powerBdLeadActions(lead));
  if (!written.ok) {
    return { ok: false, problem: written.problem, callId };
  }
  const related = await ports.relate(
    callId,
    lead.sourceId,
    lead.powerBdUrl,
  );
  if (!related.ok) {
    return { ok: false, problem: related.problem, callId };
  }
  return { ok: true, callId };
}
