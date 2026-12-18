/**
 * What a suggestion on Now shows besides why it fits: the call's next
 * deadline, the amount it offers, and, when the company said no to this
 * programme before, that reason first (feedback: saying no teaches it, and
 * last time's reason shows first when it returns). All of it is read from
 * the drive's records, so an older server needs nothing new.
 */
import { amountText } from "../calls/amounts.js";
import { callRow, pickCutOff } from "../../kit/index/call-row.js";
import type { IndexCallState, IndexCutOff } from "../../kit/index/call-row.js";
import type { EarlierApplication } from "../../kit/index/earlier.js";
import type { GrantsNowItem } from "../grants-types.js";
import type { WaitingCall } from "./waiting.js";

/** A call as Now holds it: what the requests need and what the index reads. */
export type NowCall = WaitingCall & IndexCallState;

export type SuggestionFacts = {
  /** The next cut-off, or the last when all have passed; null when none is given. */
  cutOff: IndexCutOff | null;
  rolling: boolean;
  /** "Up to €200,000" and the like; null when the call names no amount. */
  amount: string | null;
  /** The latest no-go this company gave a call of the same programme. */
  lastNo: { reason: string; at: string; callTitle: string | null } | null;
};

const programmeOf = (call: NowCall | undefined) =>
  call?.programme?.trim().toLowerCase() || null;

export function suggestionFacts(
  item: Pick<GrantsNowItem, "callId" | "applicationId" | "companyId">,
  calls: readonly NowCall[],
  applications: readonly EarlierApplication[],
  now: string,
): SuggestionFacts | null {
  const byId = new Map(calls.map((each) => [each.id, each]));
  const call = byId.get(item.callId ?? "");
  if (call === undefined) return null;
  const row = callRow(call);
  const programme = programmeOf(call);
  // The same call, or another call of the same programme.
  const related = (callId: string | null | undefined) => {
    const other = byId.get(callId ?? "");
    return (
      other !== undefined &&
      (other.id === call.id ||
        (programme !== null && programmeOf(other) === programme))
    );
  };
  let lastNo: SuggestionFacts["lastNo"] = null;
  for (const application of applications) {
    const decision = application.decision;
    if (
      application.id === item.applicationId ||
      application.companyId !== item.companyId ||
      decision == null ||
      decision.go ||
      decision.reason.trim() === "" ||
      !related(application.callId)
    )
      continue;
    if (lastNo === null || decision.at > lastNo.at) {
      lastNo = {
        reason: decision.reason,
        at: decision.at,
        callTitle: byId.get(application.callId ?? "")?.title ?? null,
      };
    }
  }
  return {
    cutOff: pickCutOff(row.cutOffs, { now })?.cutOff ?? null,
    rolling: row.rolling,
    amount: amountText(row),
    lastNo,
  };
}
