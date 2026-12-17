/**
 * Recognising an undo among a document's operations. The platform's undo
 * takes back an operation without calling our reducers, so the index records
 * each one and the Now screen reports it.
 *
 * New documents undo with a RETRACT that names the action it takes back.
 * Older ones use UNDO and REDO.
 */

export const UNDO_ACTION_TYPES: readonly string[] = ["RETRACT", "UNDO", "REDO"];

export type UndoSeen = {
  actionType: string;
  /** The id of the action a RETRACT takes back. */
  target: string | null;
  /** The address that signed it. Empty when the action carries no signer. */
  by: string | null;
};

export function undoOf(action: {
  type: string;
  input?: unknown;
  context?: unknown;
}): UndoSeen | null {
  if (!UNDO_ACTION_TYPES.includes(action.type)) return null;
  const input = action.input as { target?: unknown } | null | undefined;
  const context = action.context as
    | { signer?: { user?: { address?: unknown } } }
    | null
    | undefined;
  const target = input?.target;
  const address = context?.signer?.user?.address;
  return {
    actionType: action.type,
    target: typeof target === "string" ? target : null,
    by: typeof address === "string" && address !== "" ? address : null,
  };
}
