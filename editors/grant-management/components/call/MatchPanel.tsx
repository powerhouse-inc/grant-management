import {
  ChevronRight,
  CircleCheck,
  CircleHelp,
  CircleX,
  ListTodo,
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
const badge = (
  outcome: Reason["outcome"],
  labels: Record<Reason["outcome"], string> = text.outcomes,
): VocabEntry => {
  const looks = {
    MET: ["green", CircleCheck],
    NOT_MET: ["red", CircleX],
    UNCLEAR: ["amber", CircleHelp],
    TO_DO: ["slate", ListTodo],
  } as const;
  const [tone, icon] = looks[outcome];
  return [labels[outcome], tone, icon, ""];
};

/** What the grant and the company offer each other, in reading order. */
const QUESTIONS = ["FIT", "FUNDER_GAIN", "COMPANY_GAIN"] as const;
type Question = (typeof QUESTIONS)[number];
const isQuestion = (about: Reason["about"]): about is Question =>
  QUESTIONS.some((question) => question === about);
/** Only these can decide against a match, and a step still to do cannot. */
const decides = ({ about, outcome }: Reason) =>
  about !== "REQUIREMENT" && about !== "CRITERION" && outcome !== "TO_DO";
/** A reason's name on screen: ours for a question, the call's for an item. */
const nameOf = ({ about, text: item }: Reason) =>
  isQuestion(about) ? text.questions[about] : item || text.purpose;

function Quotes({ reason }: { reason: Reason }) {
  return (
    <>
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
    </>
  );
}

function Evidence({ reason }: { reason: Reason }) {
  return (
    <div className="gm-stack-sm">
      <p>{reason.why || text.unsupported}</p>
      <Quotes reason={reason} />
    </div>
  );
}

function BothSides({ match }: { match: Match }) {
  const answers = QUESTIONS.flatMap((about) =>
    match.reasons.filter((r) => r.about === about),
  );
  if (!answers.length) return null;
  return (
    <section className="gm-stack">
      <h3>{text.bothSides}</h3>
      {answers.map((r) => (
        <div className="gm-stack-sm" key={r.id}>
          <div className="gm-row gm-wrap-row">
            <h4>{nameOf(r)}</h4>
            <Badge entry={badge(r.outcome, text.answers)} />
          </div>
          <p>{r.why || text.unsupported}</p>
          {r.sources.length > 0 && (
            <details>
              <summary>
                {fill(text.evidence, { count: r.sources.length })}
              </summary>
              <div className="gm-stack-sm">
                <Quotes reason={r} />
              </div>
            </details>
          )}
        </div>
      ))}
    </section>
  );
}

/** What stands against a match: what fails, then what nobody could confirm. */
function Gaps({ match, most }: { match: Match; most?: number }) {
  const gaps = (["NOT_MET", "UNCLEAR"] as const).flatMap((outcome) =>
    match.reasons.filter((r) => decides(r) && r.outcome === outcome),
  );
  const shown = gaps.slice(0, most);
  return (
    <>
      {(["NOT_MET", "UNCLEAR"] as const).map((outcome) => {
        const items = shown.filter((r) => r.outcome === outcome);
        return (
          items.length > 0 && (
            <div className="gm-match-gaps" key={outcome}>
              <strong>{text.gaps[outcome]}</strong>
              <ul>
                {items.map((r) => (
                  <li key={r.id}>
                    {isQuestion(r.about) ? text.missing[r.about] : nameOf(r)}
                  </li>
                ))}
              </ul>
            </div>
          )
        );
      })}
      {shown.length < gaps.length && (
        <p className="gm-note">
          {fill(text.moreGaps, { count: gaps.length - shown.length })}
        </p>
      )}
    </>
  );
}

function ToDo({ match }: { match: Match }) {
  const items = match.reasons.filter((r) => r.outcome === "TO_DO");
  if (!items.length) return null;
  return (
    <section className="gm-stack-sm">
      <h3>{text.toDo}</h3>
      <p className="gm-note">{text.toDoNote}</p>
      <ul>
        {items.map((r) => (
          <li key={r.id}>{r.why || r.text}</li>
        ))}
      </ul>
    </section>
  );
}

function Reasons({ match }: { match: Match }) {
  const id = useId();
  return (["CONDITION", "PURPOSE", "REQUIREMENT", "CRITERION"] as const).map(
    (about) => {
      const reasons = match.reasons.filter(
        (r) => r.about === about && r.outcome !== "TO_DO",
      );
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
                item: nameOf(r),
                outcome: <Badge entry={badge(r.outcome)} />,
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
    // A step can still be done, unless a person says it can't be.
    if (r.outcome === "TO_DO") return outcome === "NOT_MET";
    return (
      (outcome === "NOT_KNOWN" || outcome === "TO_DECLARE"
        ? "UNCLEAR"
        : outcome) !== r.outcome
    );
  });
}

function steps(match: Match) {
  if (match.toMatch.length) return match.toMatch;
  return match.reasons.flatMap((r) =>
    r.outcome === "MET" ||
    r.outcome === "TO_DO" ||
    r.about === "REQUIREMENT" ||
    r.about === "CRITERION"
      ? []
      : [fill(text.showHow[r.about], { item: r.text })],
  );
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
          : match.reasons.some((r) => r.about === "PURPOSE")
            ? text.older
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
      {match?.verdict === "NO_MATCH" && <Gaps match={match} most={3} />}
      {match && <p className="gm-note">{text.caption}</p>}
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
            <BothSides match={match} />
            {match.verdict === "NO_MATCH" && (
              <section className="gm-stack-sm">
                <h3>{text.inTheWay}</h3>
                <Gaps match={match} />
              </section>
            )}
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
            <ToDo match={match} />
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
