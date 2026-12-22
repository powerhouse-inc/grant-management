/**
 * Match: says whether a company and a call suit each other, and what each
 * condition of the call comes to. It is the one evaluation of an
 * application: its answers fill the list of conditions too (ADR 0053).
 *
 * It reads the call's own pages, the company's facts and readable files,
 * notes and scopes of work found by planned searches, and what GitHub says
 * in public about the company's code. A first ask plans the searches, a
 * second answers, and a third tries to disprove the answers. Code decides
 * the rest: what a person or a coded test settled stands, a quote must be on
 * its page, a plan or a replaced note proves nothing on its own, and the
 * verdict follows from the outcomes.
 */
import { z } from "zod";
import { GrantApplication } from "../../../../document-models/grant-application/index.js";
import { appliesToRole } from "../../../../editors/grant-management/kit/rules/types.js";
import { quotesKeptText } from "../../../../editors/grant-management/kit/sensitivity/index.js";
import { askModel, keyOf, type Material } from "../ask-model.js";
import { codedAnswer } from "../coded.js";
import {
  TYPES,
  all,
  grantsDriveOf,
  isOpen,
  read,
  settingsFor,
  type ApplicationState,
  type CallState,
  type CompanyState,
  type SettingsState,
} from "../documents.js";
import type { Doc, Ports } from "../ports.js";
import { publicCode } from "../public-code.js";
import {
  factBlocks,
  readableEvidence,
  sendable,
  sourceOfFact,
} from "../readable.js";
import {
  bestNotes,
  callPages,
  noteBlock,
  overview,
  pickedPlans,
  planList,
  readablePlans,
} from "../research.js";
import { write } from "../write.js";

/** The most characters of the call's own pages: the reading's items go too. */
const CALL_MOST = 100_000;
const FILES_MOST = 6;
const FILE_CHARS = 15_000;
const OVERVIEW_MOST = 6;
const PLANNED_MOST = 18;
const SEARCHES_MOST = 16;

const words = z.string().trim().min(1);
/** A block's key and page, as a model may write them into a sentence. */
const KEYS =
  /\s*[([]?(?:key\s*[=:]\s*[\w:-]+|\b(?:note|file|evidence|fact):[\w-]+)(?:[,;]?\s*(?:page=|page |pp?\. ?)?\d+\b)?(?:;\s*(?=(?:note|file|evidence|fact):|key\s*[=:]))?[)\]]?/g;
/** Prose for a person: a block's key, which only the model knows, is taken out. */
const prose = words
  .transform((text) =>
    text
      .replace(KEYS, "")
      .replace(/\s+([.,;])/g, "$1")
      .trim(),
  )
  .pipe(z.string().min(1));
/** A line the model may leave out. */
const line = prose.nullish().catch(null);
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
    text: "What do the funder and the people it serves gain if this company does the work?",
  },
  {
    about: "COMPANY_GAIN" as const,
    id: "company-gain",
    text: "What does the company gain from this grant: the money, and what it moves forward?",
  },
];
const ABOUT = [
  "CONDITION",
  "REQUIREMENT",
  "CRITERION",
  "FIT",
  "FUNDER_GAIN",
  "COMPANY_GAIN",
] as const;
const Answer = z.object({
  summary: prose.catch(""),
  parts: details(z.object({ name: words, does: prose })).catch([]),
  toBuild: details(prose).catch([]),
  reasons: details(
    z.object({
      about: z.enum(ABOUT),
      id: words,
      outcome: z.enum(["MET", "NOT_MET", "UNCLEAR", "TO_DO"]),
      why: prose,
      proof: z.enum(["DIRECT", "INDIRECT", "PLAN"]).nullish().catch(null),
      // Some models put the one name in a list.
      advances: z.preprocess(
        (said: unknown) => (Array.isArray(said) ? (said[0] as unknown) : said),
        line,
      ),
      nextStep: line,
      sources: details(
        z.object({ key: words, page: z.number().int().positive(), words }),
      ).catch([]),
    }),
  ),
});
const Requoted = z.object({
  answers: details(
    z.object({
      about: z.enum(ABOUT),
      id: words,
      sources: details(
        z.object({ key: words, page: z.number().int().positive(), words }),
      ),
    }),
  ),
});
const Second = z.object({
  summary: prose.catch(""),
  checks: details(
    z.object({
      about: z.enum(ABOUT),
      id: words,
      holds: z.boolean(),
      against: line,
    }),
  ),
});
type Problem = NonNullable<ApplicationState["matchProblem"]>["code"];
type Match = NonNullable<ApplicationState["match"]>;
type Reason = Match["reasons"][number];
type Source = Reason["sources"][number];
type Judgement = NonNullable<
  Parameters<typeof GrantApplication.actions.setMatch>[0]["judgements"]
>[number];
type JudgementSource = Judgement["sources"][number];
/** Where a block came from: as the match stores it, and as a judgement does. */
type Origin = Pick<Source, "kind" | "documentId" | "title"> &
  Partial<Pick<Source, "url" | "factSourceKind" | "factSourceId">> & {
    ref: (quote: string, page: number) => JudgementSource;
    /** Too weak to prove by itself: a plan, or a note a newer one replaces. */
    weak?: boolean;
  };

/** An answer that stands before a model is asked: a person's, or a coded test's. */
type Settled = Pick<Reason, "outcome" | "why" | "sources"> & {
  settledBy: "PERSON" | "CODE";
};

const none = {
  proof: null,
  settledBy: null,
  advances: null,
  nextStep: null,
  objection: null,
};

/** A stored source as a match shows it. A person's word has no document, so it is left out. */
function shown(
  source: ApplicationState["judgements"][number]["sources"][number],
  call: Doc<CallState>,
): Source[] {
  if (source.documentId == null || source.kind === "PERSON") return [];
  return [
    {
      kind: source.kind,
      documentId: source.documentId,
      title:
        source.kind === "CALL" ? (call.state.title ?? call.name) : source.kind,
      words: source.quote ?? "",
      page: source.page ?? null,
      url: source.url ?? null,
      factSourceKind: null,
      factSourceId: null,
    },
  ];
}

/** What a person or a coded test already said about each condition. */
function settledAnswers(
  application: ApplicationState,
  call: Doc<CallState>,
  company: Doc<CompanyState>,
): Map<string, Settled> {
  const answers = new Map<string, Settled>();
  for (const condition of call.state.conditions) {
    const held = application.judgements.find(
      (each) => each.conditionId === condition.id && each.madeBy === "PERSON",
    );
    if (held !== undefined) {
      const outcomes = {
        MET: "MET",
        NOT_MET: "NOT_MET",
        NOT_KNOWN: "UNCLEAR",
        TO_DECLARE: "TO_DO",
        TO_DO: "TO_DO",
      } as const;
      answers.set(condition.id, {
        outcome: outcomes[held.outcome],
        why: held.why,
        sources: held.sources.flatMap((source) => shown(source, call)),
        settledBy: "PERSON",
      });
      continue;
    }
    const coded = codedAnswer(condition, company.state);
    if (coded === null || coded.outcome === "NOT_KNOWN") continue;
    answers.set(condition.id, {
      outcome: coded.outcome,
      why: coded.why,
      sources: coded.rests.map((rest) => ({
        kind: "FACT",
        documentId: company.id,
        title: company.name,
        words: "value" in rest ? rest.value : rest.programme,
        page: null,
        url: null,
        factSourceKind: rest.source.kind,
        factSourceId: rest.source.documentId ?? null,
      })),
      settledBy: "CODE",
    });
  }
  return answers;
}

function reading(
  call: CallState,
  role: ApplicationState["role"],
  settled: Map<string, Settled>,
  today: string,
) {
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
    points,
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
        checkedBy: x.checkedBy,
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
    today: today.slice(0, 10),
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
    funderWants: (points ?? []).map(({ kind, text: says }) => ({ kind, says })),
    items: items.filter((x) => !settled.has(x.id)),
    // Only the outcome: its reason may hold what no model may read.
    alreadyDecided: items.flatMap((x) => {
      const answer = settled.get(x.id);
      return answer === undefined
        ? []
        : [{ id: x.id, text: x.text, outcome: answer.outcome }];
    }),
  });
  return { items, text };
}
type Item = ReturnType<typeof reading>["items"][number];

/** Only these can decide against a match. What we send and how it is scored inform the explanation only. */
const decides = ({ about }: Pick<Reason, "about">) =>
  about !== "REQUIREMENT" && about !== "CRITERION";

const NO_PROOF = {
  FIT: "Our records don't show that our technology can carry this.",
  FUNDER_GAIN: "The call has no words that show the funder wants this.",
  COMPANY_GAIN:
    "Our records don't name a product or plan of ours that this money would pay for.",
} as const;
const isReasoning = (about: Reason["about"]): about is keyof typeof NO_PROOF =>
  Object.hasOwn(NO_PROOF, about);

/** Letters and digits only, to find a name in a quote however it is written. */
const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/**
 * What the funder wants, and that a grant pays us nothing, is the funder's to
 * say. That the company can deliver it rests on FIT, which needs evidence
 * about the company.
 */
const callProves = ({ about, outcome }: Pick<Reason, "about" | "outcome">) =>
  about === "FUNDER_GAIN" ||
  (about === "COMPANY_GAIN" && outcome === "NOT_MET");

/**
 * Whether the quoted sources carry an answer. The funder's words alone can't
 * prove anything about the company, and neither can a plan or a note that
 * a newer one replaces.
 */
function carries(
  item: Item,
  proposed: z.infer<typeof Answer>["reasons"][number],
  sources: { origin: Origin; words: string }[],
): boolean {
  const { about } = item;
  const { outcome } = proposed;
  if (outcome === "UNCLEAR") return true;
  if (outcome === "TO_DO") {
    // Something still to do needs no proof about the company. Only what the
    // funder asks for can be a step, and never a test of a fact.
    return (
      about === "REQUIREMENT" ||
      (about === "CONDITION" && !("mustAlreadyBeTrue" in item))
    );
  }
  if (callProves(proposed)) return sources.length > 0;
  const ours = sources.filter(({ origin }) => origin.kind !== "CALL");
  if (ours.length === 0) return false;
  if (outcome !== "MET") return true;
  if (about === "COMPANY_GAIN") {
    // A gain names the product or the planned work it moves forward, as our
    // own records call it: each word of the name, as a record may hold one
    // more between them. A strategy in general is no gain (ADR 0053).
    const named = plain(proposed.advances ?? "")
      .split(" ")
      .filter(Boolean);
    return (
      named.length > 0 &&
      ours.some(({ origin, words: quoted }) => {
        const said = new Set(plain(`${quoted} ${origin.title}`).split(" "));
        return named.every((word) => said.has(word));
      })
    );
  }
  if (about !== "FIT" && about !== "CONDITION") return true;
  return proposed.proof !== "PLAN" && ours.some(({ origin }) => !origin.weak);
}

/** Every item of the call with its checked answer. */
function judge(
  ports: Ports,
  items: Item[],
  answer: z.infer<typeof Answer>,
  origins: Map<string, Origin>,
  settled: Map<string, Settled>,
  refs: Map<Source, JudgementSource>,
): Reason[] {
  // Walk the call, not the answer. Skipped or contradictory items cannot
  // silently pass.
  return items.map((item) => {
    const { about, id, text } = item;
    const base = { ...none, id: ports.ids.next(), itemId: id, about, text };
    const decided = settled.get(id);
    if (decided !== undefined) return { ...base, ...decided };
    const candidates = answer.reasons.filter(
      (r) => r.id === id && r.about === about,
    );
    const proposed = candidates.length === 1 ? candidates[0] : undefined;
    if (proposed === undefined) {
      return { ...base, sources: [], outcome: "UNCLEAR", why: "" };
    }
    const quoted = proposed.sources.flatMap(({ key, page, words: said }) => {
      const origin = origins.get(key);
      return origin === undefined ? [] : [{ origin, words: said, page }];
    });
    const sources = quoted.map(({ origin, words: said, page }) => {
      const stored: Source = {
        kind: origin.kind,
        documentId: origin.documentId,
        title: origin.title,
        url: origin.url ?? null,
        factSourceKind: origin.factSourceKind ?? null,
        factSourceId: origin.factSourceId ?? null,
        words: said,
        page: origin.kind === "EVIDENCE" ? page : null,
      };
      refs.set(stored, origin.ref(said, page));
      return stored;
    });
    const nextStep = proposed.nextStep ?? null;
    return carries(item, proposed, quoted)
      ? {
          ...base,
          sources,
          outcome: proposed.outcome,
          why: proposed.why,
          proof:
            proposed.outcome === "MET" || proposed.outcome === "NOT_MET"
              ? (proposed.proof ?? null)
              : null,
          advances:
            about === "COMPANY_GAIN" && proposed.outcome === "MET"
              ? (proposed.advances ?? null)
              : null,
          nextStep: proposed.outcome === "MET" ? null : nextStep,
        }
      : {
          ...base,
          sources,
          outcome: "UNCLEAR",
          // Whether both sides gain is reasoning, which a person can weigh
          // without proof. A claim about a fact is left out.
          ...(isReasoning(about) && proposed.outcome === "MET"
            ? { why: proposed.why, objection: NO_PROOF[about] }
            : { why: "" }),
          nextStep,
        };
  });
}

/** What the outcomes come to: a failure outweighs a doubt, and a doubt outweighs a match. */
function verdictOf(reasons: Reason[]): Match["verdict"] {
  const deciding = reasons.filter(decides).map((r) => r.outcome);
  if (deciding.includes("NOT_MET")) return "NO_MATCH";
  return deciding.includes("UNCLEAR") ? "UNSURE" : "MATCH";
}

const UNPROVEN = "The evidence doesn't establish this about the company.";

/** The match's answers on the conditions, as the application's list of conditions holds them. */
function judgementsOf(
  ports: Pick<Ports, "ids">,
  reasons: Reason[],
  call: CallState,
  refs: Map<Source, JudgementSource>,
): Judgement[] {
  const outcomes = {
    MET: "MET",
    NOT_MET: "NOT_MET",
    UNCLEAR: "NOT_KNOWN",
    TO_DO: "TO_DO",
  } as const;
  return reasons.flatMap((reason) => {
    if (reason.about !== "CONDITION" || reason.settledBy != null) return [];
    const condition = call.conditions.find((x) => x.id === reason.itemId);
    // "The signer declares it" says more than that nobody knows.
    if (reason.outcome === "UNCLEAR" && condition?.checkedBy === "DECLARATION")
      return [];
    return [
      {
        id: ports.ids.next(),
        conditionId: reason.itemId,
        outcome: outcomes[reason.outcome],
        why: reason.why || UNPROVEN,
        sources:
          reason.outcome === "UNCLEAR"
            ? []
            : reason.sources.flatMap((source) => refs.get(source) ?? []),
      },
    ];
  });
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
    // Following a new reading drops the judgements of what it changed. That
    // has to come first, or it would drop the ones written here.
    if ((await load())?.state.callVersion !== outcome.callVersion)
      await ports.refresh.application(applicationId).catch(() => {});
    await write(ports, {
      do: "RUN",
      on,
      actions: [GrantApplication.actions.setMatch({ ...run, ...outcome })],
    });
    return { verdict: outcome.verdict };
  } catch (error) {
    // Keep the original request identity even if the final write failed.
    // Only retry the read if it failed before we could identify the request.
    if (!run && !afterReading) {
      const application = await load();
      if (application) run = runFor(application.state);
    }
    // The run says what broke. The application only says that it did.
    const why = error instanceof Error ? error.message.slice(0, 200) : "";
    if (run) await fail(run, "CHECK_FAILED");
    return { failed: true, why };
  }
}

const PLAN_INSTRUCTIONS = [
  `Plan searches of the company's notes, to judge the grant in "call" and the file blocks.`,
  'Answer {"queries":["..."],"plans":["plan-1"]}: up to 16 short searches, the best first, and up to three scopes of work that are like this grant or that it could pay for.',
  "At least half name the company's own products, backends, frontends and tools, each with a capability this grant needs. The rest look for finished work like this, users, planned work it could pay for, the people, and each condition.",
  "Use general words, not the funder's brand names.",
].join("\n");

const JUDGE_INSTRUCTIONS = [
  `Can this company's technology deliver this grant, and do both sides gain? "call" is our reading of the grant and the file blocks are its pages. The rest is about the applicant.`,
  'Answer {"summary","parts":[{"name","does"}],"toBuild":["..."],"reasons":[{"about","id","outcome","why","proof","advances","nextStep","sources":[{"key","page","words"}]}]}, one reason for each of "items".',
  "First choose the one product or planned work this grant suits best, by what the funder pays for and funded before. Prefer what exists. Answer everything for that one.",
  "",
  "outcome:",
  "- MET: the sources say it, or it follows from them.",
  "- NOT_MET: the sources speak against it.",
  "- UNCLEAR: they don't tell.",
  '- TO_DO: a step or a choice anyone can still make, such as registering, reporting, or using technology the call lets us plan to use. Never for "mustAlreadyBeTrue".',
  "proof: DIRECT when the words say it, INDIRECT when it follows, PLAN when it is only planned.",
  "why: one to three plain sentences.",
  "nextStep: one action for the company. Null when MET.",
  "sources: the shortest words that carry it. The company's for what it has, the call's for its terms.",
  "",
  "about:",
  "FIT, FUNDER_GAIN and COMPANY_GAIN are your own reasoning, not facts to find: this part of the stack does that, so it could do this. A gain that comes once the work is built is MET, never TO_DO. UNCLEAR only when the notes don't say what the stack does.",
  `- FIT: is the stack a sound base for this work, more than any software team's, and could it work with the funder's technology? "parts" do the work, "toBuild" is missing. What isn't built or integrated yet is no gap. Work the stack doesn't help with, or in "NOT_FUNDED", is NOT_MET.`,
  "- FUNDER_GAIN: what the funder and the people it serves would have, once built, that they lack now. Quote the call.",
  `- COMPANY_GAIN: getting the money is a goal, so it is a gain. MET when the grant pays us money for work on a product or planned work of ours, finished or not: copy its name into "advances", quote a note that names it and the call's words on the money, and say what else it moves forward. An own share is normal. UNCLEAR when it pays only in credits or services we would otherwise buy. NOT_MET when it pays nothing, or only in publicity, or takes more than it gives.`,
  "- CONDITION: what the applicant is or has today.",
  "- REQUIREMENT: MET when it exists or can be made from what exists.",
  "- CRITERION: MET when mostly strong, NOT_MET when mostly weak. Name the strength and the doubt.",
  "",
  "The notes are older than this grant. That they don't mention it, the funder or its technology proves nothing. In a scope of work, only what is marked delivered exists. Another company's note, or one a newer note replaces, proves nothing.",
  "summary: two or three sentences on what would be delivered, what each side gains and what is unproven. No score.",
].join("\n");

const REQUOTE_INSTRUCTIONS = [
  `The quotes of the "answers" are not in the material. Copy the shortest words that carry each answer, letter for letter.`,
  'Answer {"answers":[{"about","id","sources":[{"key","page","words"}]}]}. Leave sources empty when nothing carries it.',
].join("\n");

const SECOND_INSTRUCTIONS = [
  `Another reader judged whether a company and a grant suit each other. Try to prove each of its "answers" wrong from the material.`,
  'Answer {"checks":[{"about","id","holds","against"}],"summary"}, one check for each answer.',
  "holds: false only when the material contradicts the answer or nothing quoted carries it: the words say something else, it is another company's product, a plan is taken as done, the funder won't pay for it, or a failure has no proof.",
  "COMPANY_GAIN: an offer of money for work on our product or plan is enough. MET is false when the call pays us none, or takes more than it gives. Publicity is no gain.",
  `Some doubts are true of any grant. Never count them, here or in "against": the money isn't won yet, the product is finished, the work has no plan or isn't built, or the notes don't name the funder or its technology.`,
  "against: the strongest other argument against the answer, even when it holds, in one plain sentence, or null.",
  "summary: two or three sentences on what would be delivered, what each side gains and what is unproven. No score.",
].join("\n");

/** The company's files a model may read, without those that quote what is kept from models. */
async function sendableFiles(
  ports: Pick<Ports, "documents" | "pages">,
  driveId: string,
  settings: SettingsState,
) {
  const files = await readableEvidence(ports, driveId, settings, FILES_MOST);
  if (settings.keptFromModels.length === 0) return files;
  const open = await Promise.all(
    files.map(async (file) => {
      const pages = await ports.pages.read(
        file.id,
        null,
        file.state.pages ?? 0,
      );
      return !quotesKeptText(pages.join("\n"), settings.keptFromModels);
    }),
  );
  return files.filter((_, index) => open[index]);
}

/** Whether a later version of the application still wants this run's result. */
function superseded(state: ApplicationState, run: Run): boolean {
  const now = runFor(state);
  return (
    now === null ||
    now.requestedAt !== run.requestedAt ||
    now.companyId !== run.companyId ||
    now.role !== run.role
  );
}

async function check(
  ports: Ports,
  applicationId: string,
  run: Run,
  callId: string | null | undefined,
): Promise<(Match & { judgements: Judgement[] }) | Problem | null> {
  const { companyId, role } = run;
  if (!callId) return "NO_CALL";
  const call = await read(ports, TYPES.call, callId);
  if (!call) return "NOT_READABLE";
  if (call.state.reading !== "READ") return "NOT_READ";
  const drive = await settingsFor(ports, applicationId);
  const settings = drive?.settings.state;
  if (!drive || !settings) return "WRONG_DRIVE";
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
  const open = await sendable(ports, company, drive.driveId, settings);
  const facts = open.facts.filter(
    (f) =>
      !settings.keptFromModels.some(
        (k) => k.documentId && k.documentId === f.source.documentId,
      ),
  );
  const evidence = await sendableFiles(ports, drive.driveId, settings);
  // Without a vault, files and facts beyond the name can still answer.
  if (
    settings.vaultDriveId == null &&
    evidence.length === 0 &&
    facts.every((fact) => fact.key === "NAME")
  )
    return "NO_VAULT";

  const now = ports.clock.now();
  const ask = {
    purpose: "JUDGE",
    about: applicationId,
    again: true,
  } as const;
  // SET_CALL and RECORD_READING run in different workers. Reserve the
  // same application in its reducer and verify ownership before paying.
  const id = ports.ids.next();
  await write(ports, {
    do: "RUN",
    on: { type: TYPES.application, id: applicationId },
    actions: [GrantApplication.actions.claimMatch({ ...run, id, at: now })],
  });
  const claimed = await read(ports, TYPES.application, applicationId);
  if (
    claimed?.state.matchClaim?.id !== id ||
    (!run.requestedAt && !isOpen(claimed.state))
  )
    return null;
  const settled = settledAnswers(claimed.state, call, company);
  const { items, text } = reading(call.state, role, settled, now);
  const pages = await callPages(ports, call, CALL_MOST);
  const material: Material[] = [
    { kind: "OURS", key: "call", label: "Our reading of the call", text },
    ...pages.material,
  ];
  const name = facts.find((f) => f.key === "NAME")?.value ?? company.name;
  if (quotesKeptText(name, settings.keptFromModels)) return "KEPT_TEXT";
  const about = await bestNotes(ports, settings, overview(name), OVERVIEW_MOST);
  const plans = await readablePlans(ports, settings);
  const plan =
    settings.vaultDriveId == null
      ? null
      : await askModel(ports, {
          ...ask,
          material: [
            ...material,
            ...(open.profile.length === 0
              ? []
              : [
                  {
                    kind: "OURS",
                    key: "profile",
                    label: "What the company builds, has done and plans",
                    text: open.profile
                      .map((line) => `${line.kind}: ${line.text}`)
                      .join("\n"),
                  } as const,
                ]),
            ...about.map(noteBlock),
            ...planList(plans),
          ],
          instructions: PLAN_INSTRUCTIONS,
          shape: z.object({
            queries: z.array(words),
            plans: z.array(words).catch([]),
          }),
          checkQuotes: (answer) => answer,
        });
  if (plan !== null && !plan.ok)
    return plan.stopped === "SAME_MODEL" ? "MODEL_FAILED" : plan.stopped;
  const [latest, readingNow] = await Promise.all([
    read(ports, TYPES.application, applicationId),
    read(ports, TYPES.call, callId),
  ]);
  if (!latest || !readingNow) return "NOT_READABLE";
  if (superseded(latest.state, run)) return null;
  if (readingNow.state.reading !== "READ") return "NOT_READ";
  if (readingNow.state.aiRule?.rule === "BANNED") return "AI_RULE";
  const known = new Set(about.map((note) => note.id));
  const planned =
    plan === null
      ? []
      : await bestNotes(
          ports,
          settings,
          plan.answer.queries.slice(0, SEARCHES_MOST),
          OVERVIEW_MOST + PLANNED_MOST,
        );
  const notes = [
    ...about,
    ...planned.filter((note) => !known.has(note.id)).slice(0, PLANNED_MOST),
    ...pickedPlans(plans, plan?.answer.plans ?? []),
  ];
  // A search doesn't tell whether a newer note replaces one it finds.
  const replaced = new Set(
    settings.vaultDriveId == null
      ? []
      : (
          await ports.vault.notes(
            settings.vaultDriveId,
            notes.map((note) => note.id),
          )
        )
          .filter((note) => note.doubt === "REPLACED")
          .map((note) => note.id),
  );

  const origins = new Map<string, Origin>();
  const add = (block: Material, origin: Origin) => {
    if (!material.includes(block)) material.push(block);
    origins.set(keyOf(block), origin);
  };
  const seen =
    (kind: JudgementSource["kind"], from: Partial<JudgementSource>) =>
    (quote: string, page: number): JudgementSource => ({
      kind,
      ...from,
      quote,
      page,
      seenAt: now,
    });
  const callTitle = call.state.title ?? call.name;
  for (const block of material) {
    add(block, {
      kind: "CALL",
      documentId: callId,
      title: callTitle,
      ref: seen("CALL", {
        documentId: callId,
        ...(block.kind === "CALL_FILE" ? { fileId: block.fileId } : {}),
      }),
    });
  }
  material.push({
    kind: "OURS",
    key: "company",
    label: "The applicant",
    text: name,
  });
  for (const [index, block] of factBlocks(facts).entries()) {
    const fact = facts[index];
    add(block, {
      kind: "FACT",
      factSourceKind: fact.source.kind,
      factSourceId: fact.source.documentId,
      documentId: companyId,
      title: name,
      ref: () => sourceOfFact(fact),
    });
  }
  const codePage = facts.find((fact) => fact.key === "CODE_PAGE")?.value;
  const code = codePage == null ? null : await publicCode(ports, codePage);
  if (codePage != null && code !== null) {
    add(
      {
        kind: "OURS",
        key: "public-code",
        label: `What GitHub says today about the company's public code (${codePage})`,
        text: code,
      },
      {
        kind: "WEB",
        documentId: companyId,
        title: "GitHub",
        url: codePage,
        ref: seen("WEB", { url: codePage }),
      },
    );
  }
  for (const file of evidence) {
    add(
      { kind: "EVIDENCE", documentId: file.id, maxChars: FILE_CHARS },
      {
        kind: "EVIDENCE",
        documentId: file.id,
        title: file.state.title ?? file.name,
        ref: seen("EVIDENCE", { documentId: file.id }),
      },
    );
  }
  for (const note of notes) {
    add(noteBlock(note), {
      kind: "VAULT",
      documentId: note.id,
      title: note.title,
      ref: (quote) => ({
        kind: "VAULT",
        documentId: note.id,
        quote,
        seenAt: now,
      }),
      weak: replaced.has(note.id),
    });
  }

  const first = await askModel(ports, {
    ...ask,
    material,
    shape: Answer,
    instructions: JUDGE_INSTRUCTIONS,
    checkQuotes: (answer, onPage) => ({
      ...answer,
      reasons: answer.reasons.map((r) => ({
        ...r,
        sources: r.sources.filter(onPage),
      })),
    }),
  });
  if (!first.ok)
    return first.stopped === "SAME_MODEL" ? "MODEL_FAILED" : first.stopped;
  // The two asks below only strengthen this answer, so neither may lose it.
  // An answer whose quotes all turned out wrong is asked once for the exact
  // words, so a careless copy doesn't pass for missing evidence.
  const unquoted = first.answer.reasons.filter(
    (r) =>
      decides(r) &&
      !settled.has(r.id) &&
      (r.outcome === "MET" || r.outcome === "NOT_MET") &&
      !r.sources.some(
        ({ key }) => callProves(r) || origins.get(key)?.kind !== "CALL",
      ),
  );
  if (unquoted.length > 0) {
    const again = await askModel(ports, {
      ...ask,
      material: [
        {
          kind: "OURS",
          key: "answers",
          label: "The answers without words to carry them",
          text: JSON.stringify(
            unquoted.map(({ about: kind, id: item, outcome, why }) => ({
              about: kind,
              id: item,
              outcome,
              why,
            })),
          ),
        },
        ...material,
      ],
      shape: Requoted,
      instructions: REQUOTE_INSTRUCTIONS,
      checkQuotes: (answer, onPage) => ({
        answers: answer.answers.map((r) => ({
          ...r,
          sources: r.sources.filter(onPage),
        })),
      }),
    }).catch(() => null);
    const found = again?.ok ? again.answer.answers : [];
    for (const reason of unquoted) {
      const exact = found.find(
        (r) => r.about === reason.about && r.id === reason.id,
      );
      reason.sources = [...reason.sources, ...(exact?.sources ?? [])];
    }
  }
  const refs = new Map<Source, JudgementSource>();
  const answered = judge(ports, items, first.answer, origins, settled, refs);

  // The second check: another ask tries to disprove what would decide.
  const tested = answered.filter(
    (r) =>
      decides(r) &&
      r.settledBy == null &&
      (r.outcome === "MET" || r.outcome === "NOT_MET"),
  );
  const second =
    tested.length === 0
      ? null
      : await askModel(ports, {
          ...ask,
          material: [
            {
              kind: "OURS",
              key: "answers",
              label: "The answers to test",
              text: JSON.stringify({
                parts: first.answer.parts,
                answers: tested.map((r) => ({
                  about: r.about,
                  id: r.itemId,
                  text: r.text,
                  outcome: r.outcome,
                  why: r.why,
                  proof: r.proof,
                  advances: r.advances,
                  quotes: r.sources.map((s) => `${s.title}: ${s.words}`),
                })),
                unclear: answered
                  .filter((r) => decides(r) && r.outcome === "UNCLEAR")
                  .map((r) => r.text),
              }),
            },
            ...material,
          ],
          shape: Second,
          instructions: SECOND_INSTRUCTIONS,
          checkQuotes: (answer) => answer,
        }).catch(() => null);
  const checks = second?.ok ? second.answer.checks : [];
  const checkOf = (r: Reason) =>
    checks.find((each) => each.about === r.about && each.id === r.itemId);
  const reasons = answered.map((r): Reason => {
    const found = tested.includes(r) ? checkOf(r) : undefined;
    if (found === undefined) return r;
    const objection = found.against ?? null;
    return found.holds
      ? { ...r, objection }
      : { ...r, outcome: "UNCLEAR", proof: null, advances: null, objection };
  });
  const verdict = verdictOf(reasons);
  // A summary is kept when it tells of these outcomes: the second reader's,
  // or the first's when nothing after it changed what they come to. The
  // screen has its own words for a missing one.
  const said = answered.map((r): Reason => ({
    ...r,
    outcome:
      r.settledBy == null
        ? (first.answer.reasons.find(
            (each) => each.about === r.about && each.id === r.itemId,
          )?.outcome ?? "UNCLEAR")
        : r.outcome,
  }));
  const summary =
    (second?.ok ? second.answer.summary : "") ||
    (verdictOf(said) === verdict ? first.answer.summary : "");

  // The funder or a person may have banned AI while the asks ran.
  const [latestCall, latestApplication] = await Promise.all([
    read(ports, TYPES.call, callId),
    read(ports, TYPES.application, applicationId),
  ]);
  if (!latestCall || !latestApplication) return "NOT_READABLE";
  if (latestCall.state.reading !== "READ") return "NOT_READ";
  if (latestCall.state.aiRule?.rule === "BANNED") return "AI_RULE";
  if (latestApplication.state.aiRule === "BANNED") return null;
  return {
    verdict,
    summary,
    reasons,
    toMatch: reasons.flatMap((r) =>
      decides(r) &&
      (r.outcome === "NOT_MET" || r.outcome === "UNCLEAR") &&
      r.nextStep != null
        ? [r.nextStep]
        : [],
    ),
    parts: first.answer.parts,
    toBuild: first.answer.toBuild,
    secondCheck: tested.every((r) => checkOf(r)),
    judgements: judgementsOf(ports, reasons, call.state, refs),
    role,
    model: first.model,
    madeAt: ports.clock.now(),
    callVersion: call.state.version,
  };
}
