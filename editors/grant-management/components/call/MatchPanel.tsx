import {
  ChevronRight,
  CircleCheck,
  CircleHelp,
  CircleX,
  RefreshCw,
} from "lucide-react";
import { useId, useState } from "react";
import { fill, ourDay } from "../../lib/call/text.js";
import {
  blockedBy,
  requestState,
  type Blocking,
} from "../../lib/call/requests.js";
import { blockText } from "../../lib/now/wording.js";
import { RequestsBar } from "./RequestsBar.js";
import type { ApplicationState, CallState } from "../../lib/call/types.js";
import { Badge, Button, Callout, Dialog, Stamp } from "../../ui/components.js";
import { ExpandableTable } from "../../ui/ExpandableTable.js";
import { strings } from "../../ui/strings.js";
import type { VocabEntry } from "../../ui/vocabulary.js";
import { VaultLink } from "../vault/VaultLink.js";

type Match = NonNullable<ApplicationState["match"]>;
type Reason = Match["reasons"][number];
const text = strings.match;
const outcomes: Record<Reason["outcome"], VocabEntry> = {
  MET: [text.outcomes.MET, "green", CircleCheck, ""],
  NOT_MET: [text.outcomes.NOT_MET, "red", CircleX, ""],
  UNCLEAR: [text.outcomes.UNCLEAR, "amber", CircleHelp, ""],
};

function Evidence({ reason }: { reason: Reason }) {
  return (
    <div className="gm-stack-sm">
      <p>{reason.why || text.unsupported}</p>
      {reason.sources.map(({ kind, documentId, title, words }, index) => (
        <blockquote key={index} className="gm-note">
          {kind === "VAULT" ? (
            <VaultLink documentId={documentId}>{title}</VaultLink>
          ) : (
            <strong>{kind === "FACT" ? text.fact : title}</strong>
          )}
          <p>
            <q>{words}</q>
          </p>
        </blockquote>
      ))}
    </div>
  );
}

function Reasons({ match }: { match: Match }) {
  const id = useId();
  return (["CONDITION", "PURPOSE", "REQUIREMENT", "CRITERION"] as const).map(
    (about) => {
      const reasons = match.reasons.filter((r) => r.about === about);
      if (!reasons.length) return null;
      const heading = id + about;
      return (
        <section className="gm-stack-sm" key={about}>
          <h3 id={heading}>{text.groups[about]}</h3>
          <ExpandableTable
            labelledBy={heading}
            columns={[
              { key: "item", label: text.item },
              { key: "outcome", label: text.outcome, className: "gm-xt-fit" },
            ]}
            initiallyOpen={
              match.reasons.length <= 10 ? reasons.map((r) => r.id) : []
            }
            rows={reasons.map((r) => ({
              id: r.id,
              cells: {
                item: r.text || text.purpose,
                outcome: <Badge entry={outcomes[r.outcome]} />,
              },
              detail: () => <Evidence reason={r} />,
            }))}
          />
        </section>
      );
    },
  );
}

function disagrees(match: Match, judgements: ApplicationState["judgements"]) {
  const personal = new Map(
    judgements
      .filter((j) => j.madeBy === "PERSON")
      .map((j) => [j.conditionId, j.outcome]),
  );
  return match.reasons.some((r) => {
    if (r.about !== "CONDITION") return false;
    const outcome = personal.get(r.itemId);
    if (!outcome) return false;
    return (
      (outcome === "NOT_KNOWN" || outcome === "TO_DECLARE"
        ? "UNCLEAR"
        : outcome) !== r.outcome
    );
  });
}

function steps(match: Match) {
  if (match.toMatch.length) return match.toMatch;
  return match.reasons.flatMap((r) => {
    if (r.outcome === "MET") return [];
    if (r.about === "PURPOSE") return [text.showPurpose];
    return r.about === "CONDITION"
      ? [fill(text.showHow, { item: r.text })]
      : [];
  });
}

export function MatchPanel({
  application,
  call,
  now,
  blocking,
  excluded,
  onRequest,
  busy,
  error,
}: {
  application: Pick<
    ApplicationState,
    | "match"
    | "matchRequestedAt"
    | "matchProblem"
    | "role"
    | "judgements"
    | "aiRule"
  >;
  call: Pick<CallState, "version" | "reading" | "readingProblem" | "aiRule">;
  now: string;
  blocking: Blocking;
  excluded: boolean;
  onRequest?: () => void;
  busy: boolean;
  error?: string;
}) {
  const [open, setOpen] = useState(false);
  const { match, matchRequestedAt, matchProblem } = application;
  if (call.aiRule?.rule === "BANNED" || application.aiRule === "BANNED")
    return <p className="gm-note">{text.banned}</p>;

  const state = requestState(matchRequestedAt, now);
  const block = blockedBy("MATCH", blocking);
  const request = () => {
    setOpen(false);
    onRequest?.();
  };
  const permission = !onRequest && <p className="gm-note">{text.listedOnly}</p>;
  const waiting =
    matchRequestedAt && state !== "NONE" ? (
      <RequestsBar
        requests={[
          { kind: "MATCH", state, askedAt: matchRequestedAt, waitsFor: [] },
        ]}
        busy={busy}
        now={now}
        blocking={blocking}
        onAgain={() => (onRequest ? request : null)}
      />
    ) : null;
  const stale =
    match &&
    (call.reading !== "READ" || call.readingProblem
      ? text.readingChanged
      : match.callVersion !== call.version
        ? text.stale
        : match.role !== application.role
          ? text.roleChanged
          : null);
  const conflict =
    match &&
    (excluded
      ? text.excluded
      : disagrees(match, application.judgements)
        ? text.disagreement
        : null);
  const blocked = block && (
    <Callout tone="red" title={strings.call.requestBlocked.MATCH}>
      {blockText(block)}
    </Callout>
  );
  const showCheck = !match || !!stale || !!matchProblem;
  return (
    <div className="gm-stack-sm gm-match-panel">
      {error && (
        <Callout tone="red" role="alert">
          {error}
        </Callout>
      )}
      {busy ? (
        <p role="status" className="gm-note">
          {text.checking}
        </p>
      ) : (
        waiting
      )}
      {matchProblem && (
        <Callout tone="amber">{text.problems[matchProblem.code]}</Callout>
      )}
      {match && <p className="gm-note">{text.caption}</p>}
      {match && (
        <div className="gm-row gm-wrap-row">
          <Button
            className="gm-stamp-button"
            kind="quiet"
            aria-haspopup="dialog"
            onClick={() => setOpen(true)}
          >
            <Stamp verdict={match.verdict} />
            {text.reasons}
            <ChevronRight aria-hidden />
          </Button>
        </div>
      )}
      {stale && <Callout tone="amber">{stale}</Callout>}
      {conflict && <p className="gm-note">{conflict}</p>}
      {!waiting &&
        !busy &&
        showCheck &&
        (blocked ?? (
          <div className="gm-row">
            <Button kind="quiet" onClick={request} disabled={!onRequest}>
              <RefreshCw aria-hidden />
              {matchProblem
                ? strings.common.tryAgain
                : stale
                  ? text.again
                  : text.check}
            </Button>
          </div>
        ))}
      {(showCheck || waiting) && !block && permission}
      {open && match && (
        <Dialog
          title={text.verdict[match.verdict]}
          close={() => setOpen(false)}
          closeOnOutsideClick
        >
          <div className="gm-stack gm-match-details">
            {stale && <Callout tone="amber">{stale}</Callout>}
            {conflict && <p className="gm-note">{conflict}</p>}
            <p>{match.summary || text.summary[match.verdict]}</p>
            <p className="gm-note">
              {fill(text.proposed, {
                model: match.model,
                date: ourDay(match.madeAt),
              })}
            </p>
            {match.verdict === "NO_MATCH" && (
              <section className="gm-stack-sm">
                <h3>{text.toMatch}</h3>
                <ul>
                  {steps(match).map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ul>
              </section>
            )}
            <Reasons match={match} />
            {waiting ?? blocked ?? (
              <Button onClick={request} disabled={busy || !onRequest}>
                <RefreshCw aria-hidden />
                {text.again}
              </Button>
            )}
            {!block && permission}
          </div>
        </Dialog>
      )}
    </div>
  );
}
