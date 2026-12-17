import { useState } from "react";
import {
  CloudOff,
  FolderPlus,
  LogIn,
  ShieldAlert,
  TriangleAlert,
} from "lucide-react";
import { createCallsDrive, type ServerProblem } from "../../lib/server.js";
import { Button, Callout, Panel } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";

export type Actor = {
  /** True when a person is signed in. */
  signedIn: boolean;
  /** True when that person is on the people list and may decide. */
  mayDecide: boolean;
  /** The names of the people who may decide, to say who to ask. */
  deciders: readonly string[];
};

type CallsDrivePanelProps = {
  actor: Actor;
  /** Runs once the drive exists, so the screen can ask again. */
  onCreated: () => void;
};

/**
 * Shown when the server has no Grant calls drive. A person who may decide
 * creates it here, on the server, with its slug.
 */
export function CallsDrivePanel({ actor, onCreated }: CallsDrivePanelProps) {
  const text = strings.calls.drive;
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string>();

  async function create() {
    setError(undefined);
    setCreating(true);
    const result = await createCallsDrive();
    setCreating(false);
    if (result.ok) onCreated();
    else setError(result.problem.message);
  }

  return (
    <Panel className="gm-stack">
      <div className="gm-row">
        <FolderPlus size={18} aria-hidden />
        <h2>{text.title}</h2>
      </div>
      <p>{text.body}</p>
      {error && (
        <Callout
          tone="red"
          role="alert"
          icon={<ShieldAlert size={18} aria-hidden />}
        >
          {error}
        </Callout>
      )}
      {!actor.signedIn ? (
        <p className="gm-note">{text.signIn}</p>
      ) : !actor.mayDecide ? (
        <p className="gm-note">
          {text.deciderOnly}
          {actor.deciders.length > 0 ? ` (${actor.deciders.join(", ")})` : ""}
        </p>
      ) : null}
      <div className="gm-actions">
        <Button
          kind="primary"
          disabled={creating || !actor.signedIn || !actor.mayDecide}
          onClick={() => void create()}
        >
          {creating ? text.creating : text.create}
        </Button>
      </div>
    </Panel>
  );
}

type ServerNoticeProps = {
  problem: ServerProblem;
  actor: Actor;
  /** Asks the server again. */
  onRetry: () => void;
};

/**
 * Says why the server gave no answer, in place of an empty list: not signed
 * in, not allowed, out of reach, or no Grant calls drive yet.
 */
export function ServerNotice({ problem, actor, onRetry }: ServerNoticeProps) {
  if (problem.kind === "NO_CALLS_DRIVE") {
    return <CallsDrivePanel actor={actor} onCreated={onRetry} />;
  }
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
    </Callout>
  );
}
