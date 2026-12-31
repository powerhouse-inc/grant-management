import { strings } from "../../ui/strings.js";
import { plainError } from "../plain-words/plain-error.js";

const text = strings.chat.faults;

/** What the agent's service and OpenRouter say, and what a person can do about it. */
const SAID: readonly (readonly [RegExp, string])[] = [
  [/did not accept this key/i, strings.chat.ownKey.refused],
  [/no auth credentials found|^user not found/i, text.keyOver],
  [/no OpenRouter key yet/i, text.noKey],
  [/no demo key/i, text.noIncludedKey],
  [/AI provider (could not be reached|answered HTTP 5)/i, text.providerAway],
  [/workflow runtime/i, text.notHere],
  [/this host's admins/i, text.adminsOnly],
];

const textOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** Why the agent, or its key, didn't do what the person asked for. */
export function agentFault(error: unknown, what: string): string {
  const said = SAID.find(([pattern]) => pattern.test(textOf(error)))?.[1];
  if (!said) return plainError(error, what);
  console.error(`Couldn't ${what}:`, error);
  return said;
}
