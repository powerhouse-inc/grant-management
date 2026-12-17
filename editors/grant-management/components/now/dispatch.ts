import type { Action } from "document-model";
import { formatDispatchErrors } from "../../lib/errors.js";
import type { DriveWrite } from "../data/driveData.js";

/**
 * Sends actions to a document of the Grant Management drive and waits for the
 * outcome. The answer is null when every action applied, else the refusal
 * in plain words. A refused action is never passed over in silence.
 */
export async function dispatchTo(
  write: DriveWrite,
  documentId: string,
  actions: Action[],
  signedIn: boolean,
): Promise<string | null> {
  let refusal: string | null = null;
  try {
    await write.dispatchTo(actions, documentId, (errors) => {
      refusal = formatDispatchErrors(errors, { signedIn });
    });
  } catch (error) {
    refusal = formatDispatchErrors(
      [error instanceof Error ? error : new Error(String(error))],
      { signedIn },
    );
  }
  return refusal;
}
