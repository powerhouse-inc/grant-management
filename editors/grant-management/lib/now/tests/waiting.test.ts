import { describe, expect, it } from "vitest";
import { NOTHING_BLOCKS } from "../../call/requests.js";
import type { Blocking } from "../../call/requests.js";
import type { GrantsJobsProblem } from "../../grants-types.js";
import { strings } from "../../../ui/strings.js";
import {
  blockKey,
  routeOf,
  shownAsStopped,
  stoppedGroups,
  waitingRequests,
} from "../waiting.js";
import type { WaitingApplication, WaitingCall } from "../waiting.js";
import { blockText } from "../wording.js";
import { item } from "./item.js";

const NOW = "2027-03-01T09:00:00.000Z";
const minutesAgo = (minutes: number) =>
  new Date(Date.parse(NOW) - minutes * 60_000).toISOString();

function call(id: string, more: Partial<WaitingCall> = {}): WaitingCall {
  return {
    id,
    title: `Harbour Fund ${id}`,
    readAskedAt: null,
    fetchAskedAt: null,
    fetchWaitsFor: [],
    files: [],
    ...more,
  };
}

function application(
  id: string,
  more: Partial<WaitingApplication> = {},
): WaitingApplication {
  return {
    id,
    callId: "call-1",
    stage: "PREPARING",
    refreshAskedAt: null,
    draftAskedAt: null,
    matchRequestedAt: null,
    reviewAskedAt: null,
    ...more,
  };
}

const deleted: GrantsJobsProblem = {
  kind: "CONNECTION_MISSING",
  workflows: ["Grants: read call, when asked"],
  detail: "connection-9",
};

describe("the requests Now shows itself", () => {
  it("shows requests within their hour as running, and leaves later ones to the server", () => {
    const waiting = waitingRequests(
      {
        calls: [
          call("call-1", { readAskedAt: minutesAgo(2) }),
          call("call-2", { fetchAskedAt: minutesAgo(20) }),
          // After the hour, with nothing known to stop it, the server lists it.
          call("call-3", { readAskedAt: minutesAgo(61) }),
        ],
        applications: [
          application("app-1", {
            draftAskedAt: minutesAgo(8),
            matchRequestedAt: minutesAgo(4),
          }),
        ],
      },
      NOTHING_BLOCKS,
      NOW,
    );
    expect(
      waiting.map((each) => [each.key, each.state, each.title]),
    ).toStrictEqual([
      ["call-2:FETCH", "SLOW", "Harbour Fund call-2"],
      ["app-1:DRAFT", "SLOW", "Harbour Fund call-1"],
      ["app-1:MATCH", "RUNNING", "Harbour Fund call-1"],
      ["call-1:READING", "RUNNING", "Harbour Fund call-1"],
    ]);
    expect(waiting.every((each) => each.block === null)).toBe(true);
  });

  it("shows a stopped request at any age, first, with what stops it", () => {
    const blocking: Blocking = { ...NOTHING_BLOCKS, problems: [deleted] };
    const waiting = waitingRequests(
      {
        calls: [
          call("call-1", { readAskedAt: minutesAgo(1) }),
          call("call-2", { readAskedAt: minutesAgo(300), title: null }),
        ],
        applications: [
          application("app-1", { reviewAskedAt: minutesAgo(3) }),
          // No job answers a closed application, so its request isn't shown.
          application("app-2", { stage: "NO_GO", draftAskedAt: minutesAgo(1) }),
          application("app-3", { callId: null, refreshAskedAt: minutesAgo(4) }),
        ],
      },
      blocking,
      NOW,
    );
    expect(waiting.map((each) => each.key)).toStrictEqual([
      "call-2:READING",
      "call-1:READING",
      "app-3:REFRESH",
      "app-1:REVIEW",
    ]);
    expect(waiting[0]).toMatchObject({
      state: "NOT_FINISHED",
      title: null,
      block: { kind: "JOB", problem: deleted },
    });
    expect(waiting[2]).toMatchObject({ title: null, callId: null });
    expect(waiting[3]?.block).toBeNull();
  });

  it("groups stopped requests by reason and drops the server's item for them", () => {
    const refused = item("AI_NOT_WORKING", { what: "KEY_REFUSED" });
    const blocking: Blocking = {
      items: [refused],
      problems: [deleted],
      runtime: "RUNNING",
    };
    const waiting = waitingRequests(
      {
        calls: [
          call("call-1", { readAskedAt: minutesAgo(70) }),
          call("call-2", { readAskedAt: minutesAgo(5) }),
        ],
        applications: [application("app-1", { reviewAskedAt: minutesAgo(9) })],
      },
      blocking,
      NOW,
    );
    const groups = stoppedGroups(waiting);
    expect(
      groups.map((group) => [
        group.key,
        group.requests.map((each) => each.key),
      ]),
    ).toStrictEqual([
      [
        "job:CONNECTION_MISSING:Grants: read call, when asked",
        ["call-1:READING", "call-2:READING"],
      ],
      [`item:${refused.key}`, ["app-1:REVIEW"]],
    ]);
    expect(blockKey({ kind: "RUNTIME_OFF" })).toBe("runtime");
    const late = item("REQUEST_NOT_FINISHED", {
      what: "READING",
      documentId: "call-1",
    });
    expect(shownAsStopped(late, waiting)).toBe(true);
    expect(shownAsStopped({ ...late, documentId: "call-9" }, waiting)).toBe(
      false,
    );
    expect(shownAsStopped({ ...late, what: "FETCH" }, waiting)).toBe(false);
    expect(shownAsStopped(refused, waiting)).toBe(false);
    // A request nothing stops isn't shown as stopped.
    const running = waitingRequests(
      {
        calls: [call("call-1", { readAskedAt: minutesAgo(70) })],
        applications: [],
      },
      NOTHING_BLOCKS,
      NOW,
    );
    expect(shownAsStopped(late, running)).toBe(false);
  });

  it("opens a draft and a review on the application, the rest on the call", () => {
    const [read, fetch] = waitingRequests(
      {
        calls: [
          call("call-1", {
            readAskedAt: minutesAgo(1),
            fetchAskedAt: minutesAgo(2),
          }),
        ],
        applications: [],
      },
      NOTHING_BLOCKS,
      NOW,
    );
    expect(routeOf(fetch)).toStrictEqual({
      screen: "call",
      callId: "call-1",
      applicationId: null,
    });
    expect(routeOf(read)).toMatchObject({ screen: "call" });
    const onApplication = waitingRequests(
      {
        calls: [],
        applications: [
          application("app-1", { draftAskedAt: minutesAgo(1) }),
          application("app-2", { refreshAskedAt: minutesAgo(1) }),
          application("app-3", { callId: null, refreshAskedAt: minutesAgo(1) }),
        ],
      },
      NOTHING_BLOCKS,
      NOW,
    );
    expect(onApplication.map(routeOf)).toStrictEqual([
      { screen: "application", applicationId: "app-1" },
      { screen: "call", callId: "call-1", applicationId: "app-2" },
      { screen: "application", applicationId: "app-3" },
    ]);
    expect(
      routeOf({ ...onApplication[0], applicationId: null, callId: null }),
    ).toBeNull();
  });
});

describe("a write-back waiting to be sent", () => {
  const decided = application("app-1", {
    stage: "DECIDED",
    writeBackAskedAt: minutesAgo(3),
  });

  it("shows on a decided application, and opens the application", () => {
    const [waiting] = waitingRequests(
      { calls: [call("call-1")], applications: [decided] },
      NOTHING_BLOCKS,
      NOW,
    );
    expect(waiting).toMatchObject({
      key: "app-1:WRITE_BACK",
      kind: "WRITE_BACK",
      state: "RUNNING",
      title: "Harbour Fund call-1",
      block: null,
    });
    expect(routeOf(waiting)).toStrictEqual({
      screen: "application",
      applicationId: "app-1",
    });
  });

  it("is left out when the drive has no vault, since no job sends it", () => {
    expect(
      waitingRequests(
        { calls: [], applications: [decided], hasVault: false },
        NOTHING_BLOCKS,
        NOW,
      ),
    ).toEqual([]);
  });

  it("says when its workflow is missing, and needs no model", () => {
    const missing: Blocking = {
      ...NOTHING_BLOCKS,
      runtime: "RUNNING",
      items: [
        item("JOBS_NOT_SET_UP", { text: "Grants: give back to the vault" }),
        item("AI_NOT_WORKING", { what: "KEY_REFUSED" }),
      ],
    };
    const [waiting] = waitingRequests(
      { calls: [], applications: [decided] },
      missing,
      NOW,
    );
    expect(waiting.block).toMatchObject({
      kind: "ITEM",
      item: { kind: "JOBS_NOT_SET_UP" },
    });
    const refused: Blocking = { ...missing, items: [missing.items[1]] };
    expect(
      waitingRequests({ calls: [], applications: [decided] }, refused, NOW)[0]
        .block,
    ).toBeNull();
  });
});

describe("the requests asked on the Company screen", () => {
  it("shows a company's facts and an evidence file's reading, hiding a personal file's title", () => {
    const waiting = waitingRequests(
      {
        calls: [],
        applications: [],
        companies: [
          {
            id: "company-1",
            name: "Lumen Tools d.o.o.",
            factsAskedAt: minutesAgo(4),
          },
          { id: "company-2", name: "Quiet Co.", factsAskedAt: null },
        ],
        evidence: [
          {
            id: "file-1",
            companyId: "company-1",
            title: "Register extract",
            readAskedAt: minutesAgo(2),
          },
          {
            id: "file-2",
            companyId: "company-1",
            title: "CV of a person",
            personal: true,
            readAskedAt: minutesAgo(1),
          },
          { id: "file-3", companyId: "company-1", readAskedAt: null },
        ],
      },
      NOTHING_BLOCKS,
      NOW,
    );
    expect(
      waiting.map((each) => [each.key, each.title, each.companyId]),
    ).toStrictEqual([
      ["company-1:FACTS", "Lumen Tools d.o.o.", "company-1"],
      ["file-1:FILE_READING", "Register extract", "company-1"],
      ["file-2:FILE_READING", null, "company-1"],
    ]);
    expect(waiting.map(routeOf)).toStrictEqual([
      { screen: "company", companyId: "company-1" },
      { screen: "company", companyId: "company-1" },
      { screen: "company", companyId: "company-1" },
    ]);
    expect(routeOf({ ...waiting[0], companyId: null })).toBeNull();
  });

  it("says what stops them: they need a model and their own workflows", () => {
    const blocking: Blocking = {
      items: [item("AI_LIMIT_REACHED")],
      problems: [
        {
          kind: "RUNS_FAILING",
          workflows: ["Grants: read evidence"],
          detail: null,
        },
      ],
      runtime: "RUNNING",
    };
    const waiting = waitingRequests(
      {
        calls: [],
        applications: [],
        companies: [
          {
            id: "company-1",
            name: "Lumen Tools d.o.o.",
            factsAskedAt: minutesAgo(90),
          },
        ],
        evidence: [
          { id: "file-1", companyId: "company-1", readAskedAt: minutesAgo(3) },
        ],
      },
      blocking,
      NOW,
    );
    expect(waiting.map((each) => [each.key, each.block?.kind])).toStrictEqual([
      ["company-1:FACTS", "ITEM"],
      ["file-1:FILE_READING", "JOB"],
    ]);
    const late = item("REQUEST_NOT_FINISHED", {
      what: "FACTS",
      documentId: "company-1",
    });
    expect(shownAsStopped(late, waiting)).toBe(true);
  });
});

describe("why a request can't run", () => {
  const flows = strings.workflows;

  it("says no workflows run here", () => {
    expect(blockText({ kind: "RUNTIME_OFF" })).toBe(flows.runtimeOff);
  });

  it("names the troubled workflow, what the server said, and who fixes it", () => {
    const failing: GrantsJobsProblem = {
      kind: "RUNS_FAILING",
      workflows: ["Grants: draft"],
      detail: "Step 2 timed out",
    };
    expect(blockText({ kind: "JOB", problem: failing })).toBe(
      "The latest runs of “Grants: draft” all failed. The server said: Step 2 timed out. " +
        flows.adminFixes,
    );
    // A deleted connection's id means nothing to a person, so it isn't quoted.
    expect(blockText({ kind: "JOB", problem: deleted })).toBe(
      `Uses a connection that was deleted: “Grants: read call, when asked”. Pick a connection for the steps in Workflow Studio and publish, or run the seed again. ${flows.adminFixes}`,
    );
    expect(
      blockText({ kind: "JOB", problem: { ...failing, detail: null } }),
    ).toBe(
      `The latest runs of “Grants: draft” all failed. ${flows.adminFixes}`,
    );
    // The server's own stop is kept.
    expect(
      blockText({ kind: "JOB", problem: { ...failing, detail: "Refused! " } }),
    ).toContain("The server said: Refused! An admin");
  });

  it("uses the Now item's words, and the limit's own for the limit", () => {
    expect(blockText({ kind: "ITEM", item: item("AI_LIMIT_REACHED") })).toBe(
      strings.now.words.aiLimit,
    );
    expect(strings.now.words.aiLimit).toContain("Reading calls");
    expect(
      blockText({
        kind: "ITEM",
        item: item("JOBS_NOT_SET_UP", {
          count: 1,
          text: "Grants: review",
        }),
      }),
    ).toContain("Grants: review");
  });
});
