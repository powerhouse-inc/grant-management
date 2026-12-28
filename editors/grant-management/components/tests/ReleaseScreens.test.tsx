import { renderToStaticMarkup as render } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { NOTHING_BLOCKS } from "../../lib/call/requests.js";
import type { ComponentProps } from "react";
import { aCall, date, NOW, condition } from "../../lib/call/tests/fixtures.js";
import {
  anApplication,
  evidence,
  row,
  statement,
  DECIDER,
} from "../../lib/application/tests/fixtures.js";
import { actorOf, allowed } from "../../lib/application/stages.js";
import { askedItems } from "../../lib/application/call.js";
import { callLinkKey, existingCall } from "../../lib/now/add-call.js";
import { displayedStatus } from "../../lib/call/cut-off.js";
import { leftOutFiles, suggestGuide } from "../../lib/call/left-out.js";
import { tally } from "../../lib/call/judgements.js";
import { ownShare } from "../../lib/call/own-share.js";
import { strings } from "../../ui/strings.js";
import { Dialog } from "../../ui/components.js";
import { WorkflowStatusPill } from "../WorkflowStatusPill.js";
import { FirstRunScreen } from "../FirstRunScreen.js";
import { ServerNotice } from "../calls/ServerNotice.js";
import { CallSummary } from "../call/CallSummary.js";
import { DatesAndFilesPanel } from "../call/DatesAndFilesPanel.js";
import { AddFileDialog } from "../call/AddFileDialog.js";
import { ReadingPanel } from "../call/ReadingPanel.js";
import { DecisionPanel } from "../call/DecisionPanel.js";
import { RowCard } from "../application/RowCard.js";
import { ChecksPanel } from "../application/ChecksPanel.js";
import { RowsSection } from "../application/RowsSection.js";
import {
  DraftContext,
  changedDrafts,
  draftKey,
} from "../application/RowDrafts.js";
import { SubmissionActions } from "../application/AfterPanel.js";
import type { ScreenContext } from "../application/context.js";

vi.mock("@powerhousedao/reactor-browser", () => ({
  useRenownAuth: () => ({}),
  usePHToast: () => undefined,
  useEditorFileDrop: () => ({ dragProps: {}, isDragOver: false }),
  RenownAuthButton: () => <button>Sign in now</button>,
}));
vi.mock("../data/driveData.js", () => ({
  useDriveCreate: () => ({}),
  useDriveWrite: () => ({}),
}));
vi.mock("../data/useVaultNotes.js", () => ({ useVaultNotes: () => new Map() }));
vi.mock("../../lib/server.js", () => ({}));
const noop = () => {};
const run = {
  busy: false,
  error: undefined,
  setError: noop,
  run: () => Promise.resolve(true),
};
function context(): ScreenContext {
  const state = anApplication({
    rows: [row("r", { statements: [statement("new", "New saved text")] })],
  });
  const actor = actorOf(state.people, DECIDER);
  return {
    driveId: "d",
    applicationId: "app",
    state,
    actor,
    allowed: allowed(state, actor),
    call: null,
    items: askedItems(state, null),
    evidence: [],
    companyEvidence: [
      evidence("old", { validUntil: "2027-01-01T00:00:00.000Z" }),
      evidence("usable"),
    ],
    company: null,
    people: [],
    signedIn: true,
    aiRule: "ALLOWED",
    aiOffered: true,
    liveFindings: null,
    lessons: [],
    now: NOW,
    blocking: NOTHING_BLOCKS,
    run: () => Promise.resolve({ ok: true, message: null }),
    busy: false,
    openCall: null,
    showRow: noop,
  };
}
it("restores both drafts on remount, marks closed rows, protects AI authorship and lists usable evidence first", () => {
  const ctx = context();
  const base = row("r", {
    statements: [statement("ai", "Earlier", { madeBy: "MODEL" })],
  });
  const key = draftKey(ctx.applicationId, "r");
  const edit = {
    base,
    drafts: [{ id: "ai", key: "ai", text: "My revision" }],
    evidenceIds: [],
  };
  const drafts = changedDrafts(new Map(), key, {
    edit,
    answer: { base, text: "My answer" },
  });
  expect(drafts.has(draftKey("other", "r"))).toBe(false);
  const show = () =>
    render(
      <DraftContext.Provider value={{ drafts, update: noop }}>
        <RowCard
          ctx={ctx}
          item={ctx.items[0]}
          findings={[]}
          isTheQuestion
          change={null}
          onChangeItem={noop}
        />
      </DraftContext.Provider>,
    );
  const html = show();
  expect(show()).toContain("My answer");
  expect(html).toContain("My revision");
  expect(html).toContain("New saved text");
  expect(html).toContain(strings.application.orphanStatement);
  expect(html).toContain("expired 1 Jan 2027");
  expect(html.indexOf("File usable")).toBeLessThan(html.indexOf("File old"));
  expect(
    render(
      <DraftContext.Provider value={{ drafts, update: noop }}>
        <RowsSection ctx={ctx} table={{ current: null }} />
      </DraftContext.Provider>,
    ),
  ).toContain("Unsaved changes");
  expect(
    changedDrafts(drafts, key, { edit: undefined }).get(key)?.answer?.text,
  ).toBe("My answer");
  expect(
    changedDrafts(drafts, key, { edit: undefined, answer: undefined }).size,
  ).toBe(0);
});
it("says why a draft stopped, and shows how each criterion stands with what to fix", () => {
  const base = context();
  const ctx = {
    ...base,
    state: {
      ...base.state,
      draftStopped: { at: NOW, why: "2 items are left. Ask again." },
      criteriaReviewed: [
        {
          criterionId: "k1",
          name: "Excellence",
          standing: "STRONG" as const,
          because: "The answer measures it.",
          rowId: null,
          quote: "measured for a year",
        },
        {
          criterionId: "k2",
          name: "Reach",
          standing: "MISSING" as const,
          because: "Nobody else is named.",
          rowId: null,
          quote: null,
        },
      ],
      findings: [
        {
          id: "f",
          from: "MODEL" as const,
          check: "Reach",
          blocks: false,
          rowId: null,
          quote: null,
          text: "No partner is named.",
          state: "OPEN" as const,
          because: null,
          fix: "Name the site's owner.",
          serious: true,
          criterionId: "k2",
        },
      ],
    },
  };
  expect(render(<RowsSection ctx={ctx} table={{ current: null }} />)).toContain(
    "2 items are left. Ask again.",
  );
  const html = render(
    <ChecksPanel
      ctx={ctx}
      packages={
        {
          working: null,
          outcome: null,
          runChecks: noop,
        } as unknown as Parameters<typeof ChecksPanel>[0]["packages"]
      }
    />,
  );
  for (const words of ["Name the site", "Serious", "measured for a year"])
    expect(html).toContain(words);
  expect(html.indexOf("Nobody else is named.")).toBeLessThan(
    html.indexOf("The answer measures it."),
  );
});
it("closes only after the last deadline unless rolling", () => {
  const past = date("past", { at: "2027-01-01T00:00:00.000Z" });
  const call = aCall({ dates: [past] });
  expect(displayedStatus(call, NOW)).toBe("CLOSED");
  expect(displayedStatus({ ...call, rolling: true }, NOW)).toBe("OPEN");
  expect(displayedStatus({ ...call, dates: [past, date("next")] }, NOW)).toBe(
    "OPEN",
  );
  expect(call.status).toBe("OPEN");
});
it("compares normalized links while retaining distinct call identifiers", () => {
  const key = callLinkKey("https://fund.example/call?id=2&lang=en");
  expect(
    callLinkKey(
      "https://FUND.example:443/call/?lang=en&utm_source=mail&id=2#guide",
    ),
  ).toBe(key);
  expect(callLinkKey("https://fund.example/call?id=3&lang=en")).not.toBe(key);
  const url = "https://fund.example/call/";
  for (const call of [
    { id: "page", url },
    { id: "guide", files: [{ url }] },
  ]) {
    expect(existingCall([call], "https://fund.example/call#guide")).toEqual(
      call,
    );
    expect(existingCall([call], "")).toBeUndefined();
  }
});
it("waits for reading and fetch, distinguishes unknown pages from zero and suggests a guide for fewer than three items", () => {
  const call = aCall({
    conditions: [
      condition("1"),
      condition("2"),
      condition("3", { gone: true }),
    ],
  });
  const file = {
    ...call.files[0],
    copy: "attachment://v1:guide" as const,
    pages: null,
  };
  expect(leftOutFiles({ ...call, files: [file] })).toEqual([]);
  const scan = { ...call, files: [{ ...file, pages: 0 }] };
  expect(leftOutFiles(scan)[0].noText).toBe(true);
  for (const pending of [{ readAskedAt: NOW }, { fetchAskedAt: NOW }]) {
    expect(leftOutFiles({ ...scan, ...pending })).toEqual([]);
    expect(suggestGuide({ ...call, ...pending })).toBe(false);
  }
  expect(suggestGuide(call)).toBe(true);
  expect(
    suggestGuide(aCall({ reading: "FAILED", readingProblem: "NO_ITEMS" })),
  ).toBe(true);
  expect(
    suggestGuide({ ...call, conditions: [...call.conditions, condition("4")] }),
  ).toBe(false);
});
function decision(stage: "NO_GO" | "PREPARING") {
  const yes = { ok: true } as const;
  return render(
    <DecisionPanel
      application={anApplication({ stage })}
      callVersion={2}
      cutOffs={[]}
      later={[]}
      aimedDateId={null}
      suggestedDecideBy={null}
      defaultDecideByFor={() => null}
      now={NOW}
      count={tally([])}
      excluded={false}
      may={{
        setDecideBy: yes,
        sync: yes,
        go: yes,
        noGo: stage === "NO_GO" ? { ok: false, why: "STAGE" } : yes,
        explainMissed: yes,
        reopen: yes,
        refresh: yes,
      }}
      run={run}
      changed={null}
      personName={String}
      onSetDecideBy={noop}
      onSync={noop}
      onGo={noop}
      onNoGo={noop}
      onExplainMissed={noop}
      onReopen={noop}
      onRefresh={noop}
      onOpenApplication={noop}
    />,
  );
}
it("offers the same version action after no-go without a lock or contradictory warning", () => {
  const html = decision("NO_GO");
  expect(html).not.toContain(strings.call.whyNotStage);
  expect(html).not.toContain("after a no-go");
  expect(html).toContain("Update to the latest call");
  expect(strings.application.callMatchAgain).toBe(strings.call.syncNow);
});
it("requires a reason and offers a confirmation dialog before ending preparation", () => {
  const html = decision("PREPARING");
  expect(html).toContain(strings.call.needReason);
  expect(html).toMatch(/<button[^>]*disabled[^>]*aria-haspopup="dialog"/);
});
it("offers Renown on first run and in signed-out notices", () => {
  expect(render(<FirstRunScreen hasCompany={false} />)).toContain(
    "Sign in now",
  );
  expect(
    render(
      <ServerNotice
        problem={{ kind: "NOT_SIGNED_IN", message: "Sign in" }}
        onRetry={noop}
      />,
    ),
  ).toContain("Sign in now");
});
it("disables dismissal while adding and offers both actions after submission", () => {
  expect(
    render(
      <Dialog busy close={noop} title="Add">
        <p>Working</p>
      </Dialog>,
    ),
  ).toMatch(/<button[^>]+disabled/);
  const html = render(<SubmissionActions ctx={context()} />);
  expect(html).toContain("Record result");
  expect(html).toContain("Record funder request");
});
it("keeps raw diagnostics out of the workflow notice and puts fixes under For the admin", () => {
  const problem = '{"private":"diagnostic"}';
  const html = render(
    <WorkflowStatusPill
      now={{
        now: NOW,
        items: [],
        jobs: {
          known: true,
          planned: 14,
          running: 14,
          studios: [],
          needs: [{ name: "Mail", problem }],
          problems: [
            {
              kind: "RUNS_FAILING",
              workflows: ["Grants: draft"],
              detail: problem,
            },
          ],
        },
      }}
    />,
  );
  expect(html).not.toContain("diagnostic");
  expect(html).toContain("Ask an admin");
  expect(html.split("<details>")[0]).toContain("drafting answers");
  expect(html).toContain("<summary>For the admin</summary>");
  expect(strings.calls.emptyOpenNoSearch).not.toContain("each day");
});
it("shows language names, one page, upper limits and rounded estimates", () => {
  const call = aCall({ languages: ["sl"], amountMin: null, amountMax: 50000 });
  const reading = {
    call,
    run,
    markRun: run,
    fit: null,
    check: null,
    changesSinceCheck: [],
    mayConfirm: null,
    powerBdUrl: null,
  } as unknown as ComponentProps<typeof ReadingPanel>;
  const html = render(<ReadingPanel {...reading} />);
  expect(html).toContain("Slovenian");
  expect(html).toContain("Add the rules");
  const empty = aCall({ reading: "FAILED", readingProblem: "NO_ITEMS" });
  const asked = render(<ReadingPanel {...reading} call={empty} />);
  expect(asked).toContain("Add the rules");
  expect(asked).not.toContain(strings.call.readingFailed);
  for (const readAfter of [true, false]) {
    const dialog = render(
      <AddFileDialog
        callId="call"
        readAfter={readAfter}
        signedIn
        onAdded={noop}
        onClose={noop}
      />,
    );
    expect(/type="checkbox"[^>]*checked/.test(dialog)).toBe(readAfter);
  }
  const files = {
    call: { ...call, files: [{ ...call.files[0], pages: 1 }] },
    run,
  } as unknown as ComponentProps<typeof DatesAndFilesPanel>;
  expect(render(<DatesAndFilesPanel {...files} />)).toContain(
    "1 page with text",
  );
  const summary = render(
    <CallSummary
      call={call}
      application={null}
      company={null}
      confirmed={false}
      deadline={null}
      share={ownShare(call)}
      rate={{ kind: "ONE", rate: 70 }}
      aiOffered={false}
      excluded={false}
      onOpen={noop}
    />,
  );
  expect(summary).toContain("up to €50,000");
  expect(summary).toContain("€21,429");
  expect(summary).not.toContain(".57");
});
