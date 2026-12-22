/**
 * Where an item of the Now list leads: the screen that holds what the person
 * has to do. Pure, so a test can say for every kind where a tap ends.
 */
import {
  APPLICATION_TYPE,
  CALL_TYPE,
  COMPANY_TYPE,
  EVIDENCE_TYPE,
  SETTINGS_TYPE,
  SOURCE_TYPE,
} from "../../kit/now/needs-person.js";
import type { GrantsNowItem } from "../grants-types.js";
import {
  routeOfApplication,
  type ApplicationLike,
  type Route,
} from "../routes.js";

export type LeadsContext = {
  /** An application of the drive, to know its stage. */
  application(id: string): ApplicationLike | undefined;
  /** The company whose folder holds an evidence file. */
  companyOfEvidence(evidenceId: string): string | null;
};

const SETTINGS: Route = { screen: "settings" };

type CallRoute = Extract<Route, { screen: "call" }>;

function onCall(item: GrantsNowItem): CallRoute | null {
  return item.callId === null
    ? null
    : {
        screen: "call",
        callId: item.callId,
        applicationId: item.applicationId,
      };
}

/** The call, opened on its decision: where a decider says go or no-go. */
function toDecide(item: GrantsNowItem): CallRoute | null {
  const call = onCall(item);
  return call === null ? null : { ...call, focus: "decision" };
}

function onApplication(item: GrantsNowItem): Route | null {
  return item.applicationId === null
    ? null
    : { screen: "application", applicationId: item.applicationId };
}

/** The screen of a document, by its type. */
function onDocument(item: GrantsNowItem, context: LeadsContext): Route | null {
  const id = item.documentId;
  switch (item.documentType) {
    case APPLICATION_TYPE: {
      const known = id === null ? undefined : context.application(id);
      return known ? routeOfApplication(known) : onApplication(item);
    }
    case EVIDENCE_TYPE:
      return {
        screen: "company",
        companyId: id === null ? null : context.companyOfEvidence(id),
      };
    case COMPANY_TYPE:
      return { screen: "company", companyId: id };
    case CALL_TYPE:
      return id === null
        ? null
        : { screen: "call", callId: id, applicationId: item.applicationId };
    case SETTINGS_TYPE:
    case SOURCE_TYPE:
      return SETTINGS;
    default:
      return null;
  }
}

/** The route an item opens, or null when it has nowhere to go. */
export function leadsTo(
  item: GrantsNowItem,
  context: LeadsContext,
): Route | null {
  switch (item.kind) {
    case "FUNDER_REQUEST":
    case "PROPOSED_RESULT":
    case "REVIEW_STOPPED":
    case "DRAFT_STOPPED":
    case "WRITE_BACK_FAILED":
    case "CONTRACT_DATE_NEEDED":
    case "QUESTION":
      return onApplication(item);
    case "DECISION_OVERDUE":
    case "SUGGESTION":
      return toDecide(item) ?? onApplication(item);
    case "DEADLINE":
      // A decision is taken on the call. A closing deadline is met on the application.
      return item.what === "DECIDE_BY"
        ? (toDecide(item) ?? onApplication(item))
        : onApplication(item);
    case "MISSED_TO_EXPLAIN":
    case "EVIDENCE_EXPIRING":
    case "UNDO":
      return onDocument(item, context);
    case "READING_FAILED":
      return onCall(item);
    case "REQUEST_NOT_FINISHED":
      // Checking the conditions again is asked for on the call.
      if (item.what === "REFRESH" || item.what === "MATCH")
        return onCall(item) ?? onApplication(item);
      if (
        item.what === "DRAFT" ||
        item.what === "REVIEW" ||
        item.what === "WRITE_BACK"
      )
        return onApplication(item);
      return onDocument(item, context);
    case "SOURCE_FAILED":
    case "WATCH_NOT_RUN":
    case "ERASURE_NEEDED":
    case "AI_LIMIT_REACHED":
    case "AI_NOT_WORKING":
    case "JOBS_NOT_SET_UP":
    case "JOBS_OUT_OF_DATE":
      return SETTINGS;
  }
}
