import { expect, it } from "vitest";
import { AiNotAllowed, NoSource, NotAllowed } from "../errors.js";
import {
  actions,
  alice,
  at,
  bob,
  condition,
  job,
  refused,
  run,
  source,
  started,
} from "./fixtures.js";

const companyId = "company-1";
const request = bob(actions.requestMatch({ requestedAt: at(2) }));
const failed = actions.matchFailed({
  companyId,
  role: "ALONE",
  code: "NO_VAULT",
  at: at(3),
  requestedAt: at(2),
});
const result = {
  role: "ALONE" as const,
  companyId,
  verdict: "MATCH" as const,
  summary: "The pilot fits.",
  reasons: [],
  toMatch: [],
  model: "reader",
  madeAt: at(3),
  callVersion: 1,
};
const set = actions.setMatch(result);

it("accepts only signed job results and refuses model judgements under a ban", () => {
  const app = started();
  for (const action of [failed, set]) {
    refused(app, action, NotAllowed);
    refused(app, bob(action), NotAllowed);
  }
  const checked = run(app, job(set));
  expect(checked.state.global.match?.verdict).toBe("MATCH");
  // A slow SET_CALL check cannot replace a result that already arrived.
  expect(
    run(
      checked,
      job(
        actions.matchFailed({
          companyId,
          role: "ALONE",
          code: "CHECK_FAILED",
          at: at(4),
        }),
      ),
    ).state.global.matchProblem,
  ).toBeNull();
  const banned = run(
    checked,
    request,
    job(actions.setAiRule({ rule: "BANNED" })),
  );
  expect(banned.state.global.match).toBeNull();
  expect(banned.state.global.matchRequestedAt).toBeNull();
  refused(banned, request, AiNotAllowed);
  const late = run(
    banned,
    job(set),
    job(actions.setMatch({ ...result, requestedAt: at(2) })),
    job(failed),
  );
  expect(late.state.global.match).toBeNull();
  expect(late.state.global.matchProblem).toBeNull();
  expect(
    run(
      checked,
      bob(actions.setApplicant({ companyId: "other", role: "ALONE" })),
    ).state.global.match,
  ).toBeNull();
});
it("retains the old role for comparison and cancels the request only on change", () => {
  const checked = run(started(), job(set));
  const unchanged = run(
    checked,
    request,
    bob(actions.setApplicant({ companyId, role: "ALONE" })),
  );
  expect(unchanged.state.global.matchRequestedAt).toBe(at(2));
  const changed = run(
    unchanged,
    bob(actions.setApplicant({ companyId, role: "PARTNER" })),
  );
  expect(changed.state.global.match?.role).toBe("ALONE");
  expect(changed.state.global.matchRequestedAt).toBeNull();
});
it("keeps a later request open and clears failure on retry", () => {
  const app = run(started(), request, job(set));
  expect(app.state.global.matchRequestedAt).toBe(at(2));
  const problem = run(app, job(failed));
  expect(problem.state.global.matchProblem?.code).toBe("NO_VAULT");
  const retry = run(
    problem,
    bob(actions.requestMatch({ requestedAt: at(4) })),
    job(failed),
  );
  expect(retry.state.global.matchProblem).toBeNull();
  const done = run(
    retry,
    job(actions.setMatch({ ...result, requestedAt: at(4) })),
  );
  expect(done.state.global.matchRequestedAt).toBeNull();
});

it.each([
  { companyId: "other", role: "ALONE" },
  { companyId, role: "PARTNER" },
] as const)(
  "ignores late reports after changing applicant to %o",
  (applicant) => {
    const changed = run(
      started(),
      request,
      bob(actions.setApplicant(applicant)),
    );
    expect(changed.state.global.matchRequestedAt).toBeNull();
    const automatic = run(
      changed,
      job(set),
      job(
        actions.matchFailed({
          companyId,
          role: "ALONE",
          code: "CHECK_FAILED",
          at: at(3),
        }),
      ),
    );
    expect(automatic.state.global.match).toBeNull();
    expect(automatic.state.global.matchProblem).toBeNull();
    const later = run(
      changed,
      request,
      job(actions.setMatch({ ...result, requestedAt: at(2) })),
      job(failed),
    );
    expect(later.state.global.matchRequestedAt).toBe(at(2));
    expect(later.state.global.match).toBeNull();
    expect(later.state.global.matchProblem).toBeNull();
  },
);

it("accepts app-only writes with the user omitted and serializes claims", () => {
  const claim = actions.claimMatch({
    companyId,
    role: "ALONE",
    id: "first",
    at: at(1),
  });
  refused(started(), claim, NotAllowed);
  refused(started(), bob(claim), NotAllowed);
  const taken = run(
    started(),
    job(claim),
    job(actions.claimMatch({ ...claim.input, id: "second" })),
  );
  expect(taken.state.global.matchClaim?.id).toBe("first");
  const unsigned = job(set);
  Reflect.deleteProperty(unsigned.context!.signer!, "user");
  Reflect.deleteProperty(unsigned.context!.signer!, "app");
  refused(taken, unsigned, NotAllowed);
  const noUser = job(set);
  Reflect.deleteProperty(noUser.context!.signer!, "user");
  expect(run(taken, noUser).state.global.match?.verdict).toBe("MATCH");
  const problem = job(failed);
  Reflect.deleteProperty(problem.context!.signer!, "user");
  expect(run(taken, request, problem).state.global.matchProblem?.code).toBe(
    "NO_VAULT",
  );
});

it("keeps an answer about both sides and a step still to do", () => {
  const reason = {
    itemId: "fit",
    text: "Can the technology deliver it?",
    why: "The battery controller already runs such sites.",
    sources: [],
  };
  const reasons = [
    { ...reason, id: "r1", about: "FIT" as const, outcome: "MET" as const },
    {
      ...reason,
      id: "r2",
      itemId: "c1",
      about: "CONDITION" as const,
      outcome: "TO_DO" as const,
    },
  ];
  const app = run(started(), job(actions.setMatch({ ...result, reasons })));
  expect(app.state.global.match?.reasons).toMatchObject(reasons);
});

const answered = (
  conditionId: string,
  outcome: "MET" | "NOT_KNOWN" = "MET",
) => ({
  id: `match-${conditionId}`,
  conditionId,
  outcome,
  why: "The note says so.",
  sources: outcome === "MET" ? [source] : [],
});
const judgements = (app: ReturnType<typeof run>) =>
  app.state.global.judgements.map(({ id, outcome, madeBy }) => [
    id,
    outcome,
    madeBy,
  ]);

it("fills the conditions as a model's judgements, but not over a person's or a tested one", () => {
  const app = run(
    started(),
    alice(
      actions.judgeCondition({
        id: "person",
        conditionId: "c1",
        outcome: "NOT_MET",
        why: "Checked by phone.",
        sources: [source],
      }),
    ),
    job(
      actions.proposeJudgements({
        judgements: [
          { ...answered("c2"), id: "tested", byModel: false },
          { ...answered("c3", "NOT_KNOWN"), id: "untested", byModel: false },
        ],
      }),
    ),
    job(
      actions.setMatch({
        ...result,
        judgements: ["c1", "c2", "c3", "c4"].map((id) => answered(id)),
      }),
    ),
  );
  expect(judgements(app)).toEqual([
    ["person", "NOT_MET", "PERSON"],
    ["tested", "MET", "CODE"],
    ["match-c3", "MET", "MODEL"],
    ["match-c4", "MET", "MODEL"],
  ]);
});

it("refuses an answer without a source, as every judgement is", () => {
  refused(
    started(),
    job(
      actions.setMatch({
        ...result,
        judgements: [{ ...answered("c1"), sources: [] }],
      }),
    ),
    NoSource,
  );
});

it("keeps answers to an older reading out of the conditions of a newer one", () => {
  const app = run(
    started(),
    job(
      actions.syncCall({
        callVersion: 2,
        requirements: [],
        conditions: [condition("c1", 2)],
      }),
    ),
    job(actions.setMatch({ ...result, judgements: [answered("c1")] })),
  );
  expect(app.state.global.match?.callVersion).toBe(1);
  expect(judgements(app)).toEqual([]);
});

it("keeps what the check says of each answer, and takes a report without any of it", () => {
  const plain = {
    id: "r1",
    about: "FIT" as const,
    itemId: "fit",
    text: "Fit",
    outcome: "MET" as const,
    why: "It fits.",
    sources: [
      {
        kind: "VAULT" as const,
        documentId: "n1",
        title: "Note",
        words: "fits",
      },
    ],
  };
  const more = {
    proof: "INDIRECT" as const,
    advances: "Pilot programme",
    objection: "Not in production.",
    nextStep: "Show a live site.",
  };
  const full = run(
    started(),
    job(
      actions.setMatch({
        ...result,
        verdict: "UNSURE",
        reasons: [{ ...plain, ...more }],
        parts: [{ name: "Control unit", does: "Runs the pilot." }],
        toBuild: ["A meter link."],
        secondCheck: true,
      }),
    ),
  ).state.global.match;
  expect(full).toMatchObject({
    verdict: "UNSURE",
    parts: [{ name: "Control unit" }],
    toBuild: ["A meter link."],
    secondCheck: true,
  });
  expect(full?.reasons[0]).toMatchObject(more);
  const old = run(
    started(),
    job(actions.setMatch({ ...result, reasons: [plain] })),
  ).state.global.match;
  expect(old).toMatchObject({ parts: null, toBuild: null, secondCheck: null });
  expect(old?.reasons[0]).toMatchObject({ proof: null, objection: null });
});
