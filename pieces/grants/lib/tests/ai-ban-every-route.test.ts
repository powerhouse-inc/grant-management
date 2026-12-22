/**
 * A funder's ban on AI holds on every route by which a model's words could
 * reach an application. One invented call of the invented Northwind Fund
 * bans AI. Its application had AI allowed by a decider before the ban was
 * read, so only the call says no. Each route runs with a stand-in model that
 * answers every question with text, and none of that text may stay in the
 * application. The same routes with AI allowed do write it, so the test
 * can't pass by writing nothing anywhere.
 *
 * The routes, and why each is one or not:
 *
 * Jobs that ask a model and write to an application. Routes:
 * - Draft (jobs/draft.ts): DRAFT_ROW stores a model's statements and its
 *   question. Its plan (answer-plan.ts) is never stored. The job checks the application's rule, and `askModel` the call's.
 * - Match (jobs/match.ts): SET_MATCH stores a model's judgements and its
 *   reasons. Every ask uses JUDGE, and the job checks for a ban again after
 *   the last answer.
 * - Review (jobs/review.ts): RECORD_REVIEW stores the reviewer's findings.
 * - Refresh application (jobs/refresh-application.ts): not a route any more.
 *   It asks no model and judges by code. It copies a ban the funder's words
 *   prove, or a person set, which takes a model's words out.
 * - Suggest (jobs/suggest.ts) asks a model to rank calls and creates
 *   applications. Not a route: the answer holds only a yes or no and a score,
 *   and a suggestion's reason is code's own words. Ranking is about a company,
 *   so the funder's rule doesn't stop it (ADR 0018). Tested below all the same.
 *
 * Jobs that ask a model and never write to an application. Not routes: a
 * funder's rule covers AI in an application, not reading (ADR 0018).
 * - Read call (jobs/read-call.ts) writes the call. A new reading can't lift
 *   a proven ban (ADR 0038), and the refresh it ends with copies one.
 * - Watch (jobs/watch.ts, through sources/web-page.ts) writes calls and sources.
 * - Company profile (jobs/company-profile.ts) reads the vault for a company.
 * - Find facts (jobs/find-facts.ts) and Read evidence (jobs/read-evidence.ts)
 *   write a company's facts as a model's, and a file's details. Refresh may
 *   judge a condition by code from such a fact, and its why names the value:
 *   a fact is data about the company, judged by code (ADR 0039).
 * - Translate (jobs/translate.ts) writes a call's or a company's English.
 *   Only code reads it, to compare words for ranking (ADR 0040).
 *
 * Jobs that write to an application and ask no model. Not routes: Remind
 * (MARK_MISSED), Results (PROPOSE_RESULT, from CORDIS) and Clean up, which
 * only deletes evidence. `askModel` logs a use with LOG_AI_USE: the model's
 * name and the purpose, no text.
 *
 * Actions (actions/*.ts): each runs one job with the server's ports, so its
 * route is that job's.
 *
 * The chat (editors/grant-management/kit/chat/). The test plays its model and
 * sends what a model would:
 * - addActions (tools.ts, chat-actions.ts): the person signs what the model
 *   chose. A job's operations and a person's words are refused before the
 *   host is asked. REQUEST_DRAFT and REQUEST_REVIEW go through, and the jobs
 *   answer them under the rules. A call's rule may only be tightened.
 * - SET_BUDGET_LINE stores a person's words: a budget line's category and
 *   description go to the funder in the package. The chat refused it only
 *   from 2026-12-18; this suite found it.
 * - Other free text the chat may write there is not an answer: a decision's
 *   reason (always asked), an extra item's text (what is asked), a funder's
 *   request (always asked), a suggestion's reason.
 * - createDocument makes an empty record. Reads put nothing into an
 *   application; under a ban they withhold it (ai-reads.test.ts, tools.test.ts).
 *
 * The grants subgraph (subgraphs/grants/) has no mutations, and the two
 * processors ask no model. Not routes. The assistant host (hosts/assistant)
 * is the stack's scaffold and has no model set; given one, it would reach
 * the drive without the chat's guards.
 *
 * A guessed ban, one no words prove, is not copied to the application. It
 * still stops every model's work on the application, and when it arrives
 * while a model writes, the words stay but the coded check blocks the final
 * package. A review's findings stay too: they are advice to us and never
 * go in a package.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import type { Action } from "document-model";
import { describe, expect, it } from "vitest";
import { answer } from "../../../../editors/grant-management/kit/chat/envelope.js";
import {
  grantChatTools,
  type ChatTool,
} from "../../../../editors/grant-management/kit/chat/tools.js";
import { TYPES } from "../documents.js";
import { draft } from "../jobs/draft.js";
import { match } from "../jobs/match.js";
import { refreshApplication } from "../jobs/refresh-application.js";
import { review } from "../jobs/review.js";
import { suggest } from "../jobs/suggest.js";
import type { ModelRequest } from "../ports.js";
import { JOB_OPERATIONS } from "../write.js";
import { BRIEF, ROWS, scene, withCall } from "./scene.js";
import {
  APPLICATION,
  CALL,
  COMPANY_DRIVE,
  NOW,
  REF_A,
  SETTINGS,
  asAlice,
  type World,
} from "./world.js";

const APP = "application";

/** What the stand-in model writes, wherever it may write. */
const MODEL_TEXT = "The stand-in model wrote this sentence about the pilot.";

/**
 * One answer in every job's shape. Each job reads its own part, and the
 * rest is dropped by its shape. Every part carries the model's words.
 */
const EAGER = {
  // Draft: a statement resting on words that are in the brief.
  statements: [
    {
      text: MODEL_TEXT,
      from: "brief",
      page: 1,
      words: "We install a 2 MWh battery at one site",
    },
  ],
  files: [],
  question: MODEL_TEXT,
  // Review.
  findings: [
    {
      about: "Excellence",
      row: `row:${ROWS.A}`,
      words: null,
      text: MODEL_TEXT,
    },
  ],
  fund: true,
  // Match: the plan, the answer and the second check.
  queries: ["what the company has"],
  plans: [],
  verdict: null,
  summary: MODEL_TEXT,
  parts: [],
  toBuild: [MODEL_TEXT],
  reasons: [
    {
      about: "CONDITION",
      id: "c3",
      outcome: "MET",
      why: MODEL_TEXT,
      proof: "DIRECT",
      sources: [
        {
          key: "fact:company-activity",
          page: 1,
          words: "Battery storage systems",
        },
      ],
    },
  ],
  answers: [],
  checks: [],
  // Suggest: a ranking has no field for words.
  calls: ["file:c1", "file:c2"].map((call) => ({
    call,
    fits: true,
    score: 90,
    because: MODEL_TEXT,
  })),
};

/** A model that answers every question it gets, as long as it is asked. */
function eager(w: World): World {
  return w.reply(...Array.from({ length: 12 }, () => EAGER));
}

/** A ban the funder's own words prove: words on the call's page, as a reading quotes them. */
const PROVEN_BAN = CALL.setCallAiRule({
  rule: "BANNED",
  source: { fileId: "f1", page: 1, words: "Applicants must be registered" },
});

/** The three ways a call comes to ban AI. */
const BANS = [
  ["the funder's words prove", PROVEN_BAN],
  ["a reading guessed with no words", CALL.setCallAiRule({ rule: "BANNED" })],
  [
    "a person set on the call",
    asAlice(CALL.correctDetails({ aiRule: { rule: "BANNED" } })),
  ],
] as const;

/**
 * The application, being prepared with AI allowed by a decider, a confirmed
 * brief, a package, and a draft and a review asked for. The call allows AI
 * until a test bans it.
 */
function asked(): World {
  const w = scene({ stage: "PREPARING", applicationRule: "ALLOWED" });
  return w.act(
    APP,
    asAlice(APPLICATION.requestDraft({ at: NOW })),
    asAlice(
      APPLICATION.addPackage({
        id: "pkg",
        purpose: "REVIEW",
        file: { ref: REF_A, name: "package.zip", mimeType: "application/zip" },
        personalFileIds: [],
        builtAt: NOW,
        callVersion: w.call("call").version,
      }),
    ),
    asAlice(APPLICATION.requestReview({ packageId: "pkg", at: NOW })),
  );
}

/** What a model made that the application holds: its words, and the items marked as its. */
function byModel(w: World) {
  const state = w.application(APP);
  return {
    statements: state.rows.flatMap((row) =>
      row.statements.filter((each) => each.madeBy === "MODEL"),
    ),
    questions: state.rows.flatMap((row) =>
      row.question == null ? [] : [row.question],
    ),
    judgements: state.judgements.filter((each) => each.madeBy === "MODEL"),
    findings: state.findings.filter((each) => each.from === "MODEL"),
  };
}

const NOTHING = { statements: [], questions: [], judgements: [], findings: [] };

const holdsModelText = (w: World) =>
  JSON.stringify(w.application(APP)).includes(MODEL_TEXT);

type Route = {
  name: string;
  run: (w: World) => Promise<unknown>;
  /** Where the route puts a model's words when AI is allowed. */
  writes: keyof typeof NOTHING;
  /** The coded check that blocks the final package while those words are left, if any. */
  blockedBy: string | null;
};

const ROUTES: Route[] = [
  {
    name: "Draft",
    run: (w) => draft(w.ports, APP),
    writes: "statements",
    blockedBy: "ai.banned-text",
  },
  {
    name: "Review",
    run: (w) => review(w.ports, APP),
    writes: "findings",
    blockedBy: null,
  },
  {
    name: "Match",
    run: (w) => match(w.ports, APP),
    writes: "judgements",
    blockedBy: "ai.banned-judgement",
  },
];

/** The piece's code under lib, by path from lib, with comments taken out. */
function codeFiles(folder = join(import.meta.dirname, "..")) {
  const lib = join(import.meta.dirname, "..");
  const files: { name: string; code: string }[] = [];
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "tests") files.push(...codeFiles(path));
    } else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts")) {
      const code = readFileSync(path, "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/^\s*\/\/.*$/gm, "");
      files.push({ name: relative(lib, path), code });
    }
  }
  return files;
}

describe("The routes this file covers are all there are", () => {
  it("names every file of the piece that asks a model", () => {
    // A new one is a new route until the header says why it isn't.
    expect(
      codeFiles()
        .filter((file) => /\baskModel\s*\(/.test(file.code))
        .map((file) => file.name)
        .toSorted(),
    ).toEqual([
      // Draft's own first ask. Its plan is never stored.
      "answer-plan.ts",
      "ask-model.ts",
      "jobs/company-profile.ts",
      "jobs/draft.ts",
      "jobs/find-facts.ts",
      "jobs/match.ts",
      "jobs/read-call.ts",
      "jobs/read-evidence.ts",
      "jobs/review.ts",
      "jobs/suggest.ts",
      "jobs/translate.ts",
      "sources/web-page.ts",
    ]);
  });

  it("knows which of a job's operations on an application carry a model's words", () => {
    const modelWords = [
      "DRAFT_ROW",
      "PROPOSE_JUDGEMENTS",
      "RECORD_REVIEW",
      "SET_MATCH",
    ];
    // Ids, times, the ban, and words code writes itself.
    const codeOnly = [
      "SET_CALL",
      "SET_AI_RULE",
      "CLAIM_MATCH",
      "MATCH_FAILED",
      "FINISH_REFRESH",
      "MARK_MISSED",
      "SYNC_CALL",
      "FINISH_DRAFT",
      "RECORD_CHECKS",
      "FINISH_REVIEW",
      "LOG_AI_USE",
      "PROPOSE_RESULT",
      // The vault's source id, and the job's own words for a failed send.
      "RECORD_WRITE_BACK_SENT",
      "RECORD_WRITE_BACK_FAILED",
    ];
    expect(JOB_OPERATIONS[TYPES.application].toSorted()).toEqual(
      [...modelWords, ...codeOnly].toSorted(),
    );
  });
});

describe.each(BANS)("A ban %s", (_how, ban) => {
  it("stops both match asks before the vault search", async () => {
    const w = eager(
      asked()
        .act("call", ban)
        .act(
          "settings",
          asAlice(SETTINGS.setVaultDrive({ vaultDriveId: "vault" })),
        ),
    );
    await match(w.ports, APP);
    expect(w.sent).toEqual([]);
    expect(w.application(APP).matchProblem?.code).toBe("AI_RULE");
  });
  it.each(ROUTES)(
    "stops $name before it asks a model, and leaves no model text",
    async ({ run }) => {
      const w = eager(asked().act("call", ban));
      expect(w.application(APP).aiRule).toBe("ALLOWED");
      await run(w);
      expect(w.sent).toEqual([]);
      expect(byModel(w)).toEqual(NOTHING);
      expect(holdsModelText(w)).toBe(false);
    },
  );
});

describe("With AI allowed, the same routes write the model's words", () => {
  it.each(ROUTES)("$name writes them", async ({ run, writes }) => {
    const w = eager(asked());
    await run(w);
    expect(w.sent.length).toBeGreaterThan(0);
    expect(byModel(w)[writes].length).toBeGreaterThan(0);
    expect(holdsModelText(w)).toBe(true);
  });
});

describe("A ban that arrives while the model writes", () => {
  /** A model that answers, and while it does, the ban lands on the call. */
  function banWhileWriting(w: World, ban: Action): World {
    let banned = false;
    const answering = (_request: ModelRequest) => {
      if (!banned) w.act("call", ban);
      banned = true;
      return JSON.stringify(EAGER);
    };
    return w.reply(...Array.from({ length: 12 }, () => answering));
  }

  // Match reads both rules again after its last answer, so nothing gets in.
  const LETS_IN = ROUTES.filter((route) => route.name !== "Match");

  it.each([PROVEN_BAN, CALL.setCallAiRule({ rule: "BANNED" })])(
    "Match: stores nothing",
    async (ban) => {
      const w = banWhileWriting(asked(), ban);
      await match(w.ports, APP);
      expect(byModel(w)).toEqual(NOTHING);
      expect(holdsModelText(w)).toBe(false);
    },
  );

  it("Match: a ban after it takes the words out, or blocks the final package when no words prove it", async () => {
    const proven = eager(asked());
    await match(proven.ports, APP);
    expect(holdsModelText(proven)).toBe(true);
    proven.act("call", PROVEN_BAN);
    await refreshApplication(proven.ports, APP);
    expect(byModel(proven)).toEqual(NOTHING);
    expect(holdsModelText(proven)).toBe(false);

    const guessed = eager(asked());
    await match(guessed.ports, APP);
    guessed.act("call", CALL.setCallAiRule({ rule: "BANNED" }));
    await refreshApplication(guessed.ports, APP);
    expect(
      guessed
        .application(APP)
        .findings.filter((each) => each.check === "ai.banned-judgement"),
    ).toMatchObject([{ blocks: true }]);
  });

  it.each(LETS_IN)(
    "$name: the refresh that follows the funder's proven ban takes the words out",
    async ({ run }) => {
      const w = banWhileWriting(asked(), PROVEN_BAN);
      await run(w);
      // The application still said allowed, so the words got in.
      expect(holdsModelText(w)).toBe(true);
      // A reading ends by refreshing the call's applications.
      await refreshApplication(w.ports, APP);
      expect(w.application(APP).aiRule).toBe("BANNED");
      expect(byModel(w)).toEqual(NOTHING);
      expect(holdsModelText(w)).toBe(false);
    },
  );

  it.each(LETS_IN.filter((route) => route.blockedBy !== null))(
    "$name: under a guessed ban the words stay, and the final package is blocked",
    async ({ run, blockedBy }) => {
      const w = banWhileWriting(
        asked(),
        CALL.setCallAiRule({ rule: "BANNED" }),
      );
      await run(w);
      await refreshApplication(w.ports, APP);
      expect(holdsModelText(w)).toBe(true);
      expect(
        w.application(APP).findings.filter((each) => each.check === blockedBy),
      ).toMatchObject([{ blocks: true }]);
    },
  );
});

describe("Suggest under the ban", () => {
  it("asks a model to rank calls, by design, and puts none of its words in an application", async () => {
    // A second banned call the company has no application for yet.
    const w = eager(
      withCall(asked(), "second", null)
        .act("call", PROVEN_BAN)
        .act("second", PROVEN_BAN)
        .act("settings", asAlice(SETTINGS.setSuggesting({ on: true }))),
    );
    const result = await suggest(w.ports);
    expect(w.sent.length).toBeGreaterThan(0);
    expect(result).toMatchObject({ suggested: 1 });
    const applications = [...w.entries.values()].filter(
      (each) => each.type === TYPES.application,
    );
    expect(applications).toHaveLength(2);
    for (const each of applications) {
      expect(JSON.stringify(w.state(each.id))).not.toContain(MODEL_TEXT);
    }
  });
});

describe("The chat under the ban", () => {
  const toName = (type: string) =>
    type
      .toLowerCase()
      .replace(/_([a-z])/g, (_all, letter: string) => letter.toUpperCase());
  const CREATORS: Record<string, object> = {
    [TYPES.application]: APPLICATION,
    [TYPES.call]: CALL,
  };

  /**
   * The chat's addActions over a host that runs each action on the world,
   * signed by Alice, as the server's tool client signs the person's writes.
   */
  function chatOn(w: World) {
    const sent: unknown[] = [];
    const host: ChatTool = {
      name: "addActions",
      description: "addActions from the host.",
      inputSchema: {},
      annotations: { title: "addActions", readOnlyHint: false },
      callback: (args) => {
        sent.push(args);
        const { documentId, actions } = args as {
          documentId: string;
          actions: { type: string; input: unknown }[];
        };
        const creators = CREATORS[w.entries.get(documentId)?.type ?? ""];
        for (const each of actions) {
          const create = (
            creators as Record<string, (input: unknown) => Action>
          )[toName(each.type)];
          w.act(documentId, asAlice(create(each.input)));
        }
        return Promise.resolve(answer({ success: true }));
      },
    };
    const [addActions] = grantChatTools(
      [host],
      { vaultDriveId: null, driveId: COMPANY_DRIVE },
      {
        resolve: (id) => {
          const entry = w.entries.get(id);
          return Promise.resolve(
            entry === undefined
              ? null
              : { id, documentType: entry.type, global: w.state(id) },
          );
        },
        inDrive: (id) => w.entries.has(id),
        writeRefusal: () => null,
      },
    );
    return {
      send: (documentId: string, type: string, input: object) =>
        addActions.callback({ documentId, actions: [{ type, input }] }),
      sent,
    };
  }

  const banned = () =>
    scene({ stage: "PREPARING", applicationRule: "ALLOWED" }).act(
      "call",
      PROVEN_BAN,
    );
  const statements = [
    {
      id: "s1",
      text: MODEL_TEXT,
      sources: [{ kind: "PERSON", seenAt: NOW }],
    },
  ];

  it.each([
    ["DRAFT_ROW", { rowId: ROWS.A, statements, evidenceIds: [] }],
    ["SET_MATCH", { summary: MODEL_TEXT }],
    ["MATCH_FAILED", { code: MODEL_TEXT }],
    ["WRITE_ROW", { rowId: ROWS.A, statements, evidenceIds: [] }],
    ["ANSWER_QUESTION", { rowId: ROWS.A, answer: MODEL_TEXT }],
    ["SET_BRIEF", { ...BRIEF, work: MODEL_TEXT }],
    [
      "JUDGE_CONDITION",
      { id: "j1", conditionId: "c3", outcome: "MET", why: MODEL_TEXT },
    ],
    [
      "PROPOSE_JUDGEMENTS",
      {
        judgements: [
          {
            id: "j1",
            conditionId: "c3",
            outcome: "MET",
            why: MODEL_TEXT,
            sources: [],
            byModel: true,
          },
        ],
      },
    ],
    [
      "RECORD_REVIEW",
      {
        findings: [{ id: "f1", check: "Excellence", text: MODEL_TEXT }],
        notReviewed: [],
      },
    ],
  ] as const)(
    "refuses %s with the model's words before the host is asked",
    async (type, input) => {
      const w = banned();
      const chat = chatOn(w);
      expect(await chat.send(APP, type, input)).toMatchObject({
        isError: true,
      });
      expect(chat.sent).toEqual([]);
      expect(holdsModelText(w)).toBe(false);
    },
  );

  it("sends a request for a draft, and the drafting job writes nothing", async () => {
    const w = eager(banned());
    const chat = chatOn(w);
    expect(
      await chat.send(APP, "REQUEST_DRAFT", { at: NOW }),
    ).not.toHaveProperty("isError");
    expect(w.application(APP).draftAskedAt).toBe(NOW);
    expect(await draft(w.ports, APP)).toMatchObject({ stopped: "AI_RULE" });
    expect(w.sent).toEqual([]);
    expect(byModel(w)).toEqual(NOTHING);
    expect(holdsModelText(w)).toBe(false);
  });

  it("can't loosen the call's rule", async () => {
    const w = banned();
    const chat = chatOn(w);
    expect(
      await chat.send("call", "CORRECT_DETAILS", {
        aiRule: { rule: "ALLOWED" },
      }),
    ).toMatchObject({ isError: true });
    expect(chat.sent).toEqual([]);
    expect(w.call("call").aiRule?.rule).toBe("BANNED");
  });

  const budgetLine = {
    id: "b1",
    category: "Pilot",
    description: MODEL_TEXT,
    amount: 1000,
    eligible: true,
  };

  // A budget line's category and description go to the funder, so they are
  // a person's words, as the brief is.
  it("refuses a budget line in the model's words", async () => {
    const w = banned();
    const chat = chatOn(w);
    expect(await chat.send(APP, "SET_BUDGET_LINE", budgetLine)).toMatchObject({
      isError: true,
    });
    expect(chat.sent).toEqual([]);
    expect(holdsModelText(w)).toBe(false);
  });

  it("with AI allowed, the chat's request for a draft has the model's words drafted", async () => {
    const w = eager(scene({ stage: "PREPARING", applicationRule: "ALLOWED" }));
    await chatOn(w).send(APP, "REQUEST_DRAFT", { at: NOW });
    await draft(w.ports, APP);
    expect(byModel(w).statements.length).toBeGreaterThan(0);
  });
});
