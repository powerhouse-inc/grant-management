import { describe, expect, it } from "vitest";
import { ALICE, BOB, CAROL } from "../../../../tests/support/signed.js";
import {
  CallAlreadySet,
  DeadlinePassed,
  NobodyMayDecide,
  NotAllowed,
  WrongStage,
} from "../errors.js";
import {
  actions,
  alice,
  at,
  bob,
  carol,
  considering,
  cutOff,
  job,
  missed,
  noGo,
  people,
  preparing,
  ready,
  refused,
  rowOf,
  run,
  started,
  submitted,
  utils,
} from "./fixtures.js";

const call = {
  callId: "call-1",
  companyId: "company-1",
  role: "ALONE" as const,
};

describe("Grant Application v1 setup: setCall", () => {
  it("ties the application to its call and copies the people", () => {
    const state = started("LEAD").state.global;
    expect(state.callId).toBe("call-1");
    expect(state.companyId).toBe("company-1");
    expect(state.role).toBe("LEAD");
    expect(state.people).toStrictEqual(people);
    expect(state.suggestion).toBeNull();
    expect(state.cutOff).toStrictEqual(cutOff);
    expect(state.decideBy).toBe(at(1));
    expect(state.decideByChosen).toBe(false);
    expect(state.stage).toBe("CONSIDERING");
    expect(state.aiRule).toBe("NOT_STATED");
  });

  it("is open to anyone, keeps a job's suggestion, and leaves the deadline empty when none is given", () => {
    const suggestion = { on: at(1), because: "It fits our product." };
    const document = run(
      utils.createDocument(),
      carol(actions.setCall({ ...call, people, suggestion })),
    );
    expect(document.state.global.suggestion).toStrictEqual(suggestion);
    expect(document.state.global.cutOff).toBeNull();
    expect(document.state.global.decideBy).toBeNull();
  });

  it("works once", () => {
    refused(
      started(),
      job(actions.setCall({ ...call, people })),
      CallAlreadySet,
    );
  });

  it("needs someone who may decide", () => {
    const nobody = [{ address: BOB, name: "Bob", mayDecide: false }];
    refused(
      utils.createDocument(),
      actions.setCall({ ...call, people: nobody }),
      NobodyMayDecide,
    );
    refused(
      utils.createDocument(),
      actions.setCall({ ...call, people: [] }),
      NobodyMayDecide,
    );
  });

  it("keeps the first entry of an address given twice", () => {
    const twice = [
      { address: BOB, name: "Bob", mayDecide: false },
      {
        address: BOB.toUpperCase().replace("0X", "0x"),
        name: "Bob again",
        mayDecide: true,
      },
    ];
    refused(
      utils.createDocument(),
      actions.setCall({ ...call, people: twice }),
      NobodyMayDecide,
    );
    const document = run(
      utils.createDocument(),
      actions.setCall({ ...call, people: [...people, ...twice] }),
    );
    expect(document.state.global.people).toStrictEqual(people);
  });
});

describe("Grant Application v1 setup: setPeople", () => {
  const next = [
    { address: BOB, name: "Bob", mayDecide: true },
    { address: CAROL, name: "Carol", mayDecide: false },
  ];

  it("lets a decider replace the list, in a closed application too", () => {
    for (const document of [started(), noGo()]) {
      const changed = run(document, alice(actions.setPeople({ people: next })));
      expect(changed.state.global.people).toStrictEqual(next);
    }
  });

  it("makes the new list count at once", () => {
    const changed = run(started(), alice(actions.setPeople({ people: next })));
    refused(changed, alice(actions.setPeople({ people })), NotAllowed);
    run(changed, bob(actions.setPeople({ people })));
  });

  it("refuses a list without a decider, and a person who may not decide", () => {
    const nobody = [{ address: ALICE, name: "Alice", mayDecide: false }];
    refused(
      started(),
      alice(actions.setPeople({ people: nobody })),
      NobodyMayDecide,
    );
    refused(started(), bob(actions.setPeople({ people: next })), NotAllowed);
  });
});

const judged = (id: string, conditionId: string) =>
  bob(
    actions.judgeCondition({
      id,
      conditionId,
      outcome: "NOT_KNOWN",
      why: "No record.",
      sources: [],
    }),
  );

const leadItem = bob(
  actions.setExtraItem({
    id: "lead-1",
    from: "LEAD",
    text: "A short company profile.",
    kind: "ANSWER",
    mandatory: true,
    rowId: "row-lead-1",
  }),
);

describe("Grant Application v1 setup: setApplicant", () => {
  it("removes every judgement when the company changes, and keeps them otherwise", () => {
    const document = run(considering(), judged("j-1", "c1"));
    const sameCompany = run(
      document,
      bob(actions.setApplicant({ companyId: "company-1", role: "LEAD" })),
    );
    expect(sameCompany.state.global.judgements).toHaveLength(1);
    expect(sameCompany.state.global.role).toBe("LEAD");
    expect(rowOf(sameCompany, "row-r1").state).toBe("OPEN");

    const otherCompany = run(
      document,
      bob(actions.setApplicant({ companyId: "company-2", role: "ALONE" })),
    );
    expect(otherCompany.state.global.judgements).toStrictEqual([]);
    expect(otherCompany.state.global.companyId).toBe("company-2");
  });

  it("keeps the lead's name only for a partner", () => {
    const partner = run(
      considering(),
      bob(
        actions.setApplicant({
          companyId: "company-1",
          role: "PARTNER",
          leadName: "Lead Ltd",
        }),
      ),
    );
    expect(partner.state.global.leadName).toBe("Lead Ltd");
    const unnamed = run(
      considering(),
      bob(actions.setApplicant({ companyId: "company-1", role: "PARTNER" })),
    );
    expect(unnamed.state.global.leadName).toBeNull();
    const alone = run(
      partner,
      bob(
        actions.setApplicant({
          companyId: "company-1",
          role: "ALONE",
          leadName: "Lead Ltd",
        }),
      ),
    );
    expect(alone.state.global.leadName).toBeNull();
  });

  it("swaps the call's rows and the lead's rows when changing to or from partner", () => {
    const checked = run(
      ready(),
      bob(actions.setApplicant({ companyId: "company-1", role: "PARTNER" })),
    );
    expect(rowOf(checked, "row-r1").state).toBe("NOT_NEEDED");
    expect(rowOf(checked, "row-r2").state).toBe("NOT_NEEDED");
    expect(checked.state.global.checkedAt).toBeNull();
    expect(checked.state.global.packages[0].outdated).toBe(true);

    const withLeadRow = run(checked, leadItem);
    expect(rowOf(withLeadRow, "row-lead-1").state).toBe("OPEN");

    const alone = run(
      withLeadRow,
      bob(actions.setApplicant({ companyId: "company-1", role: "ALONE" })),
    );
    expect(rowOf(alone, "row-r1").state).toBe("OPEN");
    expect(rowOf(alone, "row-r1").statements).toHaveLength(1);
    expect(rowOf(alone, "row-r2").state).toBe("OPEN");
    expect(rowOf(alone, "row-lead-1").state).toBe("NOT_NEEDED");

    const partnerAgain = run(
      alone,
      bob(actions.setApplicant({ companyId: "company-1", role: "PARTNER" })),
    );
    expect(rowOf(partnerAgain, "row-r1").state).toBe("NOT_NEEDED");
    expect(rowOf(partnerAgain, "row-lead-1").state).toBe("OPEN");
  });

  it("leaves a funder's row alone", () => {
    const document = run(
      submitted(),
      bob(
        actions.setExtraItem({
          id: "funder-1",
          from: "FUNDER",
          text: "A bank statement.",
          kind: "DOCUMENT",
          mandatory: false,
          rowId: "row-funder-1",
        }),
      ),
      alice(actions.undoSubmission()),
      bob(actions.skipRow({ rowId: "row-funder-1" })),
      bob(actions.setApplicant({ companyId: "company-1", role: "PARTNER" })),
    );
    expect(rowOf(document, "row-funder-1").state).toBe("NOT_NEEDED");
    expect(rowOf(document, "row-r1").state).toBe("NOT_NEEDED");
  });

  it("is refused outside considering and preparing", () => {
    const change = bob(
      actions.setApplicant({ companyId: "company-2", role: "PARTNER" }),
    );
    for (const document of [noGo(), missed(), submitted()]) {
      refused(document, change, WrongStage);
    }
  });
});

describe("Grant Application v1 setup: setDecideBy", () => {
  it("records the chosen date and the deadline to aim for", () => {
    const later = { ...cutOff, dateId: "date-2", at: at(28) };
    const document = run(
      considering(),
      bob(actions.setDecideBy({ cutOff: later, decideBy: at(25) })),
    );
    expect(document.state.global.cutOff).toStrictEqual(later);
    expect(document.state.global.decideBy).toBe(at(25));
    expect(document.state.global.decideByChosen).toBe(true);

    const sameDeadline = run(
      preparing(),
      bob(actions.setDecideBy({ decideBy: at(20) })),
    );
    expect(sameDeadline.state.global.cutOff).toStrictEqual(cutOff);
    expect(sameDeadline.state.global.decideBy).toBe(at(20));
  });

  it("accepts any date when the call has no deadline", () => {
    const rolling = run(
      utils.createDocument(),
      job(actions.setCall({ ...call, people })),
      bob(actions.setDecideBy({ decideBy: at(31) })),
    );
    expect(rolling.state.global.cutOff).toBeNull();
    expect(rolling.state.global.decideBy).toBe(at(31));
  });

  it("refuses a decision due after the deadline", () => {
    refused(
      considering(),
      bob(actions.setDecideBy({ decideBy: at(20, 13) })),
      DeadlinePassed,
    );
    refused(
      considering(),
      bob(
        actions.setDecideBy({
          cutOff: { ...cutOff, at: at(10) },
          decideBy: at(11),
        }),
      ),
      DeadlinePassed,
    );
  });

  it("reopens a missed application only with a later deadline", () => {
    refused(
      missed(),
      bob(actions.setDecideBy({ decideBy: at(19) })),
      DeadlinePassed,
    );
    refused(
      missed(),
      bob(actions.setDecideBy({ cutOff, decideBy: at(19) })),
      DeadlinePassed,
    );
    refused(
      missed(),
      bob(
        actions.setDecideBy({
          cutOff: { ...cutOff, at: at(19) },
          decideBy: at(18),
        }),
      ),
      DeadlinePassed,
    );
    const reopened = run(
      missed(),
      bob(
        actions.setDecideBy({
          cutOff: { ...cutOff, dateId: "date-2", at: at(28) },
          decideBy: at(24),
        }),
      ),
    );
    expect(reopened.state.global.stage).toBe("CONSIDERING");
    expect(reopened.state.global.closedOn).toBeNull();
    expect(reopened.state.global.cutOff?.at).toBe(at(28));
  });

  it("empties the go and the missed reason when it reopens a missed application", () => {
    const missedAfterGo = run(
      missed(preparing()),
      bob(actions.explainMissed({ why: "Nobody had time." })),
    );
    expect(missedAfterGo.state.global.decision?.go).toBe(true);
    const reopen = actions.setDecideBy({
      cutOff: { ...cutOff, dateId: "date-2", at: at(28) },
      decideBy: at(24),
    });
    refused(missedAfterGo, reopen, NotAllowed);
    refused(missedAfterGo, job(reopen), NotAllowed);
    refused(missedAfterGo, carol(reopen), NotAllowed);
    const reopened = run(missedAfterGo, bob(reopen));
    expect(reopened.state.global.stage).toBe("CONSIDERING");
    expect(reopened.state.global.decision).toBeNull();
    expect(reopened.state.global.missedWhy).toBeNull();
    const goAgain = run(
      reopened,
      alice(actions.decide({ go: true, reason: "Still a fit.", at: at(22) })),
    );
    expect(goAgain.state.global.stage).toBe("PREPARING");
    expect(goAgain.state.global.decision?.reason).toBe("Still a fit.");
  });

  it("keeps the decision when the date changes without reopening", () => {
    const document = run(
      preparing(),
      bob(actions.setDecideBy({ decideBy: at(4) })),
    );
    expect(document.state.global.decision?.go).toBe(true);
  });

  it("reopens an application missed without a deadline once it has one", () => {
    const document = run(
      utils.createDocument(),
      job(actions.setCall({ ...call, people })),
      job(actions.markMissed({ at: at(21) })),
      bob(actions.setDecideBy({ cutOff, decideBy: at(15) })),
    );
    expect(document.state.global.stage).toBe("CONSIDERING");
  });

  it("is refused once the application is decided against or submitted", () => {
    const choose = bob(actions.setDecideBy({ decideBy: at(5) }));
    refused(noGo(), choose, WrongStage);
    refused(submitted(), choose, WrongStage);
  });
});

describe("Grant Application v1 setup: setAiRule", () => {
  it("lets anyone, and any job, ban AI", () => {
    for (const ban of [
      actions.setAiRule({ rule: "BANNED" }),
      job(actions.setAiRule({ rule: "BANNED" })),
      carol(actions.setAiRule({ rule: "BANNED" })),
      bob(actions.setAiRule({ rule: "BANNED" })),
    ]) {
      expect(run(started(), ban).state.global.aiRule).toBe("BANNED");
    }
    const beforeTheCall = run(
      utils.createDocument(),
      actions.setAiRule({ rule: "BANNED" }),
    );
    expect(beforeTheCall.state.global.aiRule).toBe("BANNED");
  });

  it("needs a decider for any other rule, a ban's removal included", () => {
    const banned = run(started(), job(actions.setAiRule({ rule: "BANNED" })));
    for (const rule of ["ALLOWED", "DISCLOSE", "NOT_STATED"] as const) {
      const loosen = actions.setAiRule({ rule });
      for (const document of [started(), banned]) {
        refused(document, loosen, NotAllowed);
        refused(document, job(loosen), NotAllowed);
        refused(document, bob(loosen), NotAllowed);
        expect(run(document, alice(loosen)).state.global.aiRule).toBe(rule);
      }
    }
  });
});
