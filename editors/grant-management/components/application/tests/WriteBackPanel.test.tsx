import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { actorOf, allowed } from "../../../lib/application/stages.js";
import {
  aCall,
  anApplication,
  DECIDER,
  evidence,
  NOW,
  PERSON,
  requirement,
  row,
  statement,
} from "../../../lib/application/tests/fixtures.js";
import { NOTHING_BLOCKS } from "../../../lib/call/requests.js";
import type { ApplicationState } from "../../../lib/application/types.js";
import type { ScreenContext } from "../context.js";
import { WriteBackPanel } from "../WriteBackPanel.js";

// The vault's notes are read live; here the panel only places them.
vi.mock("../../vault/VaultSourceTree.js", () => ({
  VaultSourceTree: ({
    sourceId,
    title,
  }: {
    sourceId: string;
    title: string;
  }) => <section data-vault-source={sourceId}>{title}</section>,
}));

const call = aCall({
  requirements: [
    requirement("req-1", { number: "1", text: "Describe the pilot line." }),
    requirement("req-2", { number: "2", text: "The budget.", kind: "BUDGET" }),
  ],
});

const decided = (changes: Partial<ApplicationState> = {}) =>
  anApplication({
    stage: "DECIDED",
    rows: [
      row("1", {
        askedById: "req-1",
        state: "CONFIRMED",
        statements: [
          statement("s-1", "Our line presses offcuts into panels.", {
            madeBy: "MODEL",
          }),
        ],
      }),
      row("2", {
        askedById: "req-2",
        state: "CONFIRMED",
        statements: [statement("s-2", "Staff costs are 40,000 euros.")],
      }),
    ],
    result: {
      funded: false,
      reason: "BELOW_THRESHOLD",
      decidedOn: "2026-09-20T00:00:00.000Z",
      amount: null,
      total: null,
      points: [],
      letterId: null,
      by: DECIDER,
    },
    lessons: [
      {
        id: "lesson-1",
        text: "Show the waste figures early.",
        requirementId: null,
        criterionId: null,
      },
    ],
    ...changes,
  });

function render(
  state: ApplicationState,
  more: {
    hasVault?: boolean;
    address?: string;
    call?: typeof call | null;
  } = {},
) {
  const actor = actorOf(state.people, more.address ?? PERSON);
  const ctx: ScreenContext = {
    driveId: "drive-1",
    applicationId: "application-1",
    state,
    call: more.call === undefined ? call : more.call,
    items: [],
    evidence: [evidence("ev-1")],
    companyEvidence: [],
    company: null,
    people: [],
    actor,
    signedIn: true,
    allowed: allowed(state, actor),
    aiRule: "ALLOWED",
    aiOffered: true,
    liveFindings: null,
    lessons: [],
    now: NOW,
    blocking: NOTHING_BLOCKS,
    run: () => Promise.resolve({ ok: true, message: null }),
    busy: false,
    openCall: null,
    showRow: () => {},
  };
  return renderToStaticMarkup(
    <WriteBackPanel
      ctx={ctx}
      hasVault={more.hasVault ?? true}
      companyName="Quiet Press Lda"
      keptFromModels={[]}
    />,
  );
}

const approved = {
  title: "Grant application: Pilot lines for small makers by Quiet Press Lda",
  header: "Call: Pilot lines for small makers",
  parts: [
    {
      kind: "LESSON" as const,
      fromId: "lesson-1",
      heading: "Lesson",
      text: "Show the waste figures early.",
      byAi: false,
    },
  ],
  approvedBy: PERSON,
  approvedAt: "2026-10-01T08:58:00.000Z",
  sourceId: null,
  sentAt: null,
  failed: null,
};

describe("the Give back to the vault panel", () => {
  it("lists every part with a box to leave it out, and never the budget", () => {
    const html = render(decided());
    expect(html).toContain("Give back to the vault");
    expect(html).toContain("Grant application: Pilot lines for small makers");
    expect(html).toContain('aria-labelledby="gm-app-write-back-parts"');
    expect(html.match(/type="checkbox"/g)).toHaveLength(3);
    expect(html).toContain(
      'aria-label="Send Answer: 1 Describe the pilot line."',
    );
    expect(html).toContain("Written by AI");
    // The budget row is named as withheld, its words never shown.
    expect(html).not.toContain("40,000");
    expect(html).toContain("a budget item");
    expect(html).toContain("Approve and send");
    expect(html).not.toMatch(/undo/i);
  });

  it("names each part once, by its kind and what it is about", () => {
    const html = render(decided());
    const labels = [
      ...html.matchAll(/<span class="gm-xt-text">([^<]*)<\/span>/g),
    ].map((each) => each[1]);
    expect(labels).toEqual([
      "Answer: 1 Describe the pilot line.",
      "Funder&#x27;s decision",
      "Lesson: Show the waste figures early.",
    ]);
    expect(html).not.toContain("Lesson: Lesson");
    expect(html).not.toContain("decision: The funder");
  });

  it("keeps each part's text closed until a person opens it", () => {
    const html = render(decided());
    expect(html.match(/aria-expanded="false"/g)).toHaveLength(3);
    expect(html).not.toContain("## 1 Describe the pilot line.");
    expect(html).not.toContain("[Written by AI] Our line presses offcuts");
  });

  it("writes the day the funder decided in words, never as a code", () => {
    const html = render(decided());
    expect(html).toContain("Decided on: 20 Sep 2026");
    expect(html).toContain("decided 20 Sep 2026");
    expect(html).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });

  it("is not there without a vault or before a result", () => {
    expect(render(decided(), { hasVault: false })).toBe("");
    expect(render(decided({ stage: "SUBMITTED", result: null }))).toBe("");
  });

  it("waits for the call before it offers anything", () => {
    const html = render(decided(), { call: null });
    expect(html).toContain("The call is still loading.");
    expect(html).not.toContain("Approve and send");
  });

  it("lets only a listed person approve", () => {
    const html = render(decided(), {
      address: "0x00000000000000000000000000000000000000f3",
    });
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>.*Approve and send/);
  });

  it("says a send is waiting, and shows what was approved", () => {
    const html = render(
      decided({ writeBack: approved, writeBackAskedAt: approved.approvedAt }),
    );
    expect(html).toContain("Waiting to be sent");
    expect(html).toContain("Tomas Example");
    expect(html).toContain("What will be sent");
    expect(html).not.toContain('type="checkbox"');
  });

  it("shows a failure and offers to approve again from the last choice", () => {
    const html = render(
      decided({
        writeBack: {
          ...approved,
          failed: {
            problem: "The vault couldn't be reached.",
            at: "2026-10-01T08:59:00.000Z",
          },
        },
      }),
    );
    expect(html).toContain("Not sent");
    expect(html).toContain("The vault couldn&#x27;t be reached.");
    expect(html).toContain("Approve again and send");
    // Only the lesson was approved, so the answer and the decision start left out.
    // Each shows as an icon, its words on hover and for screen readers.
    expect(html.match(/title="Left out"/g)).toHaveLength(2);
    expect(html.match(/gm-visually-hidden">Left out</g)).toHaveLength(2);
  });

  it("says when and by whom it was sent, even once the vault is gone", () => {
    const html = render(
      decided({
        writeBack: {
          ...approved,
          sentAt: "2026-10-01T08:59:00.000Z",
          sourceId: "vault-source-1",
        },
      }),
      { hasVault: false },
    );
    expect(html).toContain("Sent to the vault on");
    expect(html).toContain("by Tomas Example");
    expect(html).toContain('data-vault-source="vault-source-1"');
    expect(html).toContain("What was sent");
    expect(html).not.toContain("Approve");
  });
});
