import { describe, expect, it } from "vitest";
import type {
  GrantsJobsProblem,
  GrantsNow,
  GrantsNowItem,
} from "../../grants-types.js";
import {
  GRANTS_NOW_QUERY,
  GRANTS_NOW_QUERY_WITHOUT_HEALTH,
  lacksJobHealth,
} from "../../grants-types.js";
import { problemOf } from "../../server.js";
import { workflowStatus } from "../workflow-status.js";

const studio = { slug: "team-flows", name: "Team flows" };

function item(kind: GrantsNowItem["kind"]): GrantsNowItem {
  return { key: kind, kind } as GrantsNowItem;
}

function problem(
  kind: GrantsJobsProblem["kind"],
  workflows = ["Grants: morning"],
): GrantsJobsProblem {
  return { kind, workflows, detail: null };
}

function answer(
  jobs: Partial<GrantsNow["jobs"]>,
  items: GrantsNowItem[] = [],
): GrantsNow {
  return {
    now: "2027-03-10T08:00:00.000Z",
    jobs: {
      known: true,
      planned: 10,
      running: 10,
      studios: [studio],
      needs: [],
      runtime: "RUNNING",
      problems: [],
      ...jobs,
    },
    items,
  };
}

describe("the top bar's workflow status", () => {
  it("checks until the server answers, and can't tell when it couldn't look", () => {
    expect(workflowStatus(undefined).state).toBe("CHECKING");
    expect(workflowStatus(answer({ known: false, running: 0 }))).toEqual({
      state: "UNKNOWN",
      studios: [studio],
    });
  });

  it("is ready only when every workflow is on and nothing stops or limits them", () => {
    const ready = workflowStatus(answer({}, [item("DEADLINE")]));
    expect(ready).toMatchObject({ state: "READY", planned: 10, running: 10 });
    expect(ready.state === "READY" && ready.problems).toEqual([]);
  });

  it("says stopped when a workflow is off or the AI service refuses, and puts that first", () => {
    expect(
      workflowStatus(answer({ running: 8 }, [item("JOBS_NOT_SET_UP")])),
    ).toMatchObject({ state: "STOPPED", running: 8 });
    const refused = workflowStatus(
      answer({}, [item("JOBS_OUT_OF_DATE"), item("AI_NOT_WORKING")]),
    );
    expect(refused.state).toBe("STOPPED");
    expect(
      refused.state === "STOPPED" && refused.problems.map((p) => p.kind),
    ).toEqual(["AI_NOT_WORKING", "JOBS_OUT_OF_DATE"]);
  });

  it("says what to fill in when a connection the jobs use hasn't passed its check", () => {
    const needs = [
      { name: "Grants", problem: "Paste your OpenRouter API key." },
    ];
    const setup = workflowStatus(answer({ needs }, [item("JOBS_OUT_OF_DATE")]));
    expect(setup).toMatchObject({ state: "SETUP", needs });
    // A workflow that is off is still the bigger problem.
    expect(workflowStatus(answer({ needs, running: 9 })).state).toBe("STOPPED");
  });

  it("says limited when the jobs run an older version or reached the AI limit", () => {
    expect(workflowStatus(answer({}, [item("JOBS_OUT_OF_DATE")])).state).toBe(
      "LIMITED",
    );
    expect(workflowStatus(answer({}, [item("AI_LIMIT_REACHED")])).state).toBe(
      "LIMITED",
    );
  });

  it("says stopped when this server runs no workflows, a schedule stopped firing or the publisher lost access", () => {
    const off = workflowStatus(answer({ runtime: "OFF" }));
    expect(off).toMatchObject({ state: "STOPPED", runtime: "OFF" });
    for (const kind of ["TRIGGER_FAILED", "ACCESS_DENIED"] as const) {
      const stopped = workflowStatus(
        answer({ problems: [problem(kind), problem("PLAN_OUTDATED")] }),
      );
      expect(stopped.state, kind).toBe("STOPPED");
      expect(
        stopped.state === "STOPPED" && stopped.jobProblems.map((p) => p.kind),
      ).toEqual([kind, "PLAN_OUTDATED"]);
    }
    // A server that can't say whether it runs them is not called stopped.
    expect(workflowStatus(answer({ runtime: "UNKNOWN" })).state).toBe("READY");
  });

  it("asks for setup when a connection was deleted or a workflow's runs keep failing, naming the workflow", () => {
    for (const kind of ["CONNECTION_MISSING", "RUNS_FAILING"] as const) {
      const setup = workflowStatus(
        answer({ problems: [problem(kind, ["Grants: remind"])] }),
      );
      expect(setup).toMatchObject({
        state: "SETUP",
        jobProblems: [{ kind, workflows: ["Grants: remind"] }],
      });
    }
  });

  it("says outdated when a workflow was built from an older plan, and limited when a job runs twice", () => {
    const outdated = workflowStatus(
      answer({ problems: [problem("PLAN_OUTDATED")] }),
    );
    expect(outdated).toMatchObject({ state: "LIMITED", outdated: true });
    expect(
      workflowStatus(answer({}, [item("JOBS_OUT_OF_DATE")])),
    ).toMatchObject({ state: "LIMITED", outdated: true });
    const twice = workflowStatus(
      answer({
        problems: [
          problem("DUPLICATE", ["Grants: morning", "Grants: suggest"]),
        ],
      }),
    );
    expect(twice).toMatchObject({ state: "LIMITED", outdated: false });
  });
});

describe("a server older than the runtime's health (ADR 0036)", () => {
  /** How Apollo refuses a field the server's schema lacks. */
  const refused = (field: string) =>
    Object.assign(new Error("GraphQL Error (Code: 400)"), {
      response: {
        status: 400,
        errors: [
          {
            message: `Cannot query field "${field}" on type "GrantsJobs".`,
            extensions: { code: "GRAPHQL_VALIDATION_FAILED" },
          },
        ],
      },
    });

  it("is told apart from other problems, so Now asks again without those fields", () => {
    expect(lacksJobHealth(problemOf(refused("runtime"), true).message)).toBe(
      true,
    );
    expect(lacksJobHealth(problemOf(refused("problems"), true).message)).toBe(
      true,
    );
    expect(lacksJobHealth(problemOf(refused("items"), true).message)).toBe(
      false,
    );
    expect(lacksJobHealth(undefined)).toBe(false);
    expect(GRANTS_NOW_QUERY).toContain("runtime problems");
    expect(GRANTS_NOW_QUERY_WITHOUT_HEALTH).not.toMatch(/runtime|problems/);
  });

  it("reads its answer as saying nothing of the runtime", () => {
    const older = answer({});
    delete older.jobs.runtime;
    delete older.jobs.problems;
    expect(workflowStatus(older)).toMatchObject({
      state: "READY",
      runtime: "UNKNOWN",
    });
  });
});
