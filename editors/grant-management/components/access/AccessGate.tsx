import { RenownAuthButton, useUser } from "@powerhousedao/reactor-browser";
import { Check, Copy, Lock, ShieldAlert } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { gateVerdict, type Verdict } from "../../kit/access/access.js";
import { strings } from "../../ui/strings.js";
import { Button, Panel } from "../../ui/components.js";
import { probeDrive } from "./accessApi.js";
import {
  askTwice,
  useOpenWhenAccepted,
  useSignInAgain,
} from "./sign-in-again.js";
import { useDriveSwitchboard } from "./useDriveSwitchboard.js";

const text = strings.access;

/**
 * Says why the space won't open, instead of a console full of FORBIDDEN. It
 * reads the drive the way every view will. Signed out, it offers sign-in;
 * signed in without access, it shows the address an admin needs to add; with a
 * sign-in that has run out, it asks for a new one. The
 * app opens at once and loads alongside the question: the gate goes up only
 * when the server says no, so no one waits a round trip to see their space,
 * and a server that can't answer never blocks it.
 */
export function AccessGate({
  driveId,
  children,
}: {
  driveId: string;
  children: ReactNode;
}) {
  const base = useDriveSwitchboard(driveId);
  const me = useUser()?.address;
  const [answer, setAnswer] = useState<{ driveId: string; verdict: Verdict }>();
  const [copied, setCopied] = useState<string>();

  useEffect(() => {
    if (base === undefined) return;
    let live = true;
    void askTwice(() => probeDrive(base, driveId), !!me).then((probe) => {
      if (live) setAnswer({ driveId, verdict: gateVerdict(probe, me) });
    });
    return () => {
      live = false;
    };
  }, [base, driveId, me]);

  const verdict = answer?.driveId === driveId ? answer.verdict : undefined;
  const signInAgain = useSignInAgain();
  useOpenWhenAccepted(verdict?.kind === "ended", () =>
    probeDrive(base ?? "", driveId),
  );
  if (!verdict || verdict.kind === "allowed" || verdict.kind === "unreachable")
    return <>{children}</>;

  if (verdict.kind === "anonymous") {
    return (
      <main className="gm-entry">
        <div className="gm-first-run">
          <header className="gm-stack">
            <div className="gm-row gm-entry-brand">
              <Lock aria-hidden size={24} />
              {strings.appName}
            </div>
            <h1 tabIndex={-1}>{text.signInTitle}</h1>
            <p>{text.signInBody}</p>
          </header>
          <Panel className="gm-stack">
            <div className="gm-actions">
              <RenownAuthButton />
            </div>
          </Panel>
        </div>
      </main>
    );
  }

  if (verdict.kind === "ended") {
    return (
      <main className="gm-entry">
        <div className="gm-first-run">
          <header className="gm-stack">
            <div className="gm-row gm-entry-brand">
              <Lock aria-hidden size={24} />
              {strings.appName}
            </div>
            <h1 tabIndex={-1}>{text.endedTitle}</h1>
            <p>{text.endedBody}</p>
          </header>
          <Panel className="gm-stack">
            <div className="gm-actions">
              <Button kind="primary" onClick={signInAgain}>
                {text.signInAgain}
              </Button>
            </div>
          </Panel>
        </div>
      </main>
    );
  }

  const address = verdict.address.toLowerCase();
  const copyLabel = copied ?? text.copyAddress;
  const wasCopied = copied === text.copied;
  return (
    <main className="gm-entry">
      <div className="gm-first-run">
        <header className="gm-stack">
          <div className="gm-row gm-entry-brand">
            <ShieldAlert aria-hidden size={24} />
            {strings.appName}
          </div>
          <h1 tabIndex={-1}>{text.noAccessTitle}</h1>
          <p>{text.noAccessBody}</p>
        </header>
        <Panel className="gm-stack">
          <p className="gm-mono">{address}</p>
          <div className="gm-actions">
            <Button
              aria-label={copyLabel}
              onClick={() =>
                void navigator.clipboard
                  .writeText(address)
                  .then(() => setCopied(text.copied))
                  .catch(() => setCopied(text.copyFailed))
              }
            >
              {wasCopied ? (
                <Check size={16} aria-hidden />
              ) : (
                <Copy size={16} aria-hidden />
              )}
              {copyLabel}
            </Button>
          </div>
          <p className="gm-note">{text.reassure}</p>
        </Panel>
      </div>
    </main>
  );
}
