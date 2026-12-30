/**
 * The two ways the Call screen writes. Calls and applications both live in
 * the one Grant Management drive on the server (ADR 0004). An application
 * is open in the drive the screen shows, so it is changed through the
 * drive's writer. A call is read through the `grants` subgraph and not held
 * by the screen, so it is changed on the server directly, signed by the
 * person.
 *
 * Both answer the same way: null when the change applied, or the refusal
 * in plain words. A refusal is never dropped.
 */
import type { Action } from "document-model";
import { formatDispatchErrors } from "../../lib/errors.js";
import { writeOnServer } from "../../lib/server.js";
import { strings } from "../../ui/strings.js";
import type { DriveWrite } from "../data/driveData.js";

export type Refusal = string | null;

/** Applies actions to an application of the drive. */
export async function sendToApplication(
  write: DriveWrite,
  applicationId: string,
  actions: Action | Action[],
  signedIn: boolean,
): Promise<Refusal> {
  const heard: { refusal: Refusal; landed: boolean } = {
    refusal: null,
    landed: false,
  };
  try {
    await write.dispatchTo(
      actions,
      applicationId,
      (errors) => {
        heard.refusal = formatDispatchErrors(errors, { signedIn });
      },
      () => {
        heard.landed = true;
      },
    );
    if (heard.refusal !== null) return heard.refusal;
    return heard.landed ? null : strings.errors.notSaved;
  } catch (error) {
    return formatDispatchErrors(
      [error instanceof Error ? error : new Error(String(error))],
      { signedIn },
    );
  }
}

/**
 * Applies actions to a call on the server, one write for each action. The
 * server orders the actions of one write by time and id, not by their
 * place, so actions that depend on each other go one after the other. A call
 * the open drive holds goes `through` its live copy.
 */
export async function sendToCall(
  callId: string,
  actions: readonly Action[],
  through?: Parameters<typeof writeOnServer>[2],
): Promise<Refusal> {
  for (const action of actions) {
    const written = await writeOnServer(callId, [action], through);
    if (!written.ok) return written.problem.message;
  }
  return null;
}

/** Builds an action, and turns a value the model's scalars refuse into a refusal. */
export function build<T extends Action>(
  make: () => T,
): { ok: true; action: T } | { ok: false; message: string } {
  try {
    return { ok: true, action: make() };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { ok: false, message: `${strings.errors.notSavedPrefix}${reason}` };
  }
}
