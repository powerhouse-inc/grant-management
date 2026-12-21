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
/** What decides a match besides the conditions, as the model is asked it. */
const QUESTIONS = [
  {
    about: "FIT" as const,
    id: "fit",
    text: "Can the company's technology deliver what this grant wants, and work with what the funder runs or requires?",
  },
  {
    about: "FUNDER_GAIN" as const,
    id: "funder-gain",
    text: "What does the funder gain if this company does the work?",
  },
  {
    about: "COMPANY_GAIN" as const,
    id: "company-gain",
    text: "What does the company gain from this grant, beyond the money?",
  },
];
const Answer = z.object({
  verdict: z.enum(["MATCH", "NO_MATCH"]).nullable().catch(null),
  summary: words.catch(""),
  reasons: details(
    z.object({
      about: z.enum([
        "CONDITION",
        "REQUIREMENT",
        "CRITERION",
        "FIT",
        "FUNDER_GAIN",
        "COMPANY_GAIN",
      ]),
      id: words,
      outcome: z.enum(["MET", "NOT_MET", "UNCLEAR", "TO_DO"]),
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
    ...QUESTIONS,
    ...call.conditions
      .filter((x) => !x.gone && appliesToRole(x.appliesTo, role))
      .map((x) => ({
        about: "CONDITION" as const,
        id: x.id,
        text: x.text,
        appliesTo: x.appliesTo,
        // A plain test of a fact is about the applicant, never a step.
        ...(x.test ? { mustAlreadyBeTrue: true } : {}),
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

/**
 * The best notes across searches: each search's own best first, so a broad
 * note found by all of them cannot crowd out what only one looks for, then
 * those that rank well across them.
 */
async function bestNotes(
  ports: Ports,
  settings: SettingsState,
  vault: string,
  searches: string[],
  most: number,
) {
  const ranked = new Map<string, { note: VaultNote; score: number }>();
  const first = new Map<string, VaultNote>();
  for (let start = 0; start < searches.length; start += 4) {
    const results = await Promise.all(
      searches
        .slice(start, start + 4)
        .map((q) => ports.vault.search(vault, q, 20)),
    );
    for (const notes of results) {
      const seen = new Set<string>();
      let taken = false;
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
        if (!taken && !first.has(note.id)) {
          first.set(note.id, note);
          taken = true;
        }
        ranked.set(note.id, {
          note,
          score: (ranked.get(note.id)?.score ?? 0) + 1 / (index + 1),
        });
      }
    }
  }
  const rest = [...ranked.values()]
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.note)
    .filter((note) => !first.has(note.id));
  return [...first.values(), ...rest].slice(0, most);
}

/** What to search for before a model knows which products the company has. */
const overview = (name: string) => [
  `${name} products`,
  `${name} technology stack and architecture`,
  `${name} backend and frontend`,
  `${name} organisation identity`,
];
const OVERVIEW_MOST = 6;
const PLANNED_MOST = 18;

function judge(
  ports: Ports,
  items: ReturnType<typeof reading>["items"],
  answer: z.infer<typeof Answer>,
  origins: Map<string, Origin>,
) {
  // Walk the call, not the answer. Skipped or contradictory items cannot
  // silently pass. The funder's words alone cannot prove company capability.
  const reasons: Reason[] = items.map((item) => {
    const { about, id, text } = item;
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
    const supported =
      proposed?.outcome === "TO_DO"
        ? // Something still to do needs no proof about the company. Only a
          // condition can be a step, and never one that tests a fact.
          about === "CONDITION" && !("mustAlreadyBeTrue" in item)
        : proposed?.outcome === "UNCLEAR" ||
          // What the funder wants is the funder's to say. That the company can
          // deliver it rests on FIT, which needs evidence about the company.
          sources.some((s) => about === "FUNDER_GAIN" || s.kind !== "CALL");
    return {
      id: ports.ids.next(),
      itemId: id,
      about,
      text,
      sources,
      outcome: proposed && supported ? proposed.outcome : "UNCLEAR",
      why: proposed && supported ? proposed.why : "",
    };
  });
  // What we send and how the funder scores it inform the explanation only.
  const gaps = reasons.some(
    (r) =>
      r.about !== "REQUIREMENT" &&
      r.about !== "CRITERION" &&
      r.outcome !== "MET" &&
      r.outcome !== "TO_DO",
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

const noteBlock = (note: VaultNote): Material => ({
  kind: "NOTE",
  noteId: note.id,
  maxChars: PAGE_MOST,
});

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
  const about = await bestNotes(
    ports,
    settings,
    settings.vaultDriveId,
    overview(name),
    OVERVIEW_MOST,
  );
  const plan = await askModel(ports, {
    ...ask,
    material: [...material, ...about.map(noteBlock)],
    instructions:
      "The first block is a grant's call. The others are notes on the company that may apply. Plan searches of the company's notes that would show whether its technology can deliver this grant and what both sides would gain. Answer {\"queries\":[\"...\"]}. Give up to 16 short searches, the most telling first. Give at least half to the company's own technology: name its products, backends, frontends and tools as the notes do, each with the capability this grant needs from it (such as identity, data storage, payments, APIs, user interfaces, hosting or AI agents). Then search for work it has done that is like this, users it has, its plans in this field, and each condition about the applicant. Use general words, beyond the funder's brand names.",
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
  const known = new Set(about.map((note) => note.id));
  const planned = await bestNotes(
    ports,
    settings,
    settings.vaultDriveId,
    [...new Set(plan.answer.queries)].slice(0, 16),
    OVERVIEW_MOST + PLANNED_MOST,
  );
  const notes = [
    ...about,
    ...planned.filter((note) => !known.has(note.id)).slice(0, PLANNED_MOST),
  ];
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
    const block = noteBlock(note);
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
      "Decide whether this company and this grant suit each other, using only these materials. The main question: can the company's technology really deliver what the grant wants, and do both the funder and the company gain? Judge the applicant in the role given in the call reading. The reading defines the grant. Facts and vault notes describe the applicant. A note about another company or product says nothing about what the applicant can do. Never assume a commitment from the call alone.",
      'Answer in this shape: {"verdict":"NO_MATCH","summary":"two or three sentences","reasons":[{"about":"CONDITION","id":"copy the item id","outcome":"UNCLEAR","why":"one sentence","sources":[{"key":"block key","page":1,"words":"exact quote"}]}],"toMatch":["concrete action to close a gap"]}.',
      "Give one reason per item, copying its about and id. Include only exact quotes and leave sources empty when there is no evidence. Cite company facts or notes for each finding and the call for its terms.",
      `Answer "FIT", "FUNDER_GAIN" and "COMPANY_GAIN" first. They are your own reasoning from what the notes say the technology does and what the company is and plans. They are not facts to look up. The notes were written before this grant, so they won't mention it, the funder or the funder's technology. Never give that silence as a reason for NOT_MET or UNCLEAR, nor a choice the project can still make, such as which network, token or product it uses. Reason from the notes instead: this part of the stack does that, so it could do this for the grant. Cite the notes you reason from. Use UNCLEAR only when the notes don't say what the company's technology does. When the reasoning speaks against it, say NOT_MET and why.`,
      `"FIT", in three to five sentences: name the parts of the company's stack that would do the work (its backends, frontends, data, identity, APIs, tools), what each would do for this grant, how they would work with the technology the funder runs or requires, and what would still have to be built. Judge what the company could build with what it has. MET when its technology is a sound base for the work and the rest is ordinary development. That the project, app or integration doesn't exist yet is never a gap by itself. NOT_MET when the grant wants something the stack doesn't help with, such as another field of work, or a stack the funder's terms rule out. Being able to write software is not a fit on its own: name what in this stack makes it suit this grant.`,
      `"FUNDER_GAIN", in one to three sentences: what the funder, its users or its ecosystem would have that they lack now, tied to what the call says it wants. "COMPANY_GAIN", in one to three sentences: what the company would have that moves its own products or plans forward, such as a reusable capability, users or a way into a market. Money alone is not a gain. Work it out from what the company sells, builds or plans: which of those would this work advance? NOT_MET when it would advance none of them, when it would pull the company away from what it does, or when the terms cost it more than it gets. MET means a real gain a sceptical reader would accept.`,
      `"CONDITION" is a test of who the applicant is or what it already has, such as where it is registered, its age or size, or a product in use. MET means met or very likely met. NOT_MET needs evidence that it fails. Silence means UNCLEAR. Use TO_DO instead when the item is something any applicant can still do or agree to: create an account, register on a portal, install a tool, build or publish the project, follow rules, report progress, shape the budget, or decide something about the project, such as using the funder's technology in it ("uses or plans to use" is such a decision). For TO_DO, "why" says what to do in one sentence, and sources may be empty. An item with "mustAlreadyBeTrue" is never TO_DO, nor is anything that must hold before the company applies.`,
      "For REQUIREMENT say what the company has that it can be made from. That it isn't written or recorded yet is not worth saying. Without a company source use UNCLEAR and say what to prepare. For CRITERION say where it is strong or weak. Neither decides the verdict.",
      "MATCH only if FIT, FUNDER_GAIN and COMPANY_GAIN are MET and every CONDITION is MET or TO_DO. Otherwise NO_MATCH, with toMatch saying what would close each item that is NOT_MET or UNCLEAR among those, and nothing about steps, requirements or criteria. For MATCH leave toMatch empty. The summary answers the main question in plain words: what the company would deliver with which parts of its technology and what each side gains, or what stands in the way. Never give a score or a chance of winning.",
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
