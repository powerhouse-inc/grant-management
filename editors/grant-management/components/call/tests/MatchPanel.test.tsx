import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { ComponentProps } from "react";
import { NOTHING_BLOCKS } from "../../../lib/call/requests.js";
import { item } from "../../../lib/now/tests/item.js";
import type { ApplicationState } from "../../../lib/call/types.js";
import { MatchPanel } from "../MatchPanel.js";

vi.mock("../../vault/VaultLink.js", () => ({ VaultLink: () => null }));
const at = "2026-03-01T00:00:00.000Z";
const call = {
  version: 3,
  reading: "READ",
  readingProblem: null,
  aiRule: null,
} as const;
const match: NonNullable<ApplicationState["match"]> = {
  role: "ALONE",
  verdict: "MATCH",
  callVersion: 3,
  madeAt: at,
  model: "reader",
  summary: "Open to see this.",
  reasons: [],
  toMatch: [],
};
const show = (
  state: Partial<ApplicationState>,
  props: Partial<ComponentProps<typeof MatchPanel>> = {},
) =>
  renderToStaticMarkup(
    <MatchPanel
      application={{
        role: "ALONE",
        aiRule: "NOT_STATED",
        judgements: [],
        match: null,
        matchProblem: null,
        matchRequestedAt: null,
        ...state,
      }}
      call={call}
      now={at}
      blocking={NOTHING_BLOCKS}
      excluded={false}
      busy={false}
      onRequest={() => {}}
      {...props}
    />,
  );
it("offers the first check, shows progress and explains failures", () => {
  expect(show({})).toContain("Check match");
  const pending = show({ matchRequestedAt: at });
  expect(pending).toContain("Checking the match…");
  expect(
    show({ matchRequestedAt: at }, { now: "2026-03-01T00:06:00.000Z" }),
  ).toContain("taking longer");
  for (const now of ["2026-03-01T00:06:00.000Z", "2026-03-01T01:01:00.000Z"]) {
    expect(show({ matchRequestedAt: at }, { now })).toContain("Try again");
  }
  expect(
    show({ matchRequestedAt: at }, { now: "2026-03-01T01:01:00.000Z" }),
  ).toContain("didn’t finish");
  const failed = show({ matchProblem: { code: "NO_VAULT", at } });
  expect(failed).toContain("No vault");
  expect(failed).toContain("Try again");
});
it.each(["MATCH", "NO_MATCH"] as const)(
  "labels %s in words and flags a newer reading",
  (verdict) => {
    const html = show({
      match: {
        ...match,
        verdict,
        callVersion: 2,
      },
    });
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain(verdict.replace("_", " "));
    expect(html).toContain(
      verdict === "MATCH" ? 'data-tone="green"' : 'data-tone="red"',
    );
    expect(html).toContain("The call has changed");
    expect(html).toContain("Check again");
    expect(html).not.toContain("Open to see this.");
  },
);

it.each([
  "Grants: match, when asked",
  "Grants: match, after reading",
  "Grants: match, when its call is set",
])("explains a missing workflow %s", (name) => {
  const blocking = {
    ...NOTHING_BLOCKS,
    items: [item("JOBS_NOT_SET_UP", { text: name, count: 1 })],
  };
  const html = show({ matchRequestedAt: at }, { blocking });
  expect(html).toContain("checking matches");
  expect(html).not.toContain("Checking the match…");
});

it("flags a different role and failed readings even at the same version", () => {
  expect(show({ match, role: "PARTNER" })).toContain(
    "different applicant role",
  );
  expect(show({ match }, { call: { ...call, reading: "FAILED" } })).toContain(
    "earlier reading",
  );
  expect(
    show({ match }, { call: { ...call, readingProblem: "BAD_ANSWER" } }),
  ).toContain("earlier reading");
});

it("explains a ban and hides the old stamp and actions", () => {
  for (const html of [
    show({ match, aiRule: "BANNED" }),
    show(
      { match },
      { call: { ...call, aiRule: { rule: "BANNED", source: null } } },
    ),
  ]) {
    expect(html).toContain("AI is banned");
    expect(html).not.toContain("<button");
  }
});

it("explains a disabled check to someone outside the list", () => {
  const html = show({}, { onRequest: undefined });
  expect(html).toContain("disabled");
  expect(html).toContain("people list");
});

it("puts exclusions and conflicting human judgements beside the verdict", () => {
  expect(show({ match })).toContain("chances of winning");
  expect(show({ match }, { excluded: true })).toContain("marked Excluded");
  const checked: NonNullable<ApplicationState["match"]> = {
    ...match,
    reasons: [
      {
        id: "r",
        itemId: "c",
        about: "CONDITION",
        outcome: "MET",
        text: "Registered",
        why: "",
        sources: [],
      },
    ],
  };
  const judgement: ApplicationState["judgements"][number] = {
    id: "j",
    conditionId: "c",
    outcome: "NOT_MET",
    madeBy: "PERSON",
    why: "Not registered",
    sources: [],
  };
  expect(show({ match: checked, judgements: [judgement] })).toContain(
    "judged a condition differently",
  );
  expect(
    show({ match: checked, judgements: [{ ...judgement, madeBy: "MODEL" }] }),
  ).not.toContain("judged a condition differently");
});
