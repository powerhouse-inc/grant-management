import { describe, expect, it } from "vitest";
import type { GrantsNow, GrantsNowItem } from "../../grants-types.js";
import { workflowStatus } from "../workflow-status.js";

const studio = { slug: "team-flows", name: "Team flows" };

function item(kind: GrantsNowItem["kind"]): GrantsNowItem {
  return { key: kind, kind } as GrantsNowItem;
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
    const needs = [{ name: "Grants", problem: "Paste your OpenRouter API key." }];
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
});
