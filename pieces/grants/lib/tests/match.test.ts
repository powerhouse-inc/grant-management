import { expect, it, vi } from "vitest";
import { match, waitingForReading } from "../jobs/match.js";
import { refreshApplication } from "../jobs/refresh-application.js";
import { PEOPLE, scene } from "./scene.js";
import { TYPES } from "../documents.js";
import {
  COMPANY_DRIVE,
  SETTINGS,
  APPLICATION,
  CALL,
  COMPANY,
  asAlice,
  NOW,
  OPEN,
  PRIVATE,
} from "./world.js";

const plan = { queries: ["battery storage", "battery storage", "solar"] };
const note = {
  id: "grid",
  title: "Grid trials",
  text: "We operate grid batteries.",
  topics: [],
};
const evidence = { key: "note:grid", page: 1, words: note.text };
function setup() {
  // Without a country fact no coded test settles c1, so the model answers it.
  const w = scene({ callRule: "NOT_STATED", country: null }).act(
    "settings",
    asAlice(SETTINGS.setVaultDrive({ vaultDriveId: "vault" })),
    asAlice(
      SETTINGS.keepFromModels({ id: "keep", documentId: "closed", at: NOW }),
    ),
  );
  w.notes = [note, note, { ...note, id: "closed", text: "Withheld notes" }];
  return w;
}
const reason = (id: string, about = "CONDITION") => ({
  id,
  about,
  outcome: "MET",
  why: "Supported by our records.",
  sources: [evidence],
});
const answer = {
  verdict: "NO_MATCH",
  summary: "Check the letter.",
  parts: [{ name: "Grid control", does: "Runs the pilot's batteries." }],
  toBuild: ["A link to the funder's meters."],
  reasons: [
    {
      ...reason("c1"),
      sources: [
        {
          key: "fact:company-activity",
          page: 1,
          words: "Battery storage systems",
        },
      ],
    },
    reason("c2"),
    reason("c3"),
    {
      ...reason("fit", "FIT"),
      sources: [evidence, { key: "call", page: 1, words: "Northwind Fund" }],
    },
    reason("funder-gain", "FUNDER_GAIN"),
    { ...reason("company-gain", "COMPANY_GAIN"), advances: "Grid trials" },
  ],
};
/** The second check, with the answers it finds false and what speaks against them. */
const second = (
  refuted: Record<string, string> = {},
  more: Record<string, unknown> = {},
) => ({
  verdict: null,
  summary: "",
  checks: answer.reasons.map(({ about, id }) => ({
    about,
    id,
    holds: !(id in refuted),
    against: refuted[id] ?? null,
  })),
  ...more,
});
/** The stored reason for one item of the call. */
const on = (
  itemId: string,
  state: ReturnType<ReturnType<typeof setup>["application"]>,
) => state.match?.reasons.find((r) => r.itemId === itemId);

it("tells every ask what the funder wants, as the reading found it", async () => {
  const w = setup().reply(plan, answer, second());
  const wants = "It wants pilots that others can copy.";
  w.act(
    "call",
    CALL.recordReading({
      conditions: [],
      requirements: [],
      criteria: [],
      points: [
        {
          kind: "AIM",
          text: wants,
          source: { fileId: "f1", page: 1, words: "clean energy storage" },
        },
      ],
      readWith: "main-model-1",
    }),
  );
  await match(w.ports, "application");
  expect(w.sent.length).toBeGreaterThan(0);
  for (const { user } of w.sent) expect(user).toContain(wants);
});

it("checks on SET_CALL under not stated, using only eligible notes and facts, and logs every ask", async () => {
  const w = setup().reply(plan, answer, second());
  const search = vi.spyOn(w.ports.vault, "search");
  await match(w.ports, "application");
  const queries = search.mock.calls.map((args) => args[1]);
  expect(queries.length).toBeGreaterThanOrEqual(6);
  expect(new Set(queries).size).toBe(queries.length);
  expect(queries).toContain("Northwind Storage d.o.o. organisation identity");
  expect(queries).toContain("Northwind Storage d.o.o. products");
  expect(w.sent[0].user).not.toContain("Northwind Storage");
  expect(w.sent[1].user.match(/key=note:grid/g)).toHaveLength(1);
  expect(w.sent[1].user).not.toContain("Withheld notes");
  const state = w.application("application");
  expect(w.settings("settings").spending).toEqual([
    { month: "2027-03", eur: 0.75 },
  ]);
  expect(state.aiUses.map((x) => x.purpose)).toEqual([
    "JUDGE",
    "JUDGE",
    "JUDGE",
  ]);
  expect(state.match).toMatchObject({
    verdict: "MATCH",
    callVersion: w.call("call").version,
    toMatch: [],
    madeAt: NOW,
  });
  expect(state.match?.reasons).toHaveLength(11);
  expect(
    state.match?.reasons.find((r) => r.about === "FIT")?.sources,
  ).toMatchObject([
    { kind: "VAULT", title: note.title, words: note.text },
    { kind: "CALL", title: "Clean energy storage pilots" },
  ]);
  expect(on("c1", state)?.sources[0].kind).toBe("FACT");
  expect(await match(w.ports, "application")).toEqual({
    skipped: "ALREADY_CHECKED",
  });
});
it.each([
  "missing",
  "bad quote",
  "call alone",
  "no fit",
  "nothing for the funder",
  "nothing for the company",
  "a fact called a step",
  "a gain called a step",
  "not met",
  "unclear",
])("cannot accept a proposed match with %s", async (problem) => {
  const reasons = structuredClone(answer.reasons);
  if (problem === "missing") reasons.shift();
  if (problem === "bad quote") reasons[0].sources = [{ ...evidence, page: 2 }];
  if (problem === "call alone")
    reasons[0].sources = [{ key: "call", page: 1, words: "Northwind Fund" }];
  if (problem === "no fit") reasons[3].outcome = "NOT_MET";
  if (problem === "nothing for the funder") reasons[4].outcome = "NOT_MET";
  if (problem === "nothing for the company") reasons[5].outcome = "UNCLEAR";
  // c1 tests the country the company is registered in.
  if (problem === "a fact called a step") reasons[0].outcome = "TO_DO";
  if (problem === "a gain called a step") reasons[4].outcome = "TO_DO";
  if (problem === "not met") reasons[0].outcome = "NOT_MET";
  if (problem === "unclear") reasons[0].outcome = "UNCLEAR";
  const w = setup().reply(
    plan,
    {
      ...answer,
      verdict: "MATCH",
      reasons,
    },
    // An answer without words to carry it is asked for them once.
    ...(problem === "bad quote" || problem === "call alone"
      ? [{ answers: [] }]
      : []),
    second(),
  );
  await match(w.ports, "application");
  const result = w.application("application").match;
  // A failure turns it down. A doubt leaves it open.
  expect(result?.verdict).toBe(
    ["no fit", "nothing for the funder", "not met"].includes(problem)
      ? "NO_MATCH"
      : "UNSURE",
  );
  expect(result?.toMatch).toEqual([]);
  // The model's summary is of its own answers, so it goes when code or a gap in them says otherwise.
  expect(result?.summary).toBe(
    [
      "bad quote",
      "call alone",
      "a fact called a step",
      "a gain called a step",
    ].includes(problem)
      ? ""
      : answer.summary,
  );
  if (problem === "bad quote")
    expect(on("c1", w.application("application"))).toMatchObject({
      outcome: "UNCLEAR",
      sources: [],
    });
});
it("ends a request with a problem code when nothing describes the company, and accepts a retry", async () => {
  const w = scene({ country: null }).act(
    "company",
    COMPANY.removeFact({ id: "company-activity" }),
  );
  w.act("application", asAlice(APPLICATION.requestMatch({ requestedAt: NOW })));
  await match(w.ports, "application");
  expect(w.application("application")).toMatchObject({
    matchProblem: { code: "NO_VAULT" },
    matchRequestedAt: null,
  });
  expect(w.sent).toHaveLength(0);
  w.act("settings", asAlice(SETTINGS.setVaultDrive({ vaultDriveId: "vault" })))
    .act("application", asAlice(APPLICATION.requestMatch({ requestedAt: NOW })))
    .reply(plan, answer, second());
  w.notes = [note];
  await match(w.ports, "application");
  expect(w.application("application").matchProblem).toBeNull();
  expect(w.application("application").match).not.toBeNull();
});
it("stops a banned application before either ask", async () => {
  const w = setup().act(
    "application",
    APPLICATION.setAiRule({ rule: "BANNED" }),
  );
  await match(w.ports, "application");
  expect(w.application("application").matchProblem).toBeNull();
  expect(w.sent).toHaveLength(0);
});
it("checks the ban again before sending notes", async () => {
  const w = setup();
  w.reply(() => {
    w.act("application", APPLICATION.setAiRule({ rule: "BANNED" }));
    return JSON.stringify(plan);
  });
  await match(w.ports, "application");
  expect(w.application("application").matchProblem).toBeNull();
  expect(w.sent).toHaveLength(1);
});

it("reports a vault failure without saving the service's response", async () => {
  const w = setup().reply(plan);
  vi.spyOn(w.ports.vault, "search").mockRejectedValue(
    new Error("private diagnostic"),
  );
  await match(w.ports, "application");
  const problem = w.application("application").matchProblem;
  expect(problem).toEqual({ code: "CHECK_FAILED", at: NOW });
});
it("checks spending again between the two asks", async () => {
  const w = setup().reply(plan);
  w.costEur = 100;
  await match(w.ports, "application");
  expect(w.sent).toHaveLength(1);
  expect(w.application("application").matchProblem?.code).toBe(
    "SPENDING_LIMIT",
  );
});
it("does not store a judgement after a ban during the final ask", async () => {
  const w = setup().reply(plan, () => {
    w.act("application", APPLICATION.setAiRule({ rule: "BANNED" }));
    return JSON.stringify(answer);
  });
  await match(w.ports, "application");
  expect(w.application("application").match).toBeNull();
  expect(w.application("application").matchProblem).toBeNull();
});

it("reports criteria and missing requirements without vetoing an otherwise supported match", async () => {
  const w = setup();
  const call = w.call("call");
  w.reply(
    plan,
    {
      ...answer,
      verdict: "MATCH",
      reasons: [
        ...answer.reasons,
        {
          ...reason(call.requirements[0].id, "REQUIREMENT"),
          outcome: "NOT_MET",
        },
        { ...reason(call.criteria[0].id, "CRITERION"), outcome: "NOT_MET" },
      ],
    },
    second(),
  );
  await match(w.ports, "application");
  expect(w.application("application").match?.verdict).toBe("MATCH");
  expect(
    w
      .application("application")
      .match?.reasons.filter((r) => r.outcome === "NOT_MET"),
  ).toHaveLength(2);
});

it("lets the funder's own words show what the funder gains, but not what we gain", async () => {
  const call = { key: "call", page: 1, words: "Northwind Fund" };
  const cite = (id: string) =>
    answer.reasons.map((r) => (r.id === id ? { ...r, sources: [call] } : r));
  const w = setup().reply(
    plan,
    { ...answer, reasons: cite("funder-gain") },
    second(),
  );
  await match(w.ports, "application");
  expect(w.application("application").match?.verdict).toBe("MATCH");
  const other = setup().reply(
    plan,
    {
      ...answer,
      reasons: cite("company-gain"),
    },
    { answers: [] },
    second(),
  );
  await match(other.ports, "application");
  expect(on("company-gain", other.application("application"))?.outcome).toBe(
    "UNCLEAR",
  );
});

it("lists a step as something to do, without evidence and without deciding the verdict", async () => {
  const reasons = structuredClone(answer.reasons);
  const step = reasons.find((r) => r.id === "c3")!;
  Object.assign(step, {
    outcome: "TO_DO",
    why: "Open an account on the portal.",
    sources: [],
  });
  const w = setup().reply(
    plan,
    {
      ...answer,
      verdict: "MATCH",
      summary: "The batteries suit the pilot.",
      reasons,
    },
    second(),
  );
  await match(w.ports, "application");
  const checked = w.application("application").match;
  expect(checked).toMatchObject({
    verdict: "MATCH",
    summary: "The batteries suit the pilot.",
  });
  expect(checked?.reasons.find((r) => r.itemId === "c3")).toMatchObject({
    outcome: "TO_DO",
    why: "Open an account on the portal.",
  });
});

it("plans from the company's overview, then gives each search its own best note", async () => {
  const w = setup();
  const own = Array.from({ length: 20 }, (_, i) => ({
    ...note,
    id: "own-" + i,
    title: "Own " + i,
  }));
  const theme = Array.from({ length: 30 }, (_, i) => ({
    ...note,
    id: "theme-" + i,
  }));
  w.notes = [...own, ...theme];
  // Every planned search ranks the same broad notes high. Only the last
  // one finds what it looks for, further down everyone else's list.
  const queries = ["grid control", "metering", "site access"];
  const search = vi
    .spyOn(w.ports.vault, "search")
    .mockImplementation((_, query) =>
      Promise.resolve(
        query === "site access"
          ? [theme[29], ...theme.slice(0, 19)]
          : queries.includes(query)
            ? theme.slice(0, 20)
            : own,
      ),
    );
  w.reply({ queries }, answer, second());
  await match(w.ports, "application");
  const asked = search.mock.calls.map((args) => args[1]).join("\n");
  for (const part of ["products", "backend", "frontend", "architecture"])
    expect(asked).toContain(part);
  // The plan is made knowing what the company has.
  expect(w.sent[0].user).toContain('label="Own 0');
  expect(w.sent[0].user.match(/key=note:own-/g)).toHaveLength(6);
  expect(w.sent[1].user.match(/key=note:own-/g)).toHaveLength(6);
  expect(w.sent[1].user.match(/key=note:theme-/g)).toHaveLength(18);
  expect(w.sent[1].user).toContain("key=note:theme-29 ");
  // Only a test of a fact is marked as one no step can satisfy.
  expect(w.sent[1].user).toContain('"mustAlreadyBeTrue":true');
});

it("keeps the best distinct notes and drops kept text", async () => {
  const secret = "The board keeps the trial site under wraps";
  const w = setup()
    .act(
      "settings",
      asAlice(SETTINGS.keepFromModels({ id: "secret", text: secret, at: NOW })),
    )
    .reply(plan, answer, second());
  w.notes = [
    { ...note, id: "private", text: secret },
    note,
    ...Array.from({ length: 25 }, (_, i) => ({ ...note, id: "trial-" + i })),
  ];
  await match(w.ports, "application");
  // Both sets of searches find the same nineteen, and none is sent twice.
  expect(w.sent[1].user.match(/key=note:/g)).toHaveLength(19);
  expect(w.sent[1].user).not.toContain(secret);
});
it.each(["application", "call", "company"])(
  "refuses a kept %s before asking",
  async (documentId) => {
    const w = setup().act(
      "settings",
      asAlice(SETTINGS.keepFromModels({ id: "kept", documentId, at: NOW })),
    );
    await match(w.ports, "application");
    expect(w.sent).toHaveLength(0);
    expect(w.application("application").matchProblem?.code).toBe("KEPT_TEXT");
  },
);
it("never reads a different drive's company into the model", async () => {
  const w = setup().drive("other").moveTo("other", "company");
  await match(w.ports, "application");
  expect(w.sent).toHaveLength(0);
  expect(w.application("application").matchProblem?.code).toBe("WRONG_DRIVE");
});

it("retains a fact's source and excludes a fact from a kept note", async () => {
  const w = setup().act(
    "company",
    COMPANY.setFact({
      id: "site",
      key: "ADDRESS",
      value: "Trial lane",
      source: { kind: "VAULT", documentId: "grid", seenAt: NOW },
    }),
    COMPANY.setFact({
      id: "secret",
      key: "LEGAL_FORM",
      value: "Hidden form",
      source: { kind: "VAULT", documentId: "closed", seenAt: NOW },
    }),
  );
  const reasons = structuredClone(answer.reasons);
  reasons[0].sources = [{ key: "fact:site", page: 1, words: "Trial lane" }];
  w.reply(plan, { ...answer, reasons }, second());
  await match(w.ports, "application");
  expect(w.sent[1].user).not.toContain("Hidden form");
  expect(on("c1", w.application("application"))?.sources[0]).toMatchObject({
    kind: "FACT",
    factSourceId: "grid",
    factSourceKind: "VAULT",
  });
});

it("only asks about conditions that apply to the role", async () => {
  const w = setup()
    .act("call", CALL.correctItem({ id: "c1", appliesTo: "LEAD" }))
    .act(
      "application",
      asAlice(
        APPLICATION.setApplicant({ companyId: "company", role: "PARTNER" }),
      ),
    )
    .reply(plan, { ...answer, reasons: answer.reasons.slice(1) }, second());
  await match(w.ports, "application");
  for (const { user } of w.sent) {
    expect(user).toContain('"role":"PARTNER"');
    expect(user).not.toContain('"id":"c1"');
  }
  expect(w.application("application").match).toMatchObject({
    role: "PARTNER",
    verdict: "MATCH",
  });
});

it.each([true, false])(
  "requires a reading before checking, tryAgain %s",
  async (tryAgain) => {
    const w = setup().act("call", CALL.failReading({ tryAgain }));
    expect(await match(w.ports, "application")).toEqual({
      skipped: "NOT_READ",
    });
    expect(w.written).toHaveLength(0);
    w.act(
      "application",
      asAlice(APPLICATION.requestMatch({ requestedAt: NOW })),
    );
    await match(w.ports, "application");
    expect(w.application("application")).toMatchObject({
      matchProblem: { code: "NOT_READ" },
      matchRequestedAt: null,
    });
    expect(w.sent).toHaveLength(0);
  },
);

it.each(["request", "company", "role"])(
  "stops after planning if the %s changed",
  async (change) => {
    const w = setup();
    const search = vi.spyOn(w.ports.vault, "search");
    let before = 0;
    w.reply(() => {
      before = search.mock.calls.length;
      w.act(
        "application",
        asAlice(
          change === "request"
            ? APPLICATION.requestMatch({ requestedAt: NOW })
            : APPLICATION.setApplicant({
                role: change === "role" ? "PARTNER" : "ALONE",
                companyId: change === "company" ? "other" : "company",
              }),
        ),
      );
      return JSON.stringify(plan);
    });
    expect(await match(w.ports, "application")).toEqual({
      skipped: "SUPERSEDED",
    });
    expect(search).toHaveBeenCalledTimes(before);
    expect(w.sent).toHaveLength(1);
    expect(w.application("application").matchProblem).toBeNull();
  },
);

it("checks a kept company name before searching", async () => {
  const w = setup()
    .act(
      "settings",
      asAlice(
        SETTINGS.keepFromModels({
          id: "name",
          text: "Northwind Storage d.o.o.",
          at: NOW,
        }),
      ),
    )
    .reply(plan);
  const search = vi.spyOn(w.ports.vault, "search");
  await match(w.ports, "application");
  expect(search).not.toHaveBeenCalled();
  expect(w.application("application").matchProblem?.code).toBe("KEPT_TEXT");
});

it("bounds notes and checks quotes only inside the sent text", async () => {
  const w = setup();
  w.notes = [
    { ...note, text: note.text + "x".repeat(6000) + "outside excerpt" },
  ];
  const reasons = structuredClone(answer.reasons);
  reasons[1].sources = [{ ...evidence, words: "outside excerpt" }];
  w.reply(plan, { ...answer, reasons }, { answers: [] }, second());
  await match(w.ports, "application");
  // The call's own pages go too, not only our reading of them.
  expect(w.sent[1].user).toContain("Award criterion: Excellence, 50 points.");
  expect(w.sent[1].user).not.toContain("outside excerpt");
  const checked = w.application("application").match;
  expect(checked?.reasons.find((r) => r.itemId === "c2")?.outcome).toBe(
    "UNCLEAR",
  );
  expect(checked?.reasons.find((r) => r.itemId === "c3")?.outcome).toBe("MET");
});

it("drops malformed details and marks unsupported requirements and criteria unclear", async () => {
  const w = setup();
  const call = w.call("call");
  w.reply(
    plan,
    {
      ...answer,
      reasons: [
        ...answer.reasons.slice(1),
        {
          ...reason("c1"),
          sources: [{ key: "call", words: "Northwind Fund" }, evidence],
        },
        { ...reason("c2"), outcome: "MAYBE" },
        { ...reason(call.requirements[0].id, "REQUIREMENT"), sources: [] },
        { ...reason(call.criteria[0].id, "CRITERION"), sources: [] },
      ],
    },
    second(),
  );
  await match(w.ports, "application");
  const checked = w.application("application").match;
  expect(checked?.verdict).toBe("MATCH");
  expect(checked?.reasons.find((r) => r.itemId === "c1")?.sources).toHaveLength(
    1,
  );
  for (const about of ["REQUIREMENT", "CRITERION"]) {
    expect(checked?.reasons.find((r) => r.about === about)).toMatchObject({
      outcome: "UNCLEAR",
      why: "",
    });
  }
});

it.each(["initial read", "final write"])(
  "ends the request after a failed %s without copying diagnostics",
  async (failure) => {
    const w = setup()
      .act(
        "application",
        asAlice(APPLICATION.requestMatch({ requestedAt: NOW })),
      )
      .reply(plan, answer, second());
    const error = new Error("private diagnostic");
    if (failure === "initial read")
      vi.spyOn(w.ports.documents, "get").mockRejectedValueOnce(error);
    else {
      const execute = w.ports.writer.execute.bind(w.ports.writer);
      vi.spyOn(w.ports.writer, "execute").mockImplementation((id, actions) => {
        if (actions[0].type === "SET_MATCH") throw error;
        return execute(id, actions);
      });
    }
    await match(w.ports, "application");
    expect(w.application("application")).toMatchObject({
      matchRequestedAt: null,
      matchProblem: { code: "CHECK_FAILED" },
    });
    expect(JSON.stringify(w.written)).not.toContain(error.message);
  },
);

it("ignores a verdict the model gives: its answers make it", async () => {
  const w = setup().reply(plan, { ...answer, verdict: "NO_MATCH" }, second());
  await match(w.ports, "application");
  expect(w.application("application").match).toMatchObject({
    verdict: "MATCH",
    summary: answer.summary,
  });
});

it.each(["planning", "judging"])(
  "ends a request if the reading fails during %s",
  async (phase) => {
    const w = setup().act(
      "application",
      asAlice(APPLICATION.requestMatch({ requestedAt: NOW })),
    );
    const failReading = () => {
      w.act("call", CALL.failReading({ tryAgain: false }));
      return JSON.stringify(phase === "planning" ? plan : answer);
    };
    if (phase === "planning") w.reply(failReading);
    else w.reply(plan, failReading, second());
    await match(w.ports, "application");
    expect(w.sent).toHaveLength(phase === "planning" ? 1 : 3);
    expect(w.application("application")).toMatchObject({
      match: null,
      matchProblem: { code: "NOT_READ" },
      matchRequestedAt: null,
    });
  },
);

it("checks once across racing SET_CALL and reading workers and skips repeat readings", async () => {
  const w = setup().reply(plan, answer, second());
  expect(await waitingForReading(w.ports, "call")).toEqual(["application"]);
  await Promise.all([
    match(w.ports, "application"),
    match(w.ports, "application", true),
  ]);
  expect(w.sent).toHaveLength(3);
  expect(w.application("application").match?.verdict).toBe("MATCH");
  expect(await waitingForReading(w.ports, "call")).toEqual([]);
});
it("leaves pending requests, failures and closed applications alone", async () => {
  const w = setup().act(
    "application",
    asAlice(APPLICATION.requestMatch({ requestedAt: NOW })),
  );
  expect(await waitingForReading(w.ports, "call")).toEqual([]);
  expect(await match(w.ports, "application", true)).toEqual({
    skipped: "REQUESTED",
  });
  w.act(
    "application",
    asAlice(APPLICATION.decide({ go: false, reason: "Later", at: NOW })),
  );
  expect(await waitingForReading(w.ports, "call")).toEqual([]);
  const failed = scene();
  await match(failed.ports, "application");
  expect(await waitingForReading(failed.ports, "call")).toEqual([]);
});

it("picks up every unchecked open application when an unread call finishes", async () => {
  const w = setup().act("call", CALL.failReading({ tryAgain: true }));
  for (const id of ["second", "closed", "requested"]) {
    w.put(
      TYPES.application,
      id,
      COMPANY_DRIVE,
      APPLICATION.setCall({
        callId: "call",
        companyId: "company",
        role: "ALONE",
        people: PEOPLE,
      }),
    );
  }
  w.act(
    "closed",
    asAlice(APPLICATION.decide({ go: false, reason: "Later", at: NOW })),
  ).act("requested", asAlice(APPLICATION.requestMatch({ requestedAt: NOW })));
  expect(await match(w.ports, "application")).toEqual({ skipped: "NOT_READ" });
  expect(await waitingForReading(w.ports, "call")).toEqual([]);
  w.act(
    "call",
    CALL.recordReading({
      conditions: [],
      requirements: [],
      criteria: [],
      readWith: "reader",
    }),
  ).reply(plan, answer, second(), plan, answer, second());
  const pending = await waitingForReading(w.ports, "call");
  expect(pending.toSorted()).toEqual(["application", "second"]);
  for (const id of pending) await match(w.ports, id, true);
  expect(w.sent).toHaveLength(6);
  expect(await waitingForReading(w.ports, "call")).toEqual([]);
});

const judged = (w: ReturnType<typeof setup>, conditionId: string) =>
  w
    .application("application")
    .judgements.find((each) => each.conditionId === conditionId);

it("fills the application's conditions with its own answers", async () => {
  const reasons = structuredClone(answer.reasons);
  Object.assign(reasons[1], {
    outcome: "TO_DO",
    why: "Sign the declaration.",
    sources: [],
  });
  Object.assign(reasons[2], { outcome: "UNCLEAR", why: "No letter is named." });
  const w = setup().reply(plan, { ...answer, reasons }, second());
  await match(w.ports, "application");
  expect(judged(w, "c1")).toMatchObject({
    outcome: "MET",
    madeBy: "MODEL",
    sources: [{ kind: "PERSON" }],
  });
  expect(judged(w, "c2")).toMatchObject({ outcome: "TO_DO", madeBy: "MODEL" });
  expect(judged(w, "c3")).toMatchObject({
    outcome: "NOT_KNOWN",
    why: "No letter is named.",
    sources: [],
  });
});

it("takes what a person or a coded test settled, and asks about neither", async () => {
  const w = setup()
    .act(
      "company",
      COMPANY.setFact({
        id: "country",
        key: "COUNTRY",
        value: "DE",
        source: { kind: "PERSON", seenAt: NOW },
      }),
    )
    .act(
      "application",
      asAlice(
        APPLICATION.judgeCondition({
          id: "by-alice",
          conditionId: "c3",
          outcome: "MET",
          why: "The letter from the harbour is signed.",
          sources: [
            { kind: "PERSON", seenAt: NOW },
            { kind: "WEB", url: "https://harbour.example", seenAt: NOW },
          ],
        }),
      ),
    )
    .reply(
      plan,
      // The model says the opposite of both. It isn't heard.
      {
        ...answer,
        reasons: answer.reasons.map((r) =>
          r.id === "c3" ? { ...r, outcome: "NOT_MET" } : r,
        ),
      },
      second(),
    );
  await match(w.ports, "application");
  const state = w.application("application");
  expect(on("c1", state)).toMatchObject({
    outcome: "NOT_MET",
    settledBy: "CODE",
    sources: [{ kind: "FACT", words: "DE" }],
  });
  expect(on("c3", state)).toMatchObject({
    outcome: "MET",
    settledBy: "PERSON",
  });
  expect(state.match?.verdict).toBe("NO_MATCH");
  expect(judged(w, "c3")).toMatchObject({ id: "by-alice", madeBy: "PERSON" });
  // A reason can hold what no model may read, so only the outcome is sent.
  expect(w.sentText()).toContain('"alreadyDecided":[{"id":"c1"');
  expect(w.sentText()).not.toContain("The letter from the harbour is signed.");
});

it("lets a second check take an answer back, and keeps its best argument either way", async () => {
  const w = setup().reply(
    plan,
    { ...answer, verdict: "MATCH" },
    {
      ...second({ "company-gain": "The note describes past trials only." }),
      verdict: "UNSURE",
      summary: "The gain isn't shown.",
      checks: second({
        "company-gain": "The note describes past trials only.",
      }).checks.map((each) =>
        each.id === "fit"
          ? {
              ...each,
              against: "The trials were small (key: note:grid, page=1).",
            }
          : each,
      ),
    },
  );
  await match(w.ports, "application");
  const state = w.application("application");
  expect(state.match).toMatchObject({
    verdict: "UNSURE",
    summary: "The gain isn't shown.",
    secondCheck: true,
    parts: answer.parts,
    toBuild: answer.toBuild,
  });
  expect(on("company-gain", state)).toMatchObject({
    outcome: "UNCLEAR",
    advances: null,
    objection: "The note describes past trials only.",
  });
  expect(on("fit", state)).toMatchObject({
    outcome: "MET",
    objection: "The trials were small.",
  });
});

it("keeps the first answer and says so when the second check gave none", async () => {
  for (const failure of [
    ["no answer", "still none"],
    [new Error("fetch failed")],
  ]) {
    const w = setup().reply(plan, answer, ...failure);
    await match(w.ports, "application");
    expect(w.application("application").match).toMatchObject({
      verdict: "MATCH",
      secondCheck: false,
    });
  }
});

it("asks once more for an answer that isn't the JSON asked for", async () => {
  const w = setup().reply(`${JSON.stringify(plan)},}`, plan, answer, second());
  await match(w.ports, "application");
  expect(w.sent).toHaveLength(4);
  expect(w.application("application").match?.verdict).toBe("MATCH");
});

it("takes the exact words from a second try when every quote was wrong", async () => {
  const reasons = structuredClone(answer.reasons);
  reasons[3].sources = [{ ...evidence, words: "We run batteries on grids." }];
  const w = setup().reply(
    plan,
    { ...answer, reasons },
    { answers: [{ about: "FIT", id: "fit", sources: [evidence] }] },
    second(),
  );
  await match(w.ports, "application");
  expect(on("fit", w.application("application"))).toMatchObject({
    outcome: "MET",
    sources: [{ kind: "VAULT", words: note.text }],
  });
});

it("needs the company's gain to name something our own records name", async () => {
  for (const advances of [null, "Solar roofs"]) {
    const reasons = structuredClone(answer.reasons);
    Object.assign(reasons[5], { advances });
    const w = setup().reply(plan, { ...answer, reasons }, second());
    await match(w.ports, "application");
    // The reasoning stays for a person to weigh, with what it lacks.
    expect(on("company-gain", w.application("application"))).toMatchObject({
      outcome: "UNCLEAR",
      why: reasons[5].why,
      objection: expect.stringContaining("don't name a product") as string,
    });
  }
});

it("reads the name of a gain that comes in a list", async () => {
  const reasons = structuredClone(answer.reasons);
  const w = setup();
  Object.assign(reasons[5], { advances: ["Grid trials"] });
  w.reply(plan, { ...answer, reasons }, second());
  await match(w.ports, "application");
  expect(on("company-gain", w.application("application"))).toMatchObject({
    outcome: "MET",
    advances: "Grid trials",
  });
});

it("takes the funder's own words that a grant pays us nothing", async () => {
  const reasons = structuredClone(answer.reasons);
  const sources = [{ key: "call", page: 1, words: "Northwind Fund" }];
  Object.assign(reasons[5], { outcome: "NOT_MET", advances: null, sources });
  const w = setup().reply(plan, { ...answer, reasons }, second());
  await match(w.ports, "application");
  const state = w.application("application");
  expect(on("company-gain", state)).toMatchObject({
    outcome: "NOT_MET",
    sources: [{ kind: "CALL" }],
  });
  expect(state.match?.verdict).toBe("NO_MATCH");
});

it("knows the name of a gain when our record holds a word more", async () => {
  const w = setup();
  w.notes = [{ ...note, title: "The Harbour-battery Control Package" }];
  const reasons = structuredClone(answer.reasons);
  Object.assign(reasons[5], { advances: "Harbour Battery Package" });
  w.reply(plan, { ...answer, reasons }, second());
  await match(w.ports, "application");
  expect(on("company-gain", w.application("application"))).toMatchObject({
    outcome: "MET",
    advances: "Harbour Battery Package",
  });
});

it("takes no plan and no replaced note as proof of what the company has", async () => {
  const w = setup();
  w.notes = [{ ...note, doubt: "REPLACED" }];
  w.plans = [
    {
      id: "scope",
      title: "Harbour programme",
      text: "Harbour programme: [DRAFT] batteries at the harbour.",
      topics: [],
      plan: true,
    },
    { id: "other", title: "Other", text: "Other work", topics: [], plan: true },
  ];
  const reasons = structuredClone(answer.reasons);
  const planned = {
    key: "note:scope",
    page: 1,
    words: "batteries at the harbour",
  };
  Object.assign(reasons[2], { proof: "PLAN", sources: [planned] });
  Object.assign(reasons[5], {
    advances: "Harbour programme",
    proof: "PLAN",
    sources: [planned],
  });
  w.reply({ ...plan, plans: ["plan-1"] }, { ...answer, reasons }, second());
  await match(w.ports, "application");
  const state = w.application("application");
  expect(w.sent[0].user).toContain("plan-2: Other work");
  expect(w.sent[1].user).toContain(
    "our scope of work: what it marks delivered is done",
  );
  expect(w.sent[1].user).not.toContain("Other work");
  expect(w.sent[1].user).toContain("a newer note replaces it");
  // A plan can show what we want. It can't show what we have.
  expect(on("company-gain", state)?.outcome).toBe("MET");
  expect(on("c3", state)?.outcome).toBe("UNCLEAR");
  expect(on("fit", state)?.outcome).toBe("UNCLEAR");
});

it("reads the company's files and its public code, and says where each came from", async () => {
  const w = setup().act(
    "company",
    COMPANY.setFact({
      id: "code",
      key: "CODE_PAGE",
      value: "https://github.com/northwind",
      source: { kind: "PERSON", seenAt: NOW },
    }),
  );
  w.webAnswers.push(() => ({
    status: 200,
    text: JSON.stringify([
      {
        full_name: "northwind/grid",
        license: { spdx_id: "MIT" },
        pushed_at: "2027-02-20T00:00:00Z",
      },
      { full_name: "northwind/closed", private: true },
    ]),
  }));
  const reasons = structuredClone(answer.reasons);
  reasons[2].sources = [
    {
      key: "public-code",
      page: 1,
      words: "Repository northwind/grid is public",
    },
  ];
  w.reply(plan, { ...answer, reasons }, second());
  await match(w.ports, "application");
  expect(w.sent[1].user).toContain("licence MIT, approved by the Open Source");
  expect(w.sent[1].user).not.toContain("northwind/closed");
  expect(on("c3", w.application("application"))?.sources).toMatchObject([
    { kind: "WEB", url: "https://github.com/northwind" },
  ]);
  expect(judged(w, "c3")?.sources).toMatchObject([
    { kind: "WEB", url: "https://github.com/northwind" },
  ]);
});

it("sends no private file, no kept file and no fact read from either", async () => {
  const w = setup()
    .file("letter", { ...OPEN, kind: "LETTER" }, ["An open letter."])
    .file("kept", OPEN, ["SECRET of a kept file"]);
  for (const [name, labels] of PRIVATE)
    w.file(name, labels, [`SECRET of ${name}`]);
  w.act(
    "settings",
    asAlice(SETTINGS.keepFromModels({ id: "k1", documentId: "kept", at: NOW })),
  ).act(
    "company",
    COMPANY.setFact({
      id: "from-cv",
      key: "ADDRESS",
      value: "SECRET street 7",
      source: { kind: "EVIDENCE", documentId: "a CV", seenAt: NOW },
    }),
  );
  const reasons = structuredClone(answer.reasons);
  reasons[2].sources = [
    { key: "evidence:letter", page: 1, words: "An open letter" },
  ];
  w.reply(plan, { ...answer, reasons }, second());
  await match(w.ports, "application");
  expect(w.sent).toHaveLength(3);
  expect(w.sentText()).toContain("An open letter.");
  expect(w.sentText()).not.toContain("SECRET");
  for (const [name] of PRIVATE) expect(w.pagesRead).not.toContain(`${name}|`);
  expect(w.pagesRead).not.toContain("kept|");
  expect(judged(w, "c3")).toMatchObject({
    outcome: "MET",
    sources: [
      {
        kind: "EVIDENCE",
        documentId: "letter",
        page: 1,
        quote: "An open letter",
      },
    ],
  });
});

it("follows the new reading before it writes, so its answers aren't dropped as old ones", async () => {
  const w = setup().reply(plan, answer, second());
  const follow = vi
    .spyOn(w.ports.refresh, "application")
    .mockImplementation(async (id) => {
      expect(w.application("application").match).toBeNull();
      await refreshApplication(w.ports, id);
    });
  await match(w.ports, "application");
  expect(follow).toHaveBeenCalledTimes(1);
  await refreshApplication(w.ports, "application");
  expect(judged(w, "c3")).toMatchObject({ outcome: "MET", madeBy: "MODEL" });
  // Up to date already: nothing to follow.
  w.act("application", asAlice(APPLICATION.requestMatch({ requestedAt: NOW })));
  w.reply(plan, answer, second());
  await match(w.ports, "application");
  expect(follow).toHaveBeenCalledTimes(1);
});
