import { Fragment } from "react";
import {
  Hourglass,
  OctagonAlert,
  PencilLine,
  RotateCw,
  TriangleAlert,
} from "lucide-react";
import {
  blockedBy,
  minutesWaited,
  NOTHING_BLOCKS,
  type Blocking,
  type OpenRequest,
  type RequestKind,
} from "../../lib/call/requests.js";
import { fill, ourMoment } from "../../lib/call/text.js";
import { blockText } from "../../lib/now/wording.js";
import { Button, Callout } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";

const text = strings.call;

const RUNNING: Record<RequestKind, string> = {
  READING: text.requestReadingRunning,
  FETCH: text.requestFetchRunning,
  REFRESH: text.requestRefreshRunning,
  DRAFT: text.requestDraftRunning,
  MATCH: strings.match.checking,
  REVIEW: text.requestReviewRunning,
};

const NOT_FINISHED: Record<RequestKind, string> = {
  READING: text.requestReadingLate,
  FETCH: text.requestFetchLate,
  REFRESH: text.requestRefreshLate,
  DRAFT: text.requestDraftLate,
  MATCH: strings.match.late,
  REVIEW: text.requestReviewLate,
};

/**
 * What was asked of the server and has no answer yet, and always what comes
 * next. While a request runs it says how long that usually takes. When it
 * takes long it offers to ask again; when the server can't run it at all
 * (a missing workflow, a refused model) it says why and who fixes it. A
 * reading can always be replaced by entering the call by hand.
 */
export function RequestsBar({
  requests,
  busy,
  now,
  blocking = NOTHING_BLOCKS,
  readingStopped = false,
  onAgain,
  onByHand,
}: {
  requests: readonly OpenRequest[];
  busy: boolean;
  now: string;
  /** What can stop the jobs, from Now: no workflows, a missing or troubled one, a refused model, the AI limit. */
  blocking?: Blocking;
  /** The call isn't read and no reading runs: say why, when something blocks readings. */
  readingStopped?: boolean;
  /** Null for the kinds this screen can't ask for again. */
  onAgain: (kind: RequestKind) => (() => void) | null;
  /** Opens the call's details to enter them by hand. */
  onByHand?: () => void;
}) {
  const readingBlock = blockedBy("READING", blocking);
  // The call isn't read, no reading is asked for, and something stops readings.
  const stopped =
    readingStopped && !requests.some((request) => request.kind === "READING")
      ? readingBlock
      : null;
  if (requests.length === 0 && stopped === null) return null;

  const byHand = (kind: RequestKind) =>
    kind === "READING" && onByHand ? (
      <Button kind="quiet" disabled={busy} onClick={onByHand}>
        <PencilLine size={15} aria-hidden />
        {text.enterByHand}
      </Button>
    ) : null;
  const again = (kind: RequestKind) => {
    const ask = onAgain(kind);
    return ask ? (
      <Button disabled={busy} onClick={ask}>
        <RotateCw size={15} aria-hidden />
        {text.tryAgain}
      </Button>
    ) : null;
  };
  const actions = (...buttons: (React.ReactNode | null)[]) => {
    const shown = buttons.filter(Boolean);
    return shown.length > 0 ? (
      <div className="gm-actions">
        {shown.map((button, index) => (
          <Fragment key={index}>{button}</Fragment>
        ))}
      </div>
    ) : undefined;
  };

  return (
    <div className="gm-stack-sm">
      {stopped && (
        <Callout
          tone="red"
          role="alert"
          icon={<OctagonAlert size={18} aria-hidden />}
          title={text.readingBlockedTitle}
          action={actions(byHand("READING"))}
        >
          {blockText(stopped)} {text.requestByHandHint}
        </Callout>
      )}
      {requests.map((request) => {
        const block = blockedBy(request.kind, blocking);
        if (block) {
          return (
            <Callout
              key={request.kind}
              tone="red"
              role="alert"
              icon={<OctagonAlert size={18} aria-hidden />}
              title={text.requestBlocked[request.kind]}
              action={actions(byHand(request.kind))}
            >
              {blockText(block)}
              {request.kind === "READING" ? ` ${text.requestByHandHint}` : ""}
            </Callout>
          );
        }
        if (request.state === "RUNNING") {
          return (
            <Callout
              key={request.kind}
              tone="blue"
              role="status"
              icon={<Hourglass size={18} aria-hidden />}
              title={RUNNING[request.kind]}
            >
              {fill(text.requestAsked, { when: ourMoment(request.askedAt) })}{" "}
              {text.requestUsually[request.kind]}
              {request.waitsFor.length > 0
                ? ` ${fill(text.requestWaitsFor, { files: request.waitsFor.join(", ") })}`
                : ""}
            </Callout>
          );
        }
        const late = request.state === "NOT_FINISHED";
        const ask = again(request.kind);
        return (
          <Callout
            key={request.kind}
            tone="amber"
            role="status"
            icon={<TriangleAlert size={18} aria-hidden />}
            title={
              late ? NOT_FINISHED[request.kind] : text.requestSlow[request.kind]
            }
            action={actions(ask, byHand(request.kind))}
          >
            {late
              ? fill(text.requestLateBody, { when: ourMoment(request.askedAt) })
              : fill(text.requestSlowBody, {
                  minutes: String(minutesWaited(request.askedAt, now)),
                })}
            {request.waitsFor.length > 0
              ? ` ${fill(text.requestWaitsFor, { files: request.waitsFor.join(", ") })}`
              : ""}
            {ask === null && request.kind !== "MATCH"
              ? ` ${text.requestAgainElsewhere}`
              : ""}
          </Callout>
        );
      })}
    </div>
  );
}
