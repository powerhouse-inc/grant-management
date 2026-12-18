import { describe, expect, it } from "vitest";
import type { ApplicationState } from "../types.js";
import {
  AI_EDITED_MARK,
  AI_MARK,
  chosenParts,
  partKey,
  partSubject,
  prepareWriteBack,
  recheckWriteBack,
  writeBackContent,
  type WriteBackInput,
} from "../write-back.js";
import {
  approvalInput,
  leftOutBefore,
  mayApproveAgain,
  writeBackStatus,
} from "../write-back-status.js";
import {
  aCall,
  anApplication,
  evidence,
  requirement,
  row,
  statement,
} from "./fixtures.js";

const DECIDED_ON = "2026-11-20T00:00:00.000Z";

const result = (
  changes: Partial<NonNullable<ApplicationState["result"]>> = {},
): NonNullable<ApplicationState["result"]> => ({
  funded: true,
  reason: null,
  decidedOn: DECIDED_ON,
  amount: 60_000,
  total: null,
  points: [
    { id: "p-1", criterionId: "crit-1", points: 30, comment: "A clear plan." },
    { id: "p-2", criterionId: "crit-2", points: 22, comment: null },
  ],
  letterId: null,
  by: "0x00000000000000000000000000000000000000d1",
  ...changes,
});

const call = aCall({
  requirements: [
    requirement("req-1", { number: "1.1", text: "Describe the pilot line." }),
    requirement("req-2", { number: "2", text: "The budget.", kind: "BUDGET" }),
  ],
  criteria: [
    {
      id: "crit-1",
      number: "A",
      name: "Excellence",
      maxPoints: 40,
      gone: false,
    },
    { id: "crit-2", number: "B", name: "Impact", maxPoints: 30, gone: false },
  ],
});

const decided = (changes: Partial<ApplicationState> = {}) =>
  anApplication({
    stage: "DECIDED",
    brief: {
      name: "Quiet Press",
      problem: "Small makers waste offcuts.",
      work: "A pilot line that reuses offcuts.",
      result: "A third less waste.",
      months: 18,
      cost: 80_000,
      copiedFrom: null,
      confirmedBy: "0x00000000000000000000000000000000000000a2",
    },
    rows: [
      row("1", {
        askedById: "req-1",
        state: "CONFIRMED",
        statements: [
          statement("s-1", "Our line presses offcuts into panels.", {
            madeBy: "MODEL",
          }),
          statement("s-2", "It runs in our Riverside workshop.", {
            madeBy: "MODEL",
            edited: true,
          }),
          statement("s-3", "We have run it for a year."),
        ],
        evidenceIds: ["ev-open", "ev-confidential", "ev-personal", "ev-cv"],
      }),
      row("2", {
        askedById: "req-2",
        state: "CONFIRMED",
        statements: [statement("s-4", "Staff costs are 40,000 euros.")],
      }),
      row("3", {
        askedById: "req-1",
        state: "DRAFTED",
        statements: [
          statement("s-5", "Not confirmed yet.", { madeBy: "MODEL" }),
        ],
      }),
      row("4", {
        askedById: "req-1",
        state: "CONFIRMED",
        evidenceIds: ["ev-open"],
      }),
    ],
    extraItems: [
      {
        id: "extra-1",
        from: "FUNDER",
        text: "Confirm the site address.",
        kind: "ANSWER",
        mandatory: true,
        limit: null,
        limitUnit: null,
        dueAt: null,
      },
    ],
    budget: [
      {
        id: "line-1",
        category: "Staff",
        description: "Two engineers",
        amount: 40_000,
        eligible: true,
      },
    ],
    result: result(),
    lessons: [
      {
        id: "lesson-1",
        text: "Show the waste figures early.",
        requirementId: "req-1",
        criterionId: null,
      },
      {
        id: "lesson-2",
        text: "Impact needs numbers.",
        requirementId: null,
        criterionId: "crit-2",
      },
    ],
    ...changes,
  });

const files = [
  {
    id: "ev-open",
    ...evidence("ev-open", {
      title: "Register extract",
      confidential: false,
      kind: "REGISTER_EXTRACT",
    }).state,
  },
  {
    id: "ev-confidential",
    ...evidence("ev-confidential", {
      title: "Annual accounts 2025",
      confidential: true,
    }).state,
  },
  {
    id: "ev-personal",
    ...evidence("ev-personal", {
      title: "Signed contract of Ana Example",
      confidential: false,
      personal: true,
    }).state,
  },
  {
    id: "ev-cv",
    ...evidence("ev-cv", {
      title: "CV of Ana Example",
      confidential: false,
      kind: "CV",
    }).state,
  },
];

const input = (changes: Partial<WriteBackInput> = {}): WriteBackInput => ({
  applicationId: "application-1",
  application: decided(),
  call,
  companyName: "Quiet Press Works",
  evidence: files,
  keptFromModels: [],
  ...changes,
});

const prepared = (changes: Partial<WriteBackInput> = {}) => {
  const draft = prepareWriteBack(input(changes));
  if (draft === null) throw new Error("Nothing prepared");
  return draft;
};

const part = (kind: string, fromId: string | null = null) =>
  prepared().parts.find((each) => partKey(each) === `${kind}:${fromId ?? ""}`);

describe("what a part is about", () => {
  it("is nothing more for the brief and the decision, which are one of a kind", () => {
    expect(partSubject(part("BRIEF")!)).toBeNull();
    expect(partSubject(part("DECISION")!)).toBeNull();
  });

  it("is the item an answer gives", () => {
    const answer = prepared().parts.find((each) => each.kind === "ROW")!;
    expect(partSubject(answer)).toBe(answer.heading);
  });

  it("is the item or criterion a lesson is about, without saying lesson twice", () => {
    expect(partSubject(part("LESSON", "lesson-1")!)).toBe(
      "1.1 Describe the pilot line.",
    );
    expect(partSubject(part("LESSON", "lesson-2")!)).toBe("B Impact");
  });

  it("is a general lesson's first words", () => {
    const general = {
      kind: "LESSON" as const,
      heading: "Lesson",
      text: "Gather the signed forms first: on this call the slowest file, not the writing, decides when the application is complete, and partners sign late.",
    };
    expect(partSubject(general)).toBe(
      "Gather the signed forms first: on this call the slowest file, not the writing, decides…",
    );
    expect(partSubject({ ...general, text: "Ask early." })).toBe("Ask early.");
  });

  it("keeps a heading it doesn't know as it is", () => {
    expect(
      partSubject({ kind: "LESSON", heading: "Older heading", text: "x" }),
    ).toBe("Older heading");
  });
});

describe("what a decided application gives back", () => {
  it("prepares nothing before the result", () => {
    expect(
      prepareWriteBack(input({ application: decided({ result: null }) })),
    ).toBeNull();
  });

  it("names the call, funder, company, outcome and day in the title and header", () => {
    const draft = prepared();
    expect(draft.title).toBe(
      "Grant application: Pilot lines for small makers by Quiet Press Works, funded, 52 points, decided 20 Nov 2026",
    );
    expect(draft.header.split("\n")).toEqual([
      "Call: Pilot lines for small makers",
      "Funder: Harbour Innovation Fund",
      "Applicant: Quiet Press Works",
      "Outcome: funded, 52 points",
      "Decided on: 20 Nov 2026",
      `Given back by Grant Management after the funder's decision, as a person approved it. Text marked ${AI_MARK} was written by an AI model.`,
    ]);
    const refused = prepared({
      application: decided({
        result: result({
          funded: false,
          reason: "BELOW_THRESHOLD",
          total: 48.5,
        }),
      }),
    });
    expect(refused.title).toContain(
      "not funded (below the threshold), 48.5 points",
    );
  });

  it("shortens a long call name at a word, and always keeps the outcome and the day", () => {
    const long =
      "Public call for grants to develop and produce strategic technologies for Europe in small and medium companies of the coastal region";
    const draft = prepared({
      call: { ...call, title: long },
      companyName: "Quiet Press Works",
    });
    expect(draft.title).toBe(
      "Grant application: Public call for grants to develop and produce strategic technologies for Europe in small and… by Quiet Press Works, funded, 52 points, decided 20 Nov 2026",
    );
    // The header keeps the call's whole name.
    expect(draft.header).toContain(`Call: ${long}`);
  });

  it("gives the confirmed brief without its cost", () => {
    expect(part("BRIEF")).toStrictEqual({
      kind: "BRIEF",
      fromId: null,
      heading: "Project brief",
      text: "Name: Quiet Press\nThe problem: Small makers waste offcuts.\nThe work: A pilot line that reuses offcuts.\nThe result: A third less waste.\nMonths: 18",
      byAi: false,
    });
    expect(part("BRIEF")?.text).not.toContain("80");
    const unconfirmed = decided();
    unconfirmed.brief = { ...unconfirmed.brief!, confirmedBy: null };
    expect(
      prepared({ application: unconfirmed }).parts.some(
        (each) => each.kind === "BRIEF",
      ),
    ).toBe(false);
  });

  it("gives a confirmed row's statements, marks what AI wrote, and names only open files", () => {
    const given = part("ROW", "1");
    expect(given?.heading).toBe("1.1 Describe the pilot line.");
    expect(given?.byAi).toBe(true);
    expect(given?.text).toBe(
      [
        `${AI_MARK} Our line presses offcuts into panels.`,
        `${AI_EDITED_MARK} It runs in our Riverside workshop.`,
        "We have run it for a year.",
        "Files: Register extract",
      ].join("\n\n"),
    );
    for (const secret of ["Annual accounts", "Ana Example", "CV"]) {
      expect(given?.text).not.toContain(secret);
    }
  });

  it("never gives a budget row, an unconfirmed row or a row with no words", () => {
    const draft = prepared();
    const rows = draft.parts.filter((each) => each.kind === "ROW");
    expect(rows.map((each) => each.fromId)).toEqual(["1"]);
    expect(draft.withheld).toContainEqual({
      kind: "ROW",
      fromId: "2",
      why: "BUDGET",
    });
    expect(writeBackContent(draft)).not.toContain("40,000");
    expect(writeBackContent(draft)).not.toContain("Two engineers");
  });

  it("leaves out a row whose item it can't name, since it might be the budget", () => {
    const draft = prepared({ call: null });
    expect(draft.parts.some((each) => each.kind === "ROW")).toBe(false);
    expect(draft.withheld).toContainEqual({
      kind: "ROW",
      fromId: "1",
      why: "UNKNOWN_ITEM",
    });
  });

  it("names the item an extra item asked for", () => {
    const application = decided();
    application.rows.push(
      row("5", {
        askedById: "extra-1",
        state: "CONFIRMED",
        statements: [statement("s-6", "The site is in Riverside.")],
      }),
    );
    expect(
      prepared({ application }).parts.find((each) => each.fromId === "5")
        ?.heading,
    ).toBe("Asked by the funder: Confirm the site address.");
  });

  it("gives the decision with its points per criterion and the day, never the amount", () => {
    expect(part("DECISION")?.text).toBe(
      [
        "Funded.",
        "Points: 52 in total.",
        "- A Excellence: 30 of 40. A clear plan.",
        "- B Impact: 22 of 30",
        "Decided on 20 Nov 2026.",
      ].join("\n"),
    );
    expect(part("DECISION")?.text).not.toContain("60");
    const refused = prepared({
      application: decided({
        result: result({ funded: false, reason: "OUT_OF_MONEY", points: [] }),
      }),
    });
    expect(refused.parts.find((each) => each.kind === "DECISION")?.text).toBe(
      "Not funded: the funder ran out of money.\nDecided on 20 Nov 2026.",
    );
  });

  it("gives each lesson with what it is about", () => {
    expect(part("LESSON", "lesson-1")).toMatchObject({
      heading: "Lesson about 1.1 Describe the pilot line.",
      text: "Show the waste figures early.",
      byAi: false,
    });
    expect(part("LESSON", "lesson-2")?.heading).toBe("Lesson about B Impact");
  });

  it("writes the day in words, the same day in the title, header and decision", () => {
    const draft = prepared();
    const days = [draft.title, draft.header, part("DECISION")?.text ?? ""]
      .join("\n")
      .match(/\d{1,2} [A-Z][a-z]{2} \d{4}/g);
    expect(days).toEqual(["20 Nov 2026", "20 Nov 2026", "20 Nov 2026"]);
    expect(writeBackContent(draft)).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });

  it("leaves out a part that quotes text kept from models", () => {
    const keptFromModels = [
      {
        id: "kept-1",
        text: "Small makers waste offcuts in every workshop we visited",
      },
      { id: "kept-2", text: "Show the waste figures early." },
    ];
    const draft = prepared({ keptFromModels });
    expect(
      draft.parts.some(
        (each) => each.kind === "LESSON" && each.fromId === "lesson-1",
      ),
    ).toBe(false);
    expect(draft.withheld).toContainEqual({
      kind: "LESSON",
      fromId: "lesson-1",
      why: "KEPT_TEXT",
    });
    expect(draft.blocked).toBeNull();
  });

  it("gives nothing when the application is kept from models, or its header quotes kept text", () => {
    const kept = prepared({
      keptFromModels: [{ id: "kept-1", documentId: "application-1" }],
    });
    expect(kept.blocked).toBe("KEPT_DOCUMENT");
    expect(kept.parts).toEqual([]);
    const header = prepared({
      keptFromModels: [{ id: "kept-2", text: "Pilot lines for small makers" }],
    });
    expect(header.blocked).toBe("KEPT_TEXT");
    expect(header.parts).toEqual([]);
  });

  it("doesn't name a file a person kept from models", () => {
    const draft = prepared({
      keptFromModels: [{ id: "kept-1", documentId: "ev-open" }],
    });
    expect(draft.parts.find((each) => each.fromId === "1")?.text).not.toContain(
      "Files:",
    );
  });

  it("keeps home a row whose words rest on a private, unlabelled or kept file", () => {
    const resting = (documentId: string | null) =>
      decided({
        rows: [
          row("1", {
            askedById: "req-1",
            state: "CONFIRMED",
            statements: [
              statement("s-1", "Revenue grew by a third.", {
                sources: [
                  {
                    kind: documentId === null ? "VAULT" : "EVIDENCE",
                    documentId: documentId ?? "note-1",
                    fileId: null,
                    url: null,
                    quote: null,
                    page: null,
                    seenAt: DECIDED_ON,
                  },
                ],
              }),
            ],
          }),
        ],
      });
    const unlabelled = {
      id: "ev-unlabelled",
      ...evidence("ev-unlabelled", { kind: null }).state,
    };
    for (const id of [
      "ev-confidential",
      "ev-personal",
      "ev-cv",
      "ev-unlabelled",
      "ev-missing",
    ]) {
      const draft = prepared({
        application: resting(id),
        evidence: [...files, unlabelled],
      });
      expect([id, draft.parts.some((each) => each.kind === "ROW")]).toEqual([
        id,
        false,
      ]);
      expect(draft.withheld).toEqual([
        { kind: "ROW", fromId: "1", why: "PRIVATE_SOURCE" },
      ]);
    }
    // A file a person kept from models, though open, and a kept vault note.
    expect(
      prepared({
        application: resting("ev-open"),
        keptFromModels: [{ id: "kept-1", documentId: "ev-open" }],
      }).withheld,
    ).toEqual([{ kind: "ROW", fromId: "1", why: "PRIVATE_SOURCE" }]);
    expect(
      prepared({
        application: resting(null),
        keptFromModels: [{ id: "kept-1", documentId: "note-1" }],
      }).withheld,
    ).toEqual([{ kind: "ROW", fromId: "1", why: "PRIVATE_SOURCE" }]);
    // An open file and a vault note may be relied on.
    expect(prepared({ application: resting("ev-open") }).withheld).toEqual([]);
    expect(prepared({ application: resting(null) }).withheld).toEqual([]);
  });

  it("sends the header, then each part under its heading", () => {
    const draft = prepared();
    const content = writeBackContent({
      header: draft.header,
      parts: chosenParts(draft.parts, new Set(["DECISION:"])),
    });
    expect(
      content.startsWith(
        `${draft.header}\n\n## Project brief\n\nName: Quiet Press`,
      ),
    ).toBe(true);
    expect(content).not.toContain("## The funder's decision");
    expect(content).toContain(
      "## Lesson about B Impact\n\nImpact needs numbers.",
    );
  });
});

describe("checking an approved write-back again before it is sent", () => {
  const approved = () => {
    const draft = prepared();
    return { title: draft.title, header: draft.header, parts: draft.parts };
  };

  it("passes what is still exactly what may go", () => {
    expect(recheckWriteBack(approved(), prepared(), [])).toBeNull();
  });

  it("stops a part that changed since, such as a file made confidential", () => {
    const now = prepared({
      evidence: files.map((each) =>
        each.id === "ev-open" ? { ...each, confidential: true } : each,
      ),
    });
    expect(recheckWriteBack(approved(), now, [])).toBe("CHANGED");
  });

  it("stops a part whose AI mark was taken out", () => {
    const tampered = approved();
    tampered.parts = tampered.parts.map((each) =>
      each.kind === "ROW"
        ? { ...each, text: each.text.replaceAll(AI_MARK, "") }
        : each,
    );
    expect(recheckWriteBack(tampered, prepared(), [])).toBe("CHANGED");
  });

  it("stops kept text, a kept application, no result and no parts", () => {
    const kept = [{ id: "kept-1", text: "Impact needs numbers." }];
    expect(
      recheckWriteBack(approved(), prepared({ keptFromModels: kept }), kept),
    ).toBe("KEPT_TEXT");
    const document = [{ id: "kept-2", documentId: "application-1" }];
    expect(
      recheckWriteBack(
        approved(),
        prepared({ keptFromModels: document }),
        document,
      ),
    ).toBe("BLOCKED");
    expect(recheckWriteBack(approved(), null, [])).toBe("NO_RESULT");
    expect(recheckWriteBack({ ...approved(), parts: [] }, prepared(), [])).toBe(
      "NOTHING_INCLUDED",
    );
  });
});

describe("the Give back section", () => {
  const NOW = "2026-11-21T10:00:00.000Z";
  const writeBack = (
    changes: Partial<NonNullable<ApplicationState["writeBack"]>> = {},
  ): NonNullable<ApplicationState["writeBack"]> => ({
    title: "Grant application: Pilot lines",
    header: "Outcome: funded",
    parts: [
      {
        kind: "DECISION",
        fromId: null,
        heading: "The funder's decision",
        text: "Funded.",
        byAi: false,
      },
    ],
    approvedBy: "0x00000000000000000000000000000000000000a2",
    approvedAt: "2026-11-21T09:58:00.000Z",
    sourceId: null,
    sentAt: null,
    failed: null,
    ...changes,
  });

  it("is hidden without a vault or a result", () => {
    expect(writeBackStatus(decided(), false, NOW).kind).toBe("HIDDEN");
    expect(
      writeBackStatus(decided({ stage: "SUBMITTED", result: null }), true, NOW)
        .kind,
    ).toBe("HIDDEN");
    expect(writeBackStatus(decided(), true, NOW).kind).toBe("TO_APPROVE");
  });

  it("waits, then lets a person approve again once the send didn't finish", () => {
    const waiting = decided({
      writeBack: writeBack(),
      writeBackAskedAt: "2026-11-21T09:58:00.000Z",
    });
    const status = writeBackStatus(waiting, true, NOW);
    expect(status).toMatchObject({ kind: "WAITING", request: "RUNNING" });
    expect(mayApproveAgain(status)).toBe(false);
    const late = writeBackStatus(waiting, true, "2026-11-21T11:30:00.000Z");
    expect(late).toMatchObject({ kind: "WAITING", request: "NOT_FINISHED" });
    expect(mayApproveAgain(late)).toBe(true);
  });

  it("says why a send failed and lets a person try again", () => {
    const failed = decided({
      writeBack: writeBack({
        failed: { problem: "The vault couldn't be reached.", at: NOW },
      }),
    });
    const status = writeBackStatus(failed, true, NOW);
    expect(status).toMatchObject({
      kind: "FAILED",
      problem: "The vault couldn't be reached.",
    });
    expect(mayApproveAgain(status)).toBe(true);
    expect(
      writeBackStatus(decided({ writeBack: writeBack() }), true, NOW).kind,
    ).toBe("NOT_SENT");
  });

  it("shows a sent write-back even when the vault was unset later", () => {
    const sent = decided({
      writeBack: writeBack({ sentAt: NOW, sourceId: "source-9" }),
    });
    const status = writeBackStatus(sent, false, NOW);
    expect(status).toMatchObject({ kind: "SENT", sentAt: NOW });
    expect(mayApproveAgain(status)).toBe(false);
  });

  it("approves only the parts a person kept, as shown", () => {
    const draft = prepared();
    const leftOut = new Set(["BRIEF:", "LESSON:lesson-2"]);
    const approval = approvalInput(draft, leftOut, NOW);
    expect(
      approval?.parts.map((each) => `${each.kind}:${each.fromId ?? ""}`),
    ).toEqual(["ROW:1", "DECISION:", "LESSON:lesson-1"]);
    expect(approval?.parts[0]).not.toHaveProperty("byAi");
    expect(approval?.parts[1]).not.toHaveProperty("fromId");
    expect(approval?.at).toBe(NOW);
    expect(
      approvalInput(draft, new Set(draft.parts.map(partKey)), NOW),
    ).toBeNull();
    const blocked = prepared({
      keptFromModels: [{ id: "k", documentId: "application-1" }],
    });
    expect(approvalInput(blocked, new Set(), NOW)).toBeNull();
  });

  it("starts approving again from the parts left out before", () => {
    const draft = prepared();
    expect(leftOutBefore(draft, null).size).toBe(0);
    const before = writeBack();
    expect([...leftOutBefore(draft, before)].sort()).toEqual(
      draft.parts
        .filter((each) => each.kind !== "DECISION")
        .map(partKey)
        .sort(),
    );
  });
});
