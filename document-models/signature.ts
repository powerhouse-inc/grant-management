import type { Action } from "document-model";

// The platform type requires a user, but a Switchboard job may carry only its app.
export function signatureOf(
  action: Action,
): { user?: { address?: string }; app?: { key?: string } } | undefined {
  return action.context?.signer;
}
