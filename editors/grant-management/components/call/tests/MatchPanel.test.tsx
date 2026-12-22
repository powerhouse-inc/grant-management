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
  parts: null,
  toBuild: null,
  secondCheck: true,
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
it.each([
  ["MATCH", "MATCH", "green"],
  ["NO_MATCH", "NO MATCH", "red"],
  ["UNSURE", "NOT SURE YET", "amber"],
] as const)(
  "labels %s in words and flags a newer reading",
  (verdict, words, tone) => {
    const html = show({
      match: {
        ...match,
        verdict,
        callVersion: 2,
      },
    });
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain(words);
    expect(html).toContain(`data-tone="${tone}"`);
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
        proof: null,
        settledBy: null,
        advances: null,
        nextStep: null,
        objection: null,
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

const reason = (
  about: NonNullable<ApplicationState["match"]>["reasons"][number]["about"],
  outcome: NonNullable<ApplicationState["match"]>["reasons"][number]["outcome"],
  text = "",
) => ({
  id: about + text,
  itemId: text || about,
  about,
  outcome,
  text,
  why: "",
  sources: [],
  proof: null,
  settledBy: null,
  advances: null,
  nextStep: null,
  objection: null,
});

it("says beside NO MATCH what fails and what nobody could confirm", () => {
  const html = show({
    match: {
      ...match,
      verdict: "NO_MATCH",
      reasons: [
        reason("CONDITION", "UNCLEAR", "Has three staff"),
        reason("CONDITION", "TO_DO", "Create an account"),
        reason("CONDITION", "NOT_MET", "Registered in Portugal"),
        reason("FIT", "NOT_MET", "The question as the model was asked it"),
        reason("CRITERION", "NOT_MET", "Reach"),
      ],
    },
  });
  expect(html.indexOf("You don’t meet")).toBeLessThan(
    html.indexOf("Registered in Portugal"),
  );
  expect(html).toContain("Technology that can deliver this grant");
  expect(html).not.toContain("as the model was asked it");
  expect(html.indexOf("We couldn’t confirm")).toBeLessThan(
    html.indexOf("Has three staff"),
  );
  for (const absent of ["Create an account", "Reach", "more under Reasons"])
    expect(html).not.toContain(absent);
});

it("keeps the card short and shows no gaps beside MATCH", () => {
  const reasons = ["One", "Two", "Three", "Four", "Five"].map((text) =>
    reason("CONDITION", "UNCLEAR", text),
  );
  const html = show({ match: { ...match, verdict: "UNSURE", reasons } });
  expect(html).toContain("Three");
  expect(html).not.toContain("Four");
  expect(html).toContain("and 2 more under Reasons");
  expect(
    show({
      match: { ...match, reasons: [reason("CRITERION", "NOT_MET", "Reach")] },
    }),
  ).not.toContain("You don’t meet");
});

it("offers a new check for one made before answers were tested twice", () => {
  const html = show({
    match: { ...match, secondCheck: null, reasons: [reason("FIT", "MET")] },
  });
  expect(html).toContain("tested each answer a second time");
  expect(html).toContain("Check again");
  expect(
    show({ match: { ...match, reasons: [reason("FIT", "MET")] } }),
  ).not.toContain("Check again");
});

it("treats a step a person says can't be done as a disagreement", () => {
  const checked = {
    ...match,
    reasons: [reason("CONDITION", "TO_DO", "c")],
  };
  const judged = (outcome: "NOT_MET" | "TO_DECLARE") => [
    {
      id: "j",
      conditionId: "c",
      outcome,
      madeBy: "PERSON" as const,
      why: "",
      sources: [],
    },
  ];
  expect(show({ match: checked, judgements: judged("NOT_MET") })).toContain(
    "judged a condition differently",
  );
  expect(
    show({ match: checked, judgements: judged("TO_DECLARE") }),
  ).not.toContain("judged a condition differently");
});
