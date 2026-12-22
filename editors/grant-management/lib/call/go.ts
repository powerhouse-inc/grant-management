/**
 * The two sequences that tie an application to one version of its call:
 * confirming our reading, and deciding go. Each reads the call again,
 * matches the application to it with `syncCall`, and only then sends the
 * person's own action. Each stops at the first refusal and says which step
 * refused, so the screen never reports a go that did not happen.
 *
 * Everything outside (the server, the reactor, the clock) comes in as
 * ports, so the order can be tested without either.
 */
import { changesSinceCheck, whatChanged } from "./changes.js";
import type { Change, ChangesSinceCheck } from "./changes.js";
import { mayDo } from "./stage-actions.js";
import { syncCallInput } from "./sync.js";
import type { SyncCallInput } from "./sync.js";
import type { ApplicationState, CallState } from "./types.js";

/** Null when the action applied. Otherwise the refusal, in plain words. */
export type Refusal = string | null;

export type GoPorts = {
  /** The call as the server holds it now. */
  readCall(): Promise<
    { ok: true; call: CallState } | { ok: false; message: string }
  >;
  syncCall(input: SyncCallInput): Promise<Refusal>;
  confirmReading(input: { callVersion: number; at: string }): Promise<Refusal>;
  decide(input: { go: boolean; reason: string; at: string }): Promise<Refusal>;
  requestRefresh(input: { at: string }): Promise<Refusal>;
  newId(): string;
  now(): string;
};

type Synced = Pick<
  ApplicationState,
  "stage" | "callVersion" | "cutOff" | "readingCheck" | "rows" | "judgements"
>;

/** `syncCall` works while considering or preparing, and after a no-go. Elsewhere the reducer refuses it. */
function canSync(application: Synced): boolean {
  return mayDo("SYNC_CALL", application.stage, {
    signedIn: false,
    listed: false,
    mayDecide: false,
  }).ok;
}

export type ConfirmResult =
  | { outcome: "DONE"; callVersion: number }
  | { outcome: "CALL_NOT_READ"; message: string }
  | { outcome: "SYNC_REFUSED"; message: string }
  /** The call moved on while the person was reading. Nothing was confirmed. */
  | { outcome: "CALL_CHANGED"; callVersion: number; changes: Change[] }
  | { outcome: "CONFIRM_REFUSED"; message: string };

/**
 * Confirms our reading of the call's current version.
 *
 * The application is matched to that version first. A check made ahead of
 * the match would be emptied by the next `syncCall`, and the go refused.
 *
 * @param shown the call as the person sees it. A person can't confirm a version they haven't seen.
 */
export async function confirmReading(
  ports: GoPorts,
  input: { application: Synced; shown: CallState },
): Promise<ConfirmResult> {
  const read = await ports.readCall();
  if (!read.ok) return { outcome: "CALL_NOT_READ", message: read.message };
  const fresh = read.call;

  if (canSync(input.application)) {
    const refused = await ports.syncCall(
      syncCallInput(fresh, input.application, {
        now: ports.now(),
        newId: () => ports.newId(),
      }),
    );
    if (refused !== null) return { outcome: "SYNC_REFUSED", message: refused };
  }

  if (fresh.version !== input.shown.version) {
    return {
      outcome: "CALL_CHANGED",
      callVersion: fresh.version,
      changes: whatChanged(input.shown, fresh),
    };
  }

  const refused = await ports.confirmReading({
    callVersion: fresh.version,
    at: ports.now(),
  });
  if (refused !== null) return { outcome: "CONFIRM_REFUSED", message: refused };
  return { outcome: "DONE", callVersion: fresh.version };
}

export type GoResult =
  | {
      outcome: "DONE";
      /** Set when the refresh asked for after the go was refused. */
      refreshRefused: Refusal;
    }
  | { outcome: "CALL_NOT_READ"; message: string }
  | { outcome: "SYNC_REFUSED"; message: string }
  /**
   * The call changed since the person checked our reading, so the reducer
   * refused the go. `message` is its refusal.
   */
  | ({
      outcome: "CALL_CHANGED";
      message: string;
      checkedVersion: number;
      callVersion: number;
    } & ChangesSinceCheck)
  | { outcome: "DECIDE_REFUSED"; message: string };

/**
 * Decides go: `syncCall`, then `decide`.
 *
 * The decision is always sent, and the reducer refuses it when the reading
 * check is not for the call's current version. The screen then shows what
 * changed. A no-go follows its call too, so a go after a no-go is decided on
 * the call as it is now.
 *
 * @param shown the call as the person sees it, when the screen has it
 */
export async function decideGo(
  ports: GoPorts,
  input: { application: Synced; shown: CallState | null; reason: string },
): Promise<GoResult> {
  const { application } = input;
  const read = await ports.readCall();
  if (!read.ok) return { outcome: "CALL_NOT_READ", message: read.message };
  const fresh = read.call;

  const synced = canSync(application);
  if (synced) {
    const refused = await ports.syncCall(
      syncCallInput(fresh, application, {
        now: ports.now(),
        newId: () => ports.newId(),
      }),
    );
    if (refused !== null) return { outcome: "SYNC_REFUSED", message: refused };
  }

  const refused = await ports.decide({
    go: true,
    reason: input.reason,
    at: ports.now(),
  });
  if (refused === null) {
    // The match was skipped, so the job brings the rows up to date.
    const refreshRefused = synced
      ? null
      : await ports.requestRefresh({ at: ports.now() });
    return { outcome: "DONE", refreshRefused };
  }

  // A rejection carries only its words, so the reason is read from the state.
  const checked = application.readingCheck ?? null;
  const moved =
    checked !== null &&
    (fresh.version !== checked.callVersion ||
      fresh.version !== application.callVersion);
  if (synced && moved) {
    return {
      outcome: "CALL_CHANGED",
      message: refused,
      checkedVersion: checked.callVersion,
      callVersion: fresh.version,
      ...changesSinceCheck({ shown: input.shown, fresh, checked }),
    };
  }
  return { outcome: "DECIDE_REFUSED", message: refused };
}
