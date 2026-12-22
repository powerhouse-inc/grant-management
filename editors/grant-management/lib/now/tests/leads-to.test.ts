import { describe, expect, it } from "vitest";
import { leadsTo, type LeadsContext } from "../leads-to.js";
import { ALL_KINDS, item } from "./item.js";

const APPLICATION = "grant-management/application";

const context: LeadsContext = {
  application: (id) =>
    id === "app-considering"
      ? { id, callId: "call-1", stage: "CONSIDERING" }
      : id === "app-preparing"
        ? { id, callId: "call-1", stage: "PREPARING" }
        : undefined,
  companyOfEvidence: (id) => (id === "evidence-1" ? "company-1" : null),
};

const onCall = (applicationId: string | null = "app-1") => ({
  screen: "call",
  callId: "call-1",
  applicationId,
});
/** The call, opened on its decision. */
const toDecide = (applicationId: string | null = "app-1") => ({
  ...onCall(applicationId),
  focus: "decision",
});
const onApplication = (applicationId = "app-1") => ({
  screen: "application",
  applicationId,
});
const settings = { screen: "settings" };

describe("leadsTo", () => {
  it.each([
    "FUNDER_REQUEST",
    "PROPOSED_RESULT",
    "QUESTION",
    "REVIEW_STOPPED",
    "DRAFT_STOPPED",
    "CONTRACT_DATE_NEEDED",
  ] as const)("opens the application for %s", (kind) => {
    expect(
      leadsTo(
        item(kind, { applicationId: "app-1", callId: "call-1" }),
        context,
      ),
    ).toEqual(onApplication());
  });

  it.each(["DECISION_OVERDUE", "SUGGESTION"] as const)(
    "opens the call on its decision, with its application, for %s",
    (kind) => {
      expect(
        leadsTo(
          item(kind, { applicationId: "app-1", callId: "call-1" }),
          context,
        ),
      ).toEqual(toDecide());
    },
  );

  it("opens the application when a decision's call is unknown", () => {
    expect(
      leadsTo(item("DECISION_OVERDUE", { applicationId: "app-1" }), context),
    ).toEqual(onApplication());
  });

  it("opens the call for a decision that is due and the application for a closing call", () => {
    const base = { applicationId: "app-1", callId: "call-1" };
    expect(
      leadsTo(item("DEADLINE", { ...base, what: "DECIDE_BY" }), context),
    ).toEqual(toDecide());
    expect(
      leadsTo(item("DEADLINE", { ...base, what: "CUT_OFF" }), context),
    ).toEqual(onApplication());
  });

  it("opens a missed application where it stood", () => {
    expect(
      leadsTo(
        item("MISSED_TO_EXPLAIN", {
          documentId: "app-considering",
          documentType: APPLICATION,
          applicationId: "app-considering",
        }),
        context,
      ),
    ).toEqual(onCall("app-considering"));
    expect(
      leadsTo(
        item("MISSED_TO_EXPLAIN", {
          documentId: "app-unknown",
          documentType: APPLICATION,
          applicationId: "app-unknown",
        }),
        context,
      ),
    ).toEqual(onApplication("app-unknown"));
  });

  it("opens the company that holds an expiring file", () => {
    const expiring = (documentId: string) =>
      item("EVIDENCE_EXPIRING", {
        documentId,
        documentType: "grant-management/evidence",
      });
    expect(leadsTo(expiring("evidence-1"), context)).toEqual({
      screen: "company",
      companyId: "company-1",
    });
    expect(leadsTo(expiring("evidence-lost"), context)).toEqual({
      screen: "company",
      companyId: null,
    });
  });

  it("opens the screen of the document an undo was made on", () => {
    const undo = (documentType: string, documentId = "doc-1") =>
      item("UNDO", { documentType, documentId });
    expect(leadsTo(undo("grant-management/company"), context)).toEqual({
      screen: "company",
      companyId: "doc-1",
    });
    expect(leadsTo(undo("grant-management/call"), context)).toEqual({
      screen: "call",
      callId: "doc-1",
      applicationId: null,
    });
    expect(leadsTo(undo("grant-management/settings"), context)).toEqual(
      settings,
    );
    expect(leadsTo(undo("grant-management/source"), context)).toEqual(settings);
    expect(leadsTo(undo(APPLICATION, "app-preparing"), context)).toEqual(
      onApplication("app-preparing"),
    );
    expect(leadsTo(undo("something/else"), context)).toBeNull();
  });

  it("opens where a request that didn't finish can be asked again", () => {
    const base = { applicationId: "app-1", callId: "call-1" };
    const late = (what: string, more: object = {}) =>
      item("REQUEST_NOT_FINISHED", { what, ...more });
    expect(leadsTo(late("MATCH", base), context)).toEqual(onCall());
    expect(leadsTo(late("REFRESH", base), context)).toEqual(onCall());
    expect(leadsTo(late("DRAFT", base), context)).toEqual(onApplication());
    expect(leadsTo(late("REVIEW", base), context)).toEqual(onApplication());
    expect(
      leadsTo(
        late("READING", {
          documentId: "call-9",
          documentType: "grant-management/call",
        }),
        context,
      ),
    ).toEqual({ screen: "call", callId: "call-9", applicationId: null });
    expect(
      leadsTo(
        late("FILE_READING", {
          documentId: "evidence-1",
          documentType: "grant-management/evidence",
        }),
        context,
      ),
    ).toEqual({ screen: "company", companyId: "company-1" });
    expect(
      leadsTo(
        late("FACTS", {
          documentId: "company-1",
          documentType: "grant-management/company",
        }),
        context,
      ),
    ).toEqual({ screen: "company", companyId: "company-1" });
  });

  it.each([
    "SOURCE_FAILED",
    "WATCH_NOT_RUN",
    "AI_LIMIT_REACHED",
    "ERASURE_NEEDED",
  ] as const)("opens Settings for %s", (kind) => {
    expect(leadsTo(item(kind), context)).toEqual(settings);
  });

  it("leads somewhere for every kind once its ids are known", () => {
    for (const kind of ALL_KINDS) {
      const route = leadsTo(
        item(kind, {
          applicationId: "app-preparing",
          callId: "call-1",
          documentId: "app-preparing",
          documentType: APPLICATION,
        }),
        context,
      );
      expect(route, kind).not.toBeNull();
    }
  });

  it("has nowhere to lead without an id", () => {
    expect(leadsTo(item("QUESTION"), context)).toBeNull();
    expect(leadsTo(item("SUGGESTION"), context)).toBeNull();
    expect(
      leadsTo(item("UNDO", { documentType: "grant-management/call" }), context),
    ).toBeNull();
  });
});
