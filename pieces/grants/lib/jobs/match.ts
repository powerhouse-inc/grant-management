import { z } from "zod";
import { GrantApplication } from "../../../../document-models/grant-application/index.js";
import { PAGE_MOST } from "../../../../editors/grant-management/kit/files/split-pages.js";
import { appliesToRole } from "../../../../editors/grant-management/kit/rules/types.js";
import { mayRead } from "../../../../editors/grant-management/kit/rules/may-read.js";
import { quotesKeptText } from "../../../../editors/grant-management/kit/sensitivity/index.js";
import { askModel, keyOf, type Material } from "../ask-model.js";
import {
  TYPES,
  all,
  grantsDriveOf,
  isOpen,
  read,
  settingsFor,
  type ApplicationState,
  type CallState,
  type SettingsState,
} from "../documents.js";
import type { Ports, VaultNote } from "../ports.js";
import { factBlocks, sendableFacts } from "../readable.js";
import { write } from "../write.js";

const words = z.string().trim().min(1);
// A malformed detail cannot erase the rest of the answer.
function details<T>(schema: z.ZodType<T>) {
  return z.array(z.unknown()).transform((values) =>
    values.flatMap((value) => {
      const parsed = schema.safeParse(value);
      return parsed.success ? [parsed.data] : [];
    }),
  );
}
const Answer = z.object({
  verdict: z.enum(["MATCH", "NO_MATCH"]).nullable().catch(null),
  summary: words.catch(""),
  reasons: details(
    z.object({
      about: z.enum(["CONDITION", "REQUIREMENT", "CRITERION", "PURPOSE"]),
      id: words,
      outcome: z.enum(["MET", "NOT_MET", "UNCLEAR"]),
      why: words,
      sources: details(
        z.object({ key: words, page: z.number().int().positive(), words }),
      ).catch([]),
    }),
  ),
  toMatch: details(words).catch([]),
});
type Problem = NonNullable<ApplicationState["matchProblem"]>["code"];
type Match = NonNullable<ApplicationState["match"]>;
type Reason = Match["reasons"][number];
type Source = Reason["sources"][number];
type Origin = Pick<Source, "kind" | "documentId" | "title"> &
  Partial<Pick<Source, "factSourceKind" | "factSourceId">>;

function reading(call: CallState, role: ApplicationState["role"]) {
  const {
    title,
    funder,
    summary,
    programme,
    amountMin,
    amountMax,
    currency,
    rolling,
    url,
    fundingRatesBySize,
    fundingRate,
    dates,
  } = call;
  const items = [
    ...call.conditions
      .filter((x) => !x.gone && appliesToRole(x.appliesTo, role))
      .map((x) => ({
        about: "CONDITION" as const,
        id: x.id,
        text: x.text,
        appliesTo: x.appliesTo,
        quote: x.source.words,
      })),
    ...call.requirements
      .filter((x) => !x.gone)
      .map((x) => ({
        about: "REQUIREMENT" as const,
        id: x.id,
        text: x.text,
        mandatory: x.mandatory,
        kind: x.kind,
        quote: x.source.words,
      })),
    ...call.criteria
      .filter((x) => !x.gone)
      .map((x) => ({
        about: "CRITERION" as const,
        id: x.id,
        text: x.name,
        maxPoints: x.maxPoints,
        threshold: x.threshold,
        quote: x.source.words,
      })),
    {
      about: "PURPOSE" as const,
      id: "purpose",
      text: summary || title || programme || "",
    },
  ];
  const text = JSON.stringify({
    role,
    title,
    funder,
    summary,
    programme,
    amountMin,
    amountMax,
    currency,
    rolling,
    url,
    fundingRatesBySize,
    fundingRate,
    dates: dates.filter((x) => !x.gone),
    items,
  });
  return { items, text };
}

// Combine ranks across searches so a single broad search cannot fill every slot.
async function investigate(
  ports: Ports,
  settings: SettingsState,
  vault: string,
  name: string,
  themes: string[],
) {
  const queries = new Set([
    `${name} organisation identity`,
    `${name} products`,
    ...themes,
    "organisation overview",
    "services",
    "projects",
    "partners",
  ]);
  const ranked = new Map<string, { note: VaultNote; score: number }>();
  const searches = [...queries].slice(0, 24);
  for (let start = 0; start < searches.length; start += 4) {
    const results = await Promise.all(
      searches
        .slice(start, start + 4)
        .map((q) => ports.vault.search(vault, q, 20)),
    );
    for (const notes of results) {
      const seen = new Set<string>();
      for (const [index, note] of notes.entries()) {
        if (
          seen.has(note.id) ||
          !mayRead({ kind: "NOTE", id: note.id }, settings).allowed ||
          quotesKeptText(
            [note.title, note.from, note.text].join("\n"),
            settings.keptFromModels,
          )
        )
          continue;
        seen.add(note.id);
        ranked.set(note.id, {
          note,
          score: (ranked.get(note.id)?.score ?? 0) + 1 / (index + 1),
        });
      }
    }
  }
  return [...ranked.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, 16)
    .map((entry) => entry.note);
}

function judge(
  ports: Ports,
  items: ReturnType<typeof reading>["items"],
  answer: z.infer<typeof Answer>,
  origins: Map<string, Origin>,
) {
  // Walk the call, not the answer. Skipped or contradictory items cannot
  // silently pass. The funder's words alone cannot prove company capability.
  const reasons: Reason[] = items.map(({ about, id, text }) => {
    const candidates = answer.reasons.filter(
      (r) => r.id === id && r.about === about,
    );
    const proposed = candidates.length === 1 ? candidates[0] : undefined;
    const sources = (proposed?.sources ?? []).flatMap(({ key, words }) => {
      const origin = origins.get(key);
      return origin
        ? [{ factSourceKind: null, factSourceId: null, ...origin, words }]
        : [];
    });
    const unsupported =
      !proposed ||
      (proposed.outcome !== "UNCLEAR" &&
        !sources.some((s) => s.kind !== "CALL"));
    return {
      id: ports.ids.next(),
      itemId: id,
      about,
      text,
      sources,
      outcome: unsupported ? "UNCLEAR" : proposed.outcome,
      why: unsupported ? "" : proposed.why,
    };
  });
  const gaps = reasons.some(
    (r) =>
      (r.about === "CONDITION" || r.about === "PURPOSE") && r.outcome !== "MET",
  );
  const verdict: Match["verdict"] = gaps ? "NO_MATCH" : "MATCH";
  // Store only model prose. The screen supplies localized defaults for missing text.
  const summary = answer.verdict === verdict ? answer.summary : "";
  const toMatch = gaps && answer.verdict === verdict ? answer.toMatch : [];
  return { verdict, summary, reasons, toMatch };
}

type Run = {
  companyId: string;
  role: ApplicationState["role"];
  requestedAt: string | null;
};
function runFor(state: ApplicationState): Run | null {
  const { companyId, role, matchRequestedAt, match, matchProblem, aiRule } =
    state;
  if (
    !companyId ||
    aiRule === "BANNED" ||
    (matchRequestedAt == null && (match || matchProblem))
  )
    return null;
  return { companyId, role, requestedAt: matchRequestedAt ?? null };
}

export async function waitingForReading(ports: Ports, callId: string) {
  const drive = await grantsDriveOf(ports, callId);
  if (
    !drive ||
    (await read(ports, TYPES.call, callId))?.state.reading !== "READ"
  )
    return [];
  return (await all(ports, TYPES.application, drive))
    .filter(
      ({ state }) =>
        state.callId === callId &&
        isOpen(state) &&
        runFor(state)?.requestedAt === null,
    )
    .map(({ id }) => id);
}

export async function match(
  ports: Ports,
  applicationId: string,
  afterReading = false,
) {
  const on = { id: applicationId, type: TYPES.application };
  const load = () => read(ports, TYPES.application, applicationId);
  let run: Run | null = null;
  const fail = async (target: Run, code: Problem) => {
    await write(ports, {
      do: "RUN",
      on,
      actions: [
        GrantApplication.actions.matchFailed({
          ...target,
          code,
          at: ports.clock.now(),
        }),
      ],
    });
    return { failed: true };
  };
  try {
    const application = await load();
    if (!application?.state.companyId) return { skipped: "NO_APPLICATION" };
    if (afterReading && application.state.matchRequestedAt != null)
      return { skipped: "REQUESTED" };
    if (
      !isOpen(application.state) &&
      application.state.matchRequestedAt == null
    )
      return { skipped: "CLOSED" };
    run = runFor(application.state);
    if (!run)
      return {
        skipped:
          application.state.aiRule === "BANNED" ? "AI_RULE" : "ALREADY_CHECKED",
      };
    const outcome = await check(
      ports,
      applicationId,
      run,
      application.state.callId,
    );
    if (outcome === null) return { skipped: "SUPERSEDED" };
    if (outcome === "NOT_READ" && !run.requestedAt)
      return { skipped: "NOT_READ" };
    if (typeof outcome === "string") return await fail(run, outcome);
    await write(ports, {
      do: "RUN",
      on,
      actions: [GrantApplication.actions.setMatch({ ...run, ...outcome })],
    });
    return { verdict: outcome.verdict };
  } catch {
    // Keep the original request identity even if the final write failed.
    // Only retry the read if it failed before we could identify the request.
    if (!run && !afterReading) {
      const application = await load();
      if (application) run = runFor(application.state);
    }
    return run ? fail(run, "CHECK_FAILED") : { failed: true };
  }
}

async function check(
  ports: Ports,
  applicationId: string,
  run: Run,
  callId: string | null | undefined,
): Promise<Match | Problem | null> {
  const { companyId, role } = run;
  if (!callId) return "NO_CALL";
  const call = await read(ports, TYPES.call, callId);
  if (!call) return "NOT_READABLE";
  if (call.state.reading !== "READ") return "NOT_READ";
  const drive = await settingsFor(ports, applicationId);
  const settings = drive?.settings.state;
  if (!drive || !settings?.vaultDriveId) return "NO_VAULT";
  const [company, callDrive, companyDrive] = await Promise.all([
    read(ports, TYPES.company, companyId),
    ports.documents.driveOf(callId),
    ports.documents.driveOf(companyId),
  ]);
  if (!company || callDrive !== drive.driveId || companyDrive !== drive.driveId)
    return "WRONG_DRIVE";
  if (
    settings.keptFromModels.some(
      (k) =>
        k.documentId &&
        [applicationId, companyId, callId].includes(k.documentId),
    )
  )
    return "KEPT_TEXT";
  const { items, text } = reading(call.state, role);
  const ask = { purpose: "JUDGE", about: applicationId } as const;
  const material: Material[] = [
    { kind: "OURS", key: "call", label: "The call", text },
  ];
  // SET_CALL and RECORD_READING run in different workers. Reserve the
  // same application in its reducer and verify ownership before paying.
  const id = ports.ids.next();
  await write(ports, {
    do: "RUN",
    on: { type: TYPES.application, id: applicationId },
    actions: [
      GrantApplication.actions.claimMatch({
        ...run,
        id,
        at: ports.clock.now(),
      }),
    ],
  });
  const claimed = await read(ports, TYPES.application, applicationId);
  if (
    claimed?.state.matchClaim?.id !== id ||
    (!run.requestedAt && !isOpen(claimed.state))
  )
    return null;
  const plan = await askModel(ports, {
    ...ask,
    material,
    instructions:
      'Plan searches of company notes from the call alone. Answer {"queries":["..."]}. Cover identity and products, the purpose, and each condition and criterion by theme in general words, beyond brand names. Search by the themes behind each name: what the product does, its market, its technology and how it is delivered. Give up to 22 short searches.',
    shape: z.object({ queries: z.array(words) }),
    checkQuotes: (answer) => answer,
  });
  if (!plan.ok)
    return plan.stopped === "SAME_MODEL" ? "MODEL_FAILED" : plan.stopped;
  const [latest, readingNow] = await Promise.all([
    read(ports, TYPES.application, applicationId),
    read(ports, TYPES.call, callId),
  ]);
  if (!latest || !readingNow) return "NOT_READABLE";
  const current = runFor(latest.state);
  if (
    !current ||
    current.requestedAt !== run.requestedAt ||
    current.companyId !== companyId ||
    current.role !== role
  )
    return null;
  if (readingNow.state.reading !== "READ") return "NOT_READ";
  if (readingNow.state.aiRule?.rule === "BANNED") return "AI_RULE";
  const facts = (
    await sendableFacts(ports, company, drive.driveId, settings)
  ).filter(
    (f) =>
      !settings.keptFromModels.some(
        (k) => k.documentId && k.documentId === f.source.documentId,
      ),
  );
  const name = facts.find((f) => f.key === "NAME")?.value ?? company.name;
  if (quotesKeptText(name, settings.keptFromModels)) return "KEPT_TEXT";
  const notes = await investigate(
    ports,
    settings,
    settings.vaultDriveId,
    name,
    plan.answer.queries,
  );
  const origins = new Map<string, Origin>();
  origins.set("call", {
    kind: "CALL",
    documentId: callId,
    title: call.state.title ?? call.name,
  });
  material.push({
    kind: "OURS",
    key: "company",
    label: "The applicant",
    text: name,
  });
  for (const [index, block] of factBlocks(facts).entries()) {
    material.push(block);
    origins.set(keyOf(block), {
      kind: "FACT",
      factSourceKind: facts[index].source.kind,
      factSourceId: facts[index].source.documentId,
      documentId: companyId,
      title: name,
    });
  }
  for (const note of notes) {
    const block: Material = {
      kind: "NOTE",
      noteId: note.id,
      maxChars: PAGE_MOST,
    };
    material.push(block);
    origins.set(keyOf(block), {
      kind: "VAULT",
      documentId: note.id,
      title: note.title,
    });
  }
  const result = await askModel(ports, {
    ...ask,
    material,
    shape: Answer,
    instructions: [
      "Judge this company against the grant using only these materials. Judge the applicant in the role given in the call reading. The reading defines the grant. Facts and vault notes describe the applicant. Never assume a commitment from the call alone.",
      'Answer in this shape: {"verdict":"NO_MATCH","summary":"one or two sentences","reasons":[{"about":"CONDITION","id":"copy the item id","outcome":"UNCLEAR","why":"one sentence","sources":[{"key":"block key","page":1,"words":"exact quote"}]}],"toMatch":["concrete action to close a gap"]}.',
      "Copy each item's about and id. Use MET, NOT_MET or UNCLEAR. Include only exact quotes and leave sources empty when there is no evidence.",
      "Give one reason per item including purpose. Cite company facts or notes for each finding and the call for its terms. MET means met or very likely met. Silence means UNCLEAR. MATCH only if every condition and PURPOSE is MET and the purpose suits the company's work. Report what we can supply for requirements and strengths or weaknesses for criteria. Neither decides the verdict. For NO_MATCH explain what would make it a match. For MATCH leave toMatch empty. Never give a score or chance of winning.",
    ].join("\n"),
    checkQuotes: (answer, onPage) => ({
      ...answer,
      reasons: answer.reasons.map((r) => ({
        ...r,
        sources: r.sources.filter(onPage),
      })),
    }),
  });
  if (!result.ok)
    return result.stopped === "SAME_MODEL" ? "MODEL_FAILED" : result.stopped;
  const checked = judge(ports, items, result.answer, origins);

  // The funder or a person may have banned AI while the second ask ran.
  const [latestCall, latestApplication] = await Promise.all([
    read(ports, TYPES.call, callId),
    read(ports, TYPES.application, applicationId),
  ]);
  if (!latestCall || !latestApplication) return "NOT_READABLE";
  if (latestCall.state.reading !== "READ") return "NOT_READ";
  if (latestCall.state.aiRule?.rule === "BANNED") return "AI_RULE";
  if (latestApplication.state.aiRule === "BANNED") return null;
  return {
    ...checked,
    role,
    model: result.model,
    madeAt: ports.clock.now(),
    callVersion: call.state.version,
  };
}
