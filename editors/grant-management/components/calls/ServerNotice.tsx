import { RenownAuthButton } from "@powerhousedao/reactor-browser";
import { CloudOff, LogIn, TriangleAlert } from "lucide-react";
import type { ServerProblem } from "../../lib/server.js";
import { Button, Callout } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";

export type Actor = {
  /** True when a person is signed in. */
  signedIn: boolean;
  /** True when that person is on the people list and may decide. */
  mayDecide: boolean;
  /** The names of the people who may decide, to say who to ask. */
  deciders: readonly string[];
};

type ServerNoticeProps = {
  problem: ServerProblem;
  /** Asks the server again. */
  onRetry: () => void;
};

/**
 * Says why the server gave no answer, in place of an empty list: not signed
 * in, not allowed, or out of reach.
 */
export function ServerNotice({ problem, onRetry }: ServerNoticeProps) {
  const signIn = problem.kind === "NOT_SIGNED_IN";
  const Icon =
    problem.kind === "OFFLINE" ? CloudOff : signIn ? LogIn : TriangleAlert;
  return (
    <Callout
      tone={problem.kind === "OFFLINE" || signIn ? "amber" : "red"}
      role="alert"
      icon={<Icon size={18} aria-hidden />}
      action={<Button onClick={onRetry}>{strings.now.retry}</Button>}
    >
      {problem.message}
      {signIn && <RenownAuthButton />}
    </Callout>
  );
}
