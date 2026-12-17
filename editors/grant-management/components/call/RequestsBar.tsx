import { Hourglass, RotateCw, TriangleAlert } from "lucide-react";
import type { OpenRequest, RequestKind } from "../../lib/call/requests.js";
import { fill, ourMoment } from "../../lib/call/text.js";
import { Button, Callout } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";

const text = strings.call;

const RUNNING: Record<RequestKind, string> = {
  READING: text.requestReadingRunning,
  FETCH: text.requestFetchRunning,
  REFRESH: text.requestRefreshRunning,
  DRAFT: text.requestDraftRunning,
  REVIEW: text.requestReviewRunning,
};

const NOT_FINISHED: Record<RequestKind, string> = {
  READING: text.requestReadingLate,
  FETCH: text.requestFetchLate,
  REFRESH: text.requestRefreshLate,
  DRAFT: text.requestDraftLate,
  REVIEW: text.requestReviewLate,
};

/**
 * What was asked of the server and has no answer yet. After an hour a
 * request counts as not finished, and the person can ask again.
 */
export function RequestsBar({
  requests,
  busy,
  onAgain,
}: {
  requests: readonly OpenRequest[];
  busy: boolean;
  /** Null for the kinds this screen can't ask for again. */
  onAgain: (kind: RequestKind) => (() => void) | null;
}) {
  if (requests.length === 0) return null;
  return (
    <div className="gm-stack-sm">
      {requests.map((request) => {
        const late = request.state === "NOT_FINISHED";
        const again = late ? onAgain(request.kind) : null;
        return (
          <Callout
            key={request.kind}
            tone={late ? "amber" : "blue"}
            role="status"
            icon={
              late ? (
                <TriangleAlert size={18} aria-hidden />
              ) : (
                <Hourglass size={18} aria-hidden />
              )
            }
            title={late ? NOT_FINISHED[request.kind] : RUNNING[request.kind]}
            action={
              again ? (
                <Button disabled={busy} onClick={again}>
                  <RotateCw size={15} aria-hidden />
                  {text.tryAgain}
                </Button>
              ) : undefined
            }
          >
            {fill(text.requestAsked, { when: ourMoment(request.askedAt) })}
            {request.waitsFor.length > 0
              ? ` ${fill(text.requestWaitsFor, { files: request.waitsFor.join(", ") })}`
              : ""}
            {late && again === null ? ` ${text.requestAgainElsewhere}` : ""}
          </Callout>
        );
      })}
    </div>
  );
}
