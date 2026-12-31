import { describe, expect, it } from "vitest";
import { approvalInput } from "../../../../editors/grant-management/lib/application/write-back-status.js";
import {
  AI_MARK,
  prepareWriteBack,
} from "../../../../editors/grant-management/lib/application/write-back.js";
import {
  RECHECK_PROBLEMS,
  intakeProblem,
  WRITE_BACK_DESCRIPTION,
  writeBack,
  writeBackInput,
} from "../jobs/write-back.js";
import { ROWS, scene } from "./scene.js";
import {
  APPLICATION,
  COMPANY_DRIVE,
  EVIDENCE,
  NOW,
  OPEN,
  REF_A,
  SETTINGS,
  asAlice,
  type World,
} from "./world.js";

const VAULT = "vault-drive";
const APPROVED_AT = "2027-03-01T05:00:00.000Z";
const person = { kind: "PERSON" as const, seenAt: NOW };

/**
 * A decided application of the invented Northwind company: row A drafted by
 * a model and confirmed, row B a person wrote, with an open register
 * extract and a confidential file, row C a declaration, row D the budget.
 */
function decided({ vault = true }: { vault?: boolean } = {}): World {
  const w = scene({ stage: "PREPARING", applicationRule: "ALLOWED" });
  w.file("register", OPEN, ["Register extract of Northwind Storage."])
    .act(
      "register",
      asAlice(EVIDENCE.setDetails({ title: "Register extract" })),
    )
    .file(
      "accounts",
      { kind: "ACCOUNTS", confidential: true, personal: false },
      ["Secret figures."],
    )
    .act(
      "accounts",
      asAlice(EVIDENCE.setDetails({ title: "Annual accounts" })),
    );
  const write = (rowId: string, text: string, evidenceIds: string[] = []) => [
    asAlice(
      APPLICATION.writeRow({
        rowId,
        statements: [{ id: `s-${rowId}`, text, sources: [person] }],
        evidenceIds,
      }),
    ),
    asAlice(APPLICATION.confirmRow({ rowId })),
  ];
  w.act(
    "application",
    APPLICATION.draftRow({
      rowId: ROWS.A,
      statements: [
        {
          id: "s-a",
          text: "A 2 MWh battery at one pilot site.",
          sources: [person],
        },
      ],
      evidenceIds: [],
    }),
    asAlice(APPLICATION.confirmRow({ rowId: ROWS.A })),
    ...write(ROWS.B, "Our register extract is attached.", [
      "register",
      "accounts",
    ]),
    ...write(ROWS.C, "We are not in financial difficulty."),
    ...write(ROWS.D, "Staff costs come to 120,000 euros."),
    APPLICATION.recordChecks({ findings: [], at: NOW }),
    asAlice(
      APPLICATION.addPackage({
        id: "pkg-submit",
        purpose: "SUBMIT",
        file: { ref: REF_A, name: "package.zip", mimeType: "application/zip" },
        personalFileIds: [],
        builtAt: NOW,
        callVersion: w.application("application").callVersion,
      }),
    ),
    asAlice(APPLICATION.markSubmitted({ packageId: "pkg-submit", at: NOW })),
    asAlice(
      APPLICATION.recordResult({
        funded: false,
        reason: "BELOW_THRESHOLD",
        decidedOn: "2027-02-20T00:00:00.000Z",
        amount: 90_000,
        points: [
          {
            id: "p1",
            criterionId: "k1",
            points: 31,
            comment: "The plan lacks a timeline.",
          },
        ],
      }),
    ),
    asAlice(
      APPLICATION.setLesson({
        id: "lesson-1",
        text: "Give the pilot a timeline.",
        criterionId: "k1",
      }),
    ),
  );
  if (vault)
    w.act("settings", asAlice(SETTINGS.setVaultDrive({ vaultDriveId: VAULT })));
  return w;
}

/** A person approves every part the screen shows, as built from the world. */
async function approve(w: World, leftOut: string[] = []): Promise<World> {
  const input = await writeBackInput(
    w.ports,
    "application",
    w.application("application"),
    COMPANY_DRIVE,
    w.settings("settings"),
  );
  const draft = prepareWriteBack(input);
  const approval = draft && approvalInput(draft, new Set(leftOut), APPROVED_AT);
  if (!approval) throw new Error("Nothing to approve.");
  return w.act("application", asAlice(APPLICATION.approveWriteBack(approval)));
}

describe("Give back to the vault", () => {
  it("sends what a person approved to the vault's intake and records the source", async () => {
    const w = await approve(decided());
    const result = await writeBack(w.ports, "application");
    expect(result).toEqual({ sent: "vault-source-1", confirmed: true });
    expect(w.intake).toHaveLength(1);
    const [source] = w.intake;
    expect(source.driveId).toBe(VAULT);
    // As the vault seeds a source: why it is there, who wrote it and when.
    expect(source.description).toBe(WRITE_BACK_DESCRIPTION);
    expect(source.author).toBe("Northwind Storage d.o.o.");
    expect(source.publishedAt).toBe(
      w.application("application").writeBack?.approvedAt,
    );
    expect(source.title).toBe(
      "Grant application: Clean energy storage pilots by Northwind Storage d.o.o., not funded (below the threshold), 31 points, decided 20 Feb 2027",
    );
    // The day is in words in the text; the vault's own date is publishedAt.
    expect(source.content).toContain("Decided on: 20 Feb 2027");
    expect(source.content).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(source.content).toContain("Funder: Northwind Fund");
    expect(source.content).toContain(
      "Outcome: not funded (below the threshold), 31 points",
    );
    expect(source.content).toContain(
      `${AI_MARK} A 2 MWh battery at one pilot site.`,
    );
    expect(source.content).toContain("Files: Register extract");
    expect(source.content).toContain(
      "- I Excellence: 31 of 50. The plan lacks a timeline.",
    );
    expect(source.content).toContain("Give the pilot a timeline.");
    for (const secret of ["Annual accounts", "120,000", "90000", "90,000"]) {
      expect(source.content).not.toContain(secret);
    }
    const state = w.application("application");
    expect(state.writeBack?.sourceId).toBe("vault-source-1");
    expect(state.writeBack?.sentAt).toBe(NOW);
    expect(state.writeBackAskedAt).toBeNull();
    // No model is ever asked.
    expect(w.sent).toEqual([]);
  });

  it("sends only the parts the person kept", async () => {
    const w = await approve(decided(), ["BRIEF:", "LESSON:lesson-1"]);
    await writeBack(w.ports, "application");
    expect(w.intake[0].content).not.toContain("## Project brief");
    expect(w.intake[0].content).not.toContain("Give the pilot a timeline.");
    expect(w.intake[0].content).toContain("## The funder's decision");
  });

  it("does nothing without a vault in the drive's settings", async () => {
    const w = await approve(decided({ vault: false }));
    expect(await writeBack(w.ports, "application")).toEqual({
      skipped: "NO_VAULT",
    });
    expect(w.intake).toEqual([]);
    expect(w.wrote("application")).toEqual([]);
  });

  it("does nothing when nothing waits to be sent", async () => {
    const w = decided();
    expect(await writeBack(w.ports, "application")).toEqual({
      skipped: "NOT_ASKED",
    });
    expect(await writeBack(w.ports, "missing")).toEqual({
      skipped: "NO_APPLICATION",
    });
    await approve(w);
    await writeBack(w.ports, "application");
    expect(await writeBack(w.ports, "application")).toEqual({
      skipped: "NOT_ASKED",
    });
    expect(w.intake).toHaveLength(1);
  });

  it("records a sent source the vault couldn't read back yet, with its id", async () => {
    const w = await approve(decided());
    w.intakeAnswers.push({
      ok: true,
      sourceId: "vault-source-late",
      confirmed: false,
    });
    expect(await writeBack(w.ports, "application")).toEqual({
      sent: "vault-source-late",
      confirmed: false,
    });
    expect(w.application("application").writeBack?.sourceId).toBe(
      "vault-source-late",
    );
  });

  it.each([
    [
      { ok: false, why: "REFUSED", status: 400, message: "title is required" },
      "The vault refused it: title is required. Nothing was written.",
    ],
    [
      { ok: false, why: "NO_ACCESS", status: 403, message: null },
      "The vault refused the jobs' access",
    ],
    [
      { ok: false, why: "UNREACHABLE", status: null, message: null },
      "The vault couldn't be reached",
    ],
    [
      {
        ok: false,
        why: "FAILED",
        status: 502,
        message: "Creating the source failed",
      },
      "The vault couldn't take it. Approve again",
    ],
    [
      { ok: false, why: "NOT_SET_UP", status: null, message: null },
      "vault intake address and key",
    ],
  ] as const)(
    "records why the vault didn't take it: %j",
    async (answer, words) => {
      const w = await approve(decided());
      w.intakeAnswers.push(answer);
      const result = await writeBack(w.ports, "application");
      expect(result.failed).toContain(words);
      expect(result.failed).toBe(intakeProblem(answer));
      const state = w.application("application");
      expect(state.writeBack?.failed).toEqual({
        problem: result.failed,
        at: NOW,
      });
      expect(state.writeBack?.sentAt).toBeNull();
      expect(state.writeBackAskedAt).toBeNull();
      // Approving again asks for another send, which goes through.
      w.act(
        "application",
        asAlice(
          APPLICATION.approveWriteBack({
            ...approvedNow(w),
            at: "2027-03-01T05:30:00.000Z",
          }),
        ),
      );
      expect(await writeBack(w.ports, "application")).toMatchObject({
        sent: "vault-source-2",
      });
    },
  );

  it("catches text kept from models after the approval, and sends nothing", async () => {
    const w = await approve(decided());
    w.act(
      "settings",
      asAlice(
        SETTINGS.keepFromModels({
          id: "kept-1",
          text: "Give the pilot a timeline.",
          at: NOW,
        }),
      ),
    );
    const result = await writeBack(w.ports, "application");
    expect(result).toEqual({ failed: RECHECK_PROBLEMS.KEPT_TEXT });
    expect(w.intake).toEqual([]);
    expect(w.application("application").writeBack?.failed?.problem).toBe(
      RECHECK_PROBLEMS.KEPT_TEXT,
    );
  });

  it("catches a file made confidential after the approval, and sends nothing", async () => {
    const w = await approve(decided());
    w.act(
      "register",
      asAlice(
        EVIDENCE.setPrivacy({
          kind: "REGISTER_EXTRACT",
          confidential: true,
          personal: false,
        }),
      ),
    );
    expect(await writeBack(w.ports, "application")).toEqual({
      failed: RECHECK_PROBLEMS.CHANGED,
    });
    expect(w.intake).toEqual([]);
  });

  it("catches an application kept from models, and sends nothing", async () => {
    const w = await approve(decided());
    w.act(
      "settings",
      asAlice(
        SETTINGS.keepFromModels({
          id: "kept-1",
          documentId: "application",
          at: NOW,
        }),
      ),
    );
    expect(await writeBack(w.ports, "application")).toEqual({
      failed: RECHECK_PROBLEMS.BLOCKED,
    });
    expect(w.intake).toEqual([]);
  });

  it("only ever adds a source: it writes nothing else to the vault", async () => {
    const w = await approve(decided());
    await writeBack(w.ports, "application");
    expect(w.wrote("application")).toEqual(["RECORD_WRITE_BACK_SENT"]);
    expect(w.written.map((each) => each.documentId)).toEqual(["application"]);
    expect(w.intake).toHaveLength(1);
  });
});

/** The approval the application holds now, as an input to approve it again. */
function approvedNow(w: World) {
  const approved = w.application("application").writeBack;
  if (approved == null) throw new Error("Nothing approved.");
  return {
    title: approved.title,
    header: approved.header,
    parts: approved.parts.map((each) => ({
      kind: each.kind,
      ...(each.fromId == null ? {} : { fromId: each.fromId }),
      heading: each.heading,
      text: each.text,
    })),
  };
}

describe("Give back: the words and the input", () => {
  it("says what the vault answered, also without a reason or a status", () => {
    expect(
      intakeProblem({ ok: false, why: "REFUSED", status: 400, message: null }),
    ).toBe("The vault refused it. Nothing was written.");
    expect(
      intakeProblem({ ok: false, why: "FAILED", status: null, message: null }),
    ).toBe("The vault couldn't take it. Approve again to try again.");
  });

  it("builds from no call and no company when the application names neither", async () => {
    const w = decided();
    const state = {
      ...w.application("application"),
      callId: null,
      companyId: null,
    };
    const input = await writeBackInput(
      w.ports,
      "application",
      state,
      COMPANY_DRIVE,
      w.settings("settings"),
    );
    expect(input).toMatchObject({ call: null, companyName: null });
    expect(prepareWriteBack(input)?.title).toMatch(
      /^Grant application: an untitled call, not funded/,
    );
  });
});
