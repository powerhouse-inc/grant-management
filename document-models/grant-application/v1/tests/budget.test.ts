import { describe, expect, it } from "vitest";
import { InvalidAmount, LineNotFound, WrongStage } from "../errors.js";
import {
  actions,
  answering,
  at,
  bob,
  considering,
  job,
  noGo,
  pack,
  preparing,
  ready,
  refused,
  run,
  submitted,
} from "./fixtures.js";

const line = (id: string, amount: number, eligible = true) =>
  bob(
    actions.setBudgetLine({
      id,
      category: "Staff",
      description: `Line ${id}`,
      amount,
      eligible,
    }),
  );

/** Every stage in which the budget can't change. */
const frozen = () => [considering(), noGo(), submitted(), answering()];

describe("Grant Application v1 budget", () => {
  it("adds a line, changes it in place, and removes it", () => {
    const two = run(
      preparing(),
      line("line-1", 1000),
      line("line-2", 0, false),
    );
    expect(two.state.global.budget).toStrictEqual([
      {
        id: "line-1",
        category: "Staff",
        description: "Line line-1",
        amount: 1000,
        eligible: true,
      },
      {
        id: "line-2",
        category: "Staff",
        description: "Line line-2",
        amount: 0,
        eligible: false,
      },
    ]);
    const changed = run(two, line("line-1", 1500.5));
    expect(
      changed.state.global.budget.map((each) => each.amount),
    ).toStrictEqual([1500.5, 0]);
    const removed = run(
      changed,
      bob(actions.removeBudgetLine({ id: "line-1" })),
    );
    expect(removed.state.global.budget.map((each) => each.id)).toStrictEqual([
      "line-2",
    ]);
  });

  it("stores the amount we ask for, zero included", () => {
    const document = run(
      preparing(),
      bob(actions.setRequested({ requested: 0 })),
    );
    expect(document.state.global.requested).toBe(0);
  });

  it("empties the checks on every change", () => {
    const checked = run(ready(), line("line-1", 1000));
    expect(checked.state.global.checkedAt).toBeNull();
    const again = run(
      checked,
      job(actions.recordChecks({ findings: [], at: at(10) })),
      bob(actions.addPackage(pack("pkg-2", "REVIEW"))),
    );
    expect(again.state.global.packages.at(-1)?.outdated).toBe(false);
    for (const change of [
      line("line-1", 900),
      bob(actions.removeBudgetLine({ id: "line-1" })),
      bob(actions.setRequested({ requested: 500 })),
    ]) {
      expect(again.state.global.checkedAt).toBe(at(10));
      const changed = run(again, change);
      expect(changed.state.global.checkedAt).toBeNull();
      expect(changed.state.global.packages.every((each) => each.outdated)).toBe(
        true,
      );
    }
  });

  it("refuses a negative amount", () => {
    refused(preparing(), line("line-1", -1), InvalidAmount);
    refused(
      preparing(),
      bob(actions.setRequested({ requested: -0.01 })),
      InvalidAmount,
    );
  });

  it("refuses to remove a line that is not there", () => {
    refused(
      preparing(),
      bob(actions.removeBudgetLine({ id: "line-9" })),
      LineNotFound,
    );
  });

  it("changes only while the application is being prepared", () => {
    for (const document of frozen()) {
      refused(document, line("line-1", 1000), WrongStage);
      refused(
        document,
        bob(actions.removeBudgetLine({ id: "line-1" })),
        WrongStage,
      );
      refused(
        document,
        bob(actions.setRequested({ requested: 500 })),
        WrongStage,
      );
    }
  });
});
