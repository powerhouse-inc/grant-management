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
const deciding = (about: Reason["about"]) =>
  about === "REQUIREMENT" || about === "CRITERION" ? "CONDITION" : about;
/** A reason's name on screen: ours for a question, the call's for an item. */
const nameOf = ({ about, text: item }: Reason) =>
  isQuestion(about) ? text.questions[about] : item || text.purpose;

function Quotes({ reason }: { reason: Reason }) {
  return (
    <>
      {reason.sources.map(
        ({ kind, documentId, title, words, page, url }, index) => (
          <blockquote key={index} className="gm-note">
            {kind === "VAULT" ? (
              <VaultLink documentId={documentId}>{title}</VaultLink>
            ) : kind === "WEB" && url ? (
              <a href={url} target="_blank" rel="noreferrer noopener">
                {title}
              </a>
            ) : (
              <strong>
                {kind === "FACT" ? text.fact : title}
                {page != null && `, ${fill(text.page, { page })}`}
              </strong>
            )}
            <p>
              <q>{words}</q>
            </p>
          </blockquote>
        ),
      )}
    </>
  );
}

/** What qualifies an answer: how strong its proof is, and the best case against it. */
function Weighed({ reason }: { reason: Reason }) {
  const { proof, settledBy, advances, objection } = reason;
  const facts = [
    advances ? fill(text.advances, { name: advances }) : null,
    settledBy === "CODE" || settledBy === "PERSON"
      ? text.settledBy[settledBy]
      : null,
    proof ? text.proof[proof] : null,
  ].filter((fact) => fact !== null);
  return (
    <>
      {facts.length > 0 && <p className="gm-note">{facts.join(" · ")}</p>}
      {objection && (
        <p className="gm-match-against">
          <strong>{text.objection}:</strong> {objection}
        </p>
      )}
    </>
  );
}

function Evidence({ reason }: { reason: Reason }) {
  return (
    <div className="gm-stack-sm">
      <p>{reason.why || text.unsupported}</p>
      <Weighed reason={reason} />
      {!decides(reason) && reason.nextStep && <p>{reason.nextStep}</p>}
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
        <div className="gm-match-answer gm-stack-sm" key={r.id}>
          <div className="gm-row gm-wrap-row">
            <h4>{nameOf(r)}</h4>
            <Badge entry={badge(r.outcome, text.answers)} />
          </div>
          <p>{r.why || text.unsupported}</p>
          <Weighed reason={r} />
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

/** The parts of the company's technology that would do the work, and what is missing. */
function HowBuilt({ match }: { match: Match }) {
  const parts = match.parts ?? [];
  const toBuild = match.toBuild ?? [];
  if (!parts.length && !toBuild.length) return null;
  return (
    <section className="gm-stack-sm">
      <h3>{text.parts}</h3>
      {parts.length > 0 && (
        <dl className="gm-match-parts">
          {parts.map(({ name, does }) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{does}</dd>
            </div>
          ))}
        </dl>
      )}
      {toBuild.length > 0 && (
        <>
          <h4>{text.toBuild}</h4>
          <ul>
            {toBuild.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

const gapsOf = (match: Match, outcome: "NOT_MET" | "UNCLEAR") =>
  match.reasons.filter((r) => decides(r) && r.outcome === outcome);

/** What stands against a match: what fails, then what nobody could confirm. */
function Gaps({ match, most }: { match: Match; most: number }) {
  const gaps = [...gapsOf(match, "NOT_MET"), ...gapsOf(match, "UNCLEAR")];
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

/** Each gap with the one action that would close it, so nothing is listed twice. */
function Settle({ match }: { match: Match }) {
  if (match.verdict === "MATCH") return null;
  const stepOf = (r: Reason) =>
    r.nextStep || fill(text.showHow[deciding(r.about)], { item: r.text });
  return (
    <section className="gm-stack-sm">
      <h3>{text.settle[match.verdict]}</h3>
      {(["NOT_MET", "UNCLEAR"] as const).map((outcome) => {
        const gaps = gapsOf(match, outcome);
        return (
          gaps.length > 0 && (
            <div className="gm-stack-sm" key={outcome}>
              <h4>{text.gaps[outcome]}</h4>
              <ul className="gm-match-steps">
                {gaps.map((r) => (
                  <li key={r.id}>
                    <strong>
                      {isQuestion(r.about) ? text.missing[r.about] : nameOf(r)}
                    </strong>
                    <span>{stepOf(r)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )
        );
      })}
    </section>
  );
}

function ToDo({ match }: { match: Match }) {
  const items = match.reasons.filter(
    (r) => r.about === "CONDITION" && r.outcome === "TO_DO",
  );
  if (!items.length) return null;
  return (
    <section className="gm-stack-sm">
      <h3>{text.toDo}</h3>
      <p className="gm-note">{text.toDoNote}</p>
      <ul>
        {items.map((r) => (
          <li key={r.id}>{r.nextStep || r.why || r.text}</li>
        ))}
      </ul>
    </section>
  );
}

const OUTCOMES_OF = {
  CONDITION: text.outcomes,
  PURPOSE: text.outcomes,
  REQUIREMENT: text.requirementOutcomes,
  CRITERION: text.criterionOutcomes,
};

function Reasons({ match }: { match: Match }) {
  const id = useId();
  return (["CONDITION", "PURPOSE", "REQUIREMENT", "CRITERION"] as const).map(
    (about) => {
      const reasons = match.reasons.filter(
        (r) =>
          r.about === about && (about !== "CONDITION" || r.outcome !== "TO_DO"),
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
            rows={reasons.map((r) => ({
              id: r.id,
              cells: {
                item: nameOf(r),
                outcome: <Badge entry={badge(r.outcome, OUTCOMES_OF[about])} />,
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
    // A step can still be done, unless a person says it can't be. That the
    // signer declares it settles nothing either way.
    if (r.outcome === "TO_DO") return outcome === "NOT_MET";
    if (outcome === "TO_DECLARE" || outcome === "TO_DO")
      return r.outcome === "NOT_MET";
    return (outcome === "NOT_KNOWN" ? "UNCLEAR" : outcome) !== r.outcome;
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
          : match.secondCheck == null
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
      {match && match.verdict !== "MATCH" && <Gaps match={match} most={3} />}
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
            <p className="gm-match-summary">
              {match.summary || text.summary[match.verdict]}
            </p>
            {match.secondCheck === false && (
              <p className="gm-note">{text.checkedOnce}</p>
            )}
            <p className="gm-note">
              {fill(text.proposed, {
                model: match.model,
                date: ourDay(match.madeAt),
              })}
            </p>
            <Settle match={match} />
            <BothSides match={match} />
            <HowBuilt match={match} />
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
