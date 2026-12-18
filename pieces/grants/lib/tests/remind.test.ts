import { describe, expect, it } from "vitest";
import { needsPerson } from "../../../../editors/grant-management/kit/now/needs-person.js";
import { ALICE, BOB, CAROL } from "../../../../tests/support/signed.js";
import { TYPES, companyDrives } from "../documents.js";
import { nowInput, remind } from "../jobs/remind.js";
import { lineOf, reminderMail } from "../mail-text.js";
import { CUT_OFF, PEOPLE, ROWS, brokenOn, scene, submit } from "./scene.js";
import {
  APPLICATION,
  COMPANY_DRIVE,
  EVIDENCE,
  NOW,
  OPEN,
  REF_A,
  SETTINGS,
  SOURCE,
  asAlice,
  world,
  type World,
} from "./world.js";

const QUESTION = "SECRET question: who is the site's owner?";

/** Gives Alice and Bob an email address. Carol has none. */
function withMail(w: World): World {
  return w.act(
    "settings",
    asAlice(
      SETTINGS.setPerson({
        id: "person-alice",
        name: "Alice Example",
        address: ALICE,
        email: "alice@northwind.example",
        mayDecide: true,
      }),
    ),
    asAlice(
      SETTINGS.setPerson({
        id: "person-bob",
        name: "Bob Example",
        address: BOB,
        email: "bob@northwind.example",
        mayDecide: false,
      }),
    ),
    asAlice(
      SETTINGS.setPerson({
        id: "person-carol",
        name: "Carol Example",
        address: CAROL,
        mayDecide: false,
      }),
    ),
    asAlice(
      SETTINGS.setPerson({
        id: "person-dup",
        name: "Alice again",
        email: "alice@northwind.example",
        mayDecide: false,
      }),
    ),
  );
}

/** A source whose last check failed: one thing that needs a person. */
function failedSource(w: World): World {
  return w.put(
    TYPES.source,
    "portal",
    COMPANY_DRIVE,
    SOURCE.setSource({
      title: "Northwind Fund calls",
      url: "https://fund.example/calls",
      reader: "WEB_PAGE",
      gives: "CALLS",
    }),
    SOURCE.recordCheck({ at: NOW, count: 0, problem: "UNREACHABLE" }),
  );
}

describe("Remind sends mail only when something needs a person", () => {
  it("sends nothing when nothing needs a person", async () => {
    const w = withMail(scene());
    const result = await remind(w.ports);
    expect(result).toEqual({
      missed: [],
      drives: [{ driveId: COMPANY_DRIVE, items: 0, sentTo: 0 }],
      mails: 0,
    });
    expect(w.mails).toEqual([]);
    expect(w.written).toEqual([]);
    expect(w.sent).toEqual([]);
  });

  it("sends one mail to everyone with an email address when something does", async () => {
    const w = failedSource(withMail(scene()));
    const result = await remind(w.ports);
    expect(result).toMatchObject({
      drives: [{ driveId: COMPANY_DRIVE, items: 1, sentTo: 2 }],
      mails: 1,
    });
    expect(w.mails).toEqual([
      {
        to: ["alice@northwind.example", "bob@northwind.example"],
        subject: "Grant Management: 1 thing needs you",
        text: [
          "1 thing needs a person in Grant Management.",
          "",
          "- A source that failed: Northwind Fund calls",
        ].join("\n"),
      },
    ]);
    // No model takes part.
    expect(w.sent).toEqual([]);
  });

  it("sends nothing when nobody has an email address", async () => {
    const w = failedSource(scene());
    const result = await remind(w.ports);
    expect(result.drives).toEqual([
      { driveId: COMPANY_DRIVE, items: 1, sentTo: 0 },
    ]);
    expect(w.mails).toEqual([]);
  });

  it("puts only a kind, a title and a date in the mail", async () => {
    const w = failedSource(
      withMail(scene({ stage: "PREPARING", applicationRule: "ALLOWED" })),
    );
    w.act(
      "application",
      APPLICATION.draftRow({
        rowId: ROWS.A,
        statements: [],
        evidenceIds: [],
        question: QUESTION,
      }),
    )
      .put(
        TYPES.evidence,
        "certificate",
        COMPANY_DRIVE,
        EVIDENCE.setFile({
          file: { ref: REF_A, name: "iso.pdf", mimeType: "application/pdf" },
          at: NOW,
          ...OPEN,
        }),
        EVIDENCE.setDetails({
          title: "ISO certificate",
          validUntil: "2027-03-11T00:00:00.000Z",
        }),
      )
      .put(
        TYPES.evidence,
        "cv",
        COMPANY_DRIVE,
        EVIDENCE.setFile({
          file: { ref: REF_A, name: "cv.pdf", mimeType: "application/pdf" },
          at: NOW,
          kind: "CV",
          confidential: true,
          personal: true,
        }),
        EVIDENCE.setDetails({
          title: "CV of Jane Roe",
          validUntil: "2027-03-05T00:00:00.000Z",
        }),
      );
    w.undos = [
      {
        driveId: COMPANY_DRIVE,
        documentId: "application",
        documentType: TYPES.application,
        actionType: "UNDO",
        index: 12,
        at: "2027-02-27T09:30:00.000Z",
        by: BOB,
      },
      {
        driveId: "another-drive",
        documentId: "theirs",
        documentType: TYPES.application,
        actionType: "UNDO",
        index: 1,
        at: NOW,
        by: null,
      },
    ];
    const result = await remind(w.ports);
    expect(result.mails).toBe(1);
    const [{ text, subject }] = w.mails;
    expect(subject).toBe("Grant Management: 5 things need you");
    expect(text.split("\n").slice(2)).toEqual([
      "- Evidence that expires soon, 2027-03-05",
      "- Evidence that expires soon: ISO certificate, 2027-03-11",
      "- A question for you: Clean energy storage pilots, 2027-06-10",
      "- A source that failed: Northwind Fund calls",
      "- A change that was taken back outside the app: Clean energy storage pilots, 2027-02-27",
    ]);
    // Nothing a person wrote, and nobody's name or address.
    expect(text).not.toContain("SECRET");
    expect(text).not.toContain("Jane Roe");
    expect(text).not.toContain(BOB);
    expect(text).not.toContain("Example");
  });

  it("says what the Now screen says: the same function, the same inputs", async () => {
    const w = failedSource(withMail(scene({ stage: "PREPARING" })));
    const [drive] = await companyDrives(w.ports);
    const { input, undosUnread } = await nowInput(w.ports, drive, NOW);
    expect(undosUnread).toBe(false);
    expect(Object.keys(input).toSorted()).toEqual([
      "applications",
      "calls",
      "companies",
      "evidence",
      "now",
      "settings",
      "sources",
      "undos",
    ]);
    const items = needsPerson(input);
    await remind(w.ports);
    expect(w.mails[0].text.split("\n").slice(2)).toEqual(items.map(lineOf));
  });

  it("still reminds when the list of undos can't be read, and says so", async () => {
    const w = failedSource(withMail(scene()));
    const ports = {
      ...w.ports,
      undos: { on: () => Promise.reject(new Error("The index is down.")) },
    };
    const result = await remind(ports);
    expect(result.drives).toEqual([
      { driveId: COMPANY_DRIVE, items: 1, sentTo: 2, undosUnread: true },
    ]);
    expect(w.mails).toHaveLength(1);
  });

  it("sends each company drive its own mail, with its own things only", async () => {
    const w = withMail(
      scene({ stage: "PREPARING", applicationRule: "ALLOWED" }),
    );
    w.act(
      "application",
      APPLICATION.draftRow({
        rowId: ROWS.A,
        statements: [],
        evidenceIds: [],
        question: QUESTION,
      }),
    );
    w.drive("drive-second", { slug: "southwind" });
    w.put(
      TYPES.settings,
      "settings-2",
      "drive-second",
      SETTINGS.setPerson({
        id: "person-dana",
        name: "Dana Example",
        address: CAROL,
        email: "dana@southwind.example",
        mayDecide: true,
      }),
    );
    const result = await remind(w.ports);
    expect(result.mails).toBe(1);
    expect(result.drives).toEqual([
      { driveId: COMPANY_DRIVE, items: 1, sentTo: 2 },
      { driveId: "drive-second", items: 0, sentTo: 0 },
    ]);
    expect(w.mails[0].to).not.toContain("dana@southwind.example");
  });

  it("tells a failed source only to the people of its own drive", async () => {
    const w = withMail(world())
      .drive("drive-south", { slug: "power-grants" })
      .put(
        TYPES.settings,
        "settings-2",
        "drive-south",
        SETTINGS.setPerson({
          id: "person-dana",
          name: "Dana Example",
          address: CAROL,
          email: "dana@southwind.example",
          mayDecide: true,
        }),
      );
    failedSource(w).moveTo("drive-south", "portal");
    const result = await remind(w.ports);
    expect(result.drives).toEqual([
      { driveId: COMPANY_DRIVE, items: 0, sentTo: 0 },
      { driveId: "drive-south", items: 1, sentTo: 1 },
    ]);
    expect(w.mails.map((mail) => mail.to)).toEqual([
      ["dana@southwind.example"],
    ]);
  });

  it("leaves a drive that isn't a grants drive alone, even one named grant-management", async () => {
    const w = withMail(world())
      .drive("drive-other", { slug: "grant-management", grants: false })
      .put(
        TYPES.settings,
        "settings-2",
        "drive-other",
        SETTINGS.setPerson({
          id: "person-dana",
          name: "Dana Example",
          address: CAROL,
          email: "dana@other.example",
          mayDecide: true,
        }),
      )
      .put(
        TYPES.application,
        "elsewhere",
        "drive-other",
        APPLICATION.setCall({
          callId: "call",
          companyId: "company",
          role: "ALONE",
          people: PEOPLE,
          cutOff: { ...CUT_OFF, at: "2027-02-20T00:00:00.000Z" },
        }),
      );
    failedSource(w).moveTo("drive-other", "portal");
    expect(await remind(w.ports)).toEqual({
      missed: [],
      drives: [{ driveId: COMPANY_DRIVE, items: 0, sentTo: 0 }],
      mails: 0,
    });
    expect(w.written).toEqual([]);
  });
});

describe("Remind marks missed applications", () => {
  const passed = { ...CUT_OFF, at: "2027-02-20T00:00:00.000Z" };
  const application = (w: World, id: string, cutOff?: typeof CUT_OFF) =>
    w.put(
      TYPES.application,
      id,
      COMPANY_DRIVE,
      APPLICATION.setCall({
        callId: "call",
        companyId: "company",
        role: "ALONE",
        people: PEOPLE,
        cutOff,
      }),
    );

  it("marks an application whose deadline passed before it was sent, and reminds to explain", async () => {
    const w = application(withMail(scene()), "late", passed);
    const result = await remind(w.ports);
    expect(result.missed).toEqual(["late"]);
    expect(w.application("late")).toMatchObject({
      stage: "MISSED",
      closedOn: NOW,
    });
    expect(w.application("application").stage).toBe("CONSIDERING");
    expect(w.mails).toHaveLength(1);
    expect(w.mails[0].text).toContain(
      "- A missed deadline to explain: Clean energy storage pilots",
    );
    // Once marked, it isn't marked again.
    await remind(w.ports);
    expect(w.wrote("late")).toEqual(["MARK_MISSED"]);
  });

  it("leaves alone what has no deadline, what is still open today, and what was sent", async () => {
    const w = application(
      withMail(scene({ stage: "PREPARING" })),
      "no-deadline",
    );
    // A day without a time stays open until that day ends where the funder is.
    application(w, "today", { ...CUT_OFF, at: "2027-03-01T00:00:00.000Z" });
    submit(w);
    w.now = "2027-07-01T06:00:00.000Z";
    const result = await remind(w.ports);
    expect(result.missed).toEqual(["today"]);
    expect(w.application("application").stage).toBe("SUBMITTED");
    expect(w.application("no-deadline").stage).toBe("CONSIDERING");
  });

  it("doesn't mark on the deadline's own day", async () => {
    const w = application(withMail(scene()), "today", {
      ...CUT_OFF,
      at: "2027-03-01T00:00:00.000Z",
    });
    expect((await remind(w.ports)).missed).toEqual([]);
  });

  it("gives way when a person closes the application at the same moment", async () => {
    const w = application(withMail(scene()), "late", passed);
    const ports = {
      ...w.ports,
      writer: {
        ...w.ports.writer,
        execute: () =>
          Promise.resolve([{ type: "MARK_MISSED", message: "Wrong stage." }]),
      },
    };
    expect((await remind(ports)).missed).toEqual([]);
  });
});

describe("the words of the reminder", () => {
  const item = (over: object) => ({
    kind: "QUESTION" as const,
    what: null,
    title: null,
    dueAt: null,
    at: null,
    timeKnown: null,
    ...over,
  });

  it("names each kind, the finer one where there is one", () => {
    expect(
      lineOf(item({ kind: "DEADLINE", what: "CUT_OFF", title: "A call" })),
    ).toBe("- A deadline that is close: A call");
    expect(lineOf(item({ kind: "DEADLINE", what: "DECIDE_BY" }))).toBe(
      "- A decision that is due soon",
    );
    expect(lineOf(item({ kind: "DEADLINE", what: "NEW" }))).toBe(
      "- A deadline that is close",
    );
    expect(lineOf(item({ kind: "EVIDENCE_EXPIRING", what: "EXPIRED" }))).toBe(
      "- Evidence that has expired",
    );
    // A finer code of another kind doesn't change the label.
    expect(lineOf(item({ kind: "SOURCE_FAILED", what: "EXPIRED" }))).toBe(
      "- A source that failed",
    );
    expect(lineOf(item({ kind: "SOMETHING_NEW" }))).toBe(
      "- Something that needs a person",
    );
  });

  it("gives the day where we are, and a day without a time as it is", () => {
    expect(
      lineOf(item({ dueAt: "2027-03-10T23:30:00.000Z", timeKnown: true })),
    ).toBe("- A question for you, 2027-03-11");
    expect(
      lineOf(item({ dueAt: "2027-03-10T00:00:00.000Z", timeKnown: false })),
    ).toBe("- A question for you, 2027-03-10");
    expect(
      lineOf(item({ at: "2027-03-09T12:00:00.000Z", timeKnown: false })),
    ).toBe("- A question for you, 2027-03-09");
    expect(lineOf(item({ title: "  Two\n lines  " }))).toBe(
      "- A question for you: Two lines",
    );
  });

  it("counts in the subject", () => {
    const one = needsPerson({
      now: NOW,
      applications: [],
      evidence: [],
      settings: [
        {
          id: "s",
          monthlyLimitEur: 1,
          spending: [{ month: "2027-03", eur: 2 }],
        },
      ],
      sources: [],
      calls: [],
    });
    expect(reminderMail(one, ["a@northwind.example"]).subject).toBe(
      "Grant Management: 1 thing needs you",
    );
    expect(reminderMail([...one, ...one], []).subject).toBe(
      "Grant Management: 2 things need you",
    );
  });
});

describe("Remind when the server fails", () => {
  it("passes the error on, so the step is tried again", async () => {
    const w = withMail(scene()).put(
      TYPES.application,
      "late",
      COMPANY_DRIVE,
      APPLICATION.setCall({
        callId: "call",
        companyId: "company",
        role: "ALONE",
        people: PEOPLE,
        cutOff: { ...CUT_OFF, at: "2027-02-20T00:00:00.000Z" },
      }),
    );
    await expect(remind(brokenOn(w, "MARK_MISSED"))).rejects.toThrow(
      "The server is gone.",
    );
    expect(w.mails).toEqual([]);
  });
});

describe("Remind and an application without a call", () => {
  it("reads what there is", async () => {
    const w = withMail(scene()).put(TYPES.application, "bare", COMPANY_DRIVE);
    const [drive] = await companyDrives(w.ports);
    const { input } = await nowInput(w.ports, drive, NOW);
    expect(input.applications).toHaveLength(2);
    expect(input.calls).toHaveLength(1);
    expect(await remind(w.ports)).toMatchObject({ missed: [], mails: 0 });
  });
});
