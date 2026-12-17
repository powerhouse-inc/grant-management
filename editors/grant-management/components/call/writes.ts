/**
 * The two ways the Call screen writes. An application lives in the company
 * drive, so it is changed through Connect's reactor. A call lives on the
 * server only, so it is changed there, signed by the person.
 *
 * Both answer the same way: null when the change applied, or the refusal
 * in plain words. A refusal is never dropped.
 */
import { dispatchActions } from "@powerhousedao/reactor-browser";
import type { Action } from "document-model";
import { formatDispatchErrors } from "../../lib/errors.js";
import { writeOnServer } from "../../lib/server.js";
import { strings } from "../../ui/strings.js";

export type Refusal = string | null;

/** Applies actions to an application in the company drive. */
export async function sendToApplication(
  applicationId: string,
  actions: Action | Action[],
  signedIn: boolean,
): Promise<Refusal> {
  const heard: { refusal: Refusal; landed: boolean } = {
    refusal: null,
    landed: false,
  };
  try {
    const document = await dispatchActions(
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
    // Neither callback ran and no document came back: nothing was written.
    return heard.landed || document ? null : strings.errors.notSaved;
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
 * place, so actions that depend on each other go one after the other.
 */
export async function sendToCall(
  callId: string,
  actions: readonly Action[],
): Promise<Refusal> {
  for (const action of actions) {
    const written = await writeOnServer(callId, [action]);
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
