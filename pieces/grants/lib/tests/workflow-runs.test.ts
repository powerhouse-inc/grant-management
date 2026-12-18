import { runWorkflow } from "@powerhousedao/reactor-workflow/testing";
import { describe, expect, it } from "vitest";
import { PIECES, WORKFLOWS, type PlannedWorkflow } from "../workflows.js";

const byKey = (key: string) => {
  const found = WORKFLOWS.find((each) => each.key === key);
  if (found === undefined) throw new Error(`No workflow ${key}.`);
  return found;
};

/** The plan as the runtime reads a published workflow, with step keys as ids. */
function definitionOf(plan: PlannedWorkflow) {
  return {
    name: plan.name,
    trigger: {
      id: "trigger",
      pieceName: PIECES[plan.trigger.piece],
      pieceVersion: "1.0.0",
      triggerName: plan.trigger.name,
      config: plan.trigger.config,
    },
    steps: plan.steps.map((step) => ({
      id: step.key,
      key: step.key,
      name: step.title,
      pieceName: PIECES[step.piece],
      pieceVersion: "1.0.0",
      actionName: step.name,
      config: step.config,
      ...(step.retry ? { retry: step.retry } : {}),
    })),
    edges: plan.edges.map((edge, index) => ({
      id: `edge-${index}`,
      from: edge.from,
      to: edge.to,
      port: edge.port,
    })),
  };
}

type Execution = { step: { key: string; actionName: string }; config: unknown };

/** Runs a plan with jobs that answer as `act` says, and lists what ran. */
async function run(
  plan: PlannedWorkflow,
  act: (key: string, config: Record<string, unknown>) => unknown,
) {
  const ran: string[] = [];
  const result = await runWorkflow({
    definition: definitionOf(plan),
    triggerPayload: {},
    sleep: () => Promise.resolve(),
    executor: {
      execute: (execution: Execution) => {
        const given = execution.config;
        const config: Record<string, unknown> =
          typeof given === "object" && given !== null
            ? Object.fromEntries(Object.entries(given))
            : {};
        ran.push(execution.step.key);
        try {
          return Promise.resolve({ output: act(execution.step.key, config) });
        } catch (error) {
          return Promise.reject(
            error instanceof Error ? error : new Error(String(error)),
          );
        }
      },
    },
  });
  return { result, ran };
}

describe("a morning run", () => {
  it("reads every source and runs every later job when one source fails", async () => {
    const { result, ran } = await run(byKey("morning"), (key, config) => {
      if (key === "sources") return { sources: ["north", "harbour", "east"] };
      if (key === "source" && config.sourceId === "harbour") {
        throw new Error("The source didn't answer in 900 s.");
      }
      return { value: config.value ?? null };
    });
    expect(result.status).toBe("SUCCEEDED");
    expect(ran.filter((key) => key === "source")).toHaveLength(3);
    for (const job of ["openCalls", "suggest", "results", "cleanUp"]) {
      expect(ran, job).toContain(job);
    }
  });

  it("still runs the later jobs when the list of sources can't be looped", async () => {
    const { result, ran } = await run(byKey("morning"), (key) =>
      key === "sources" ? { sources: "not a list" } : {},
    );
    expect(result.status).toBe("SUCCEEDED");
    expect(ran).toEqual(
      expect.arrayContaining(["openCalls", "suggest", "results", "cleanUp"]),
    );
  });
});

describe("a remind run", () => {
  const outbox = [
    "a@company.example",
    "b@company.example",
    "c@company.example",
  ].map((to) => ({
    from: "grants@company.example",
    to,
    subject: "Due",
    body: "…",
  }));

  it("sends the other mails when one can't be sent", async () => {
    const sent: string[] = [];
    const { result } = await run(byKey("remind"), (key, config) => {
      if (key === "remind") return { outbox };
      if (key === "send") {
        if (config.to === "b@company.example") {
          throw new Error("SMTP: connection refused");
        }
        sent.push(String(config.to));
      }
      return {};
    });
    expect(result.status).toBe("SUCCEEDED");
    expect(sent).toEqual(["a@company.example", "c@company.example"]);
  });

  it("tries a mail again before giving up on it", async () => {
    let tries = 0;
    const sent: string[] = [];
    const { result } = await run(byKey("remind"), (key, config) => {
      if (key === "remind") return { outbox: outbox.slice(0, 1) };
      if (key === "send") {
        tries += 1;
        if (tries < 3) throw new Error("SMTP: 421 try again later");
        sent.push(String(config.to));
      }
      return {};
    });
    expect(result.status).toBe("SUCCEEDED");
    expect(tries).toBe(3);
    expect(sent).toEqual(["a@company.example"]);
  });
});
