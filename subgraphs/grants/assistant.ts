/**
 * What Grant Management brings along for an AI of another app on this
 * Switchboard, such as a bot in Power Chat: how its records are meant, its
 * history tools, and its own rules of what stays out of an AI.
 *
 * It is left in a registry that all packages share (`powerhouse.assistants` on
 * globalThis, a Map by package name), so neither side imports the other. Who
 * uses it checks who may read the drive, reads the records itself, and passes
 * `ask`: queries to this Switchboard, in process, with the access of the
 * person it answers for. Nothing here writes, except what a person lets happen
 * in assistant-changes.ts.
 */
import { z } from "zod";
import { hideByAiRule } from "../../editors/grant-management/kit/chat/ai-reads.js";
import {
  factsOf,
  grantHistoryTools,
  RECENT_CHANGES_TOOL,
  RECORD_HISTORY_TOOL,
} from "../../editors/grant-management/kit/chat/history-tools.js";
import type {
  OperationLike,
  RecordFacts,
} from "../../editors/grant-management/kit/chat/history.js";
import {
  hidePrivate,
  hidePrivateHistory,
  KEPT_TEXT_REFUSED,
  PRIVATE_NOTE,
  quotesKept,
  type ChatPrivacy,
  type EvidenceLabels,
} from "../../editors/grant-management/kit/chat/private-data.js";
import { redactToolResult } from "../../editors/grant-management/kit/chat/redact.js";
import type { CallState } from "../../editors/grant-management/lib/call/types.js";
import { readingFailedText } from "../../editors/grant-management/lib/now/wording.js";
import { grantChanges, type Stored } from "./assistant-changes.js";
import { howReadingIs } from "./assistant-reading.js";

export interface AssistantContext {
  driveId: string;
  /** The types of records the bot was let into; null for all. */
  types: readonly string[] | null;
  now: number;
  /** A query to a subgraph by name, or to the Switchboard's own documents (null). Rejects on any error. */
  ask(
    subgraph: string | null,
    query: string,
    variables?: Record<string, unknown>,
  ): Promise<Record<string, unknown>>;
  /** What the asking app calls these people, by lowercase address. */
  names(addresses: readonly string[]): Promise<ReadonlyMap<string, string>>;
}

export interface StoredRecord {
  id: string;
  type: string;
  name: string;
  state: unknown;
}

const REGISTRY = Symbol.for("powerhouse.assistants");
const PACKAGE = "@powerhousedao/grant-management";
const SETTINGS = "grant-management/settings";
const EVIDENCE = "grant-management/evidence";
const CALL = "grant-management/call";
/** What a bot may be let into. The others hold what only the app's own chat sees through. */
const OPEN = [CALL, "grant-management/source"];
/** Records read in one request; a drive holds hundreds. */
const MOST_RECORDS = 5000;
/** As many changes as the history tool ever shows. */
const MOST_CHANGES = 30;

interface Item {
  id: string;
  documentType: string;
  name: string | null;
  createdAtUtcIso: string;
  lastModifiedAtUtcIso: string;
  revisionsList: { scope: string; revision: number }[];
  state: unknown;
}

const ITEMS = `query Records($driveId: String!, $type: String!) {
  findDocuments(search: { parentId: $driveId, type: $type }, paging: { limit: ${MOST_RECORDS} }) {
    items { id documentType name createdAtUtcIso lastModifiedAtUtcIso revisionsList { scope revision } state }
  }
}`;
const itemsOf = async (
  ctx: AssistantContext,
  type: string,
): Promise<Item[]> => {
  const { findDocuments } = await ctx.ask(null, ITEMS, {
    driveId: ctx.driveId,
    type,
  });
  return (findDocuments as { items: Item[] }).items;
};

/** The records the drive still holds; the Switchboard also finds ones that were removed from it. */
async function nodesOf(ctx: AssistantContext): Promise<Map<string, string>> {
  const { document } = await ctx.ask(
    null,
    `query Drive($id: String!) { document(idOrSlug: $id) { document { state } } }`,
    { id: ctx.driveId },
  );
  type Node = { id: string; kind: string; documentType?: string };
  const { state } = (
    document as { document: { state: { global: { nodes: Node[] } } } }
  ).document;
  return new Map(
    state.global.nodes.flatMap(({ id, kind, documentType }) =>
      kind === "file" && documentType ? [[id, documentType] as const] : [],
    ),
  );
}

/** The records the bot may read, and the calls among them as they are stored. */
async function recordsOf(
  ctx: AssistantContext,
): Promise<{ records: RecordFacts[]; calls: Map<string, unknown> }> {
  const nodes = await nodesOf(ctx);
  const types = OPEN.filter((type) => ctx.types?.includes(type) ?? true);
  const items = (await Promise.all(types.map((type) => itemsOf(ctx, type))))
    .flat()
    .filter(({ id }) => nodes.has(id));
  return {
    records: items.map(({ id, documentType, name, state, ...item }) =>
      factsOf({
        header: {
          id,
          documentType,
          name: name ?? "",
          createdAtUtcIso: item.createdAtUtcIso,
          lastModifiedAtUtcIso: item.lastModifiedAtUtcIso,
          revision: Object.fromEntries(
            item.revisionsList.map(({ scope, revision }) => [scope, revision]),
          ),
        },
        state,
      }),
    ),
    calls: new Map(
      items.flatMap((item) =>
        item.documentType === CALL ? [[item.id, globalOf(item)] as const] : [],
      ),
    ),
  };
}

const globalOf = ({ state }: Pick<Item, "state">) =>
  (state as { global?: unknown }).global;

/** What the drive's rules need to know: what people kept from AI, and the labels of every file. */
async function privacyOf(ctx: AssistantContext): Promise<ChatPrivacy> {
  const [settings, evidence] = await Promise.all([
    itemsOf(ctx, SETTINGS),
    itemsOf(ctx, EVIDENCE),
  ]);
  return {
    settings: {
      keptFromModels: settings.flatMap(
        (item) =>
          (globalOf(item) as Partial<ChatPrivacy["settings"]> | undefined)
            ?.keptFromModels ?? [],
      ),
    },
    evidence: new Map(
      evidence.map((item) => [
        item.id,
        (globalOf(item) ?? {}) as EvidenceLabels,
      ]),
    ),
  };
}

/** A call whose funder bans AI is withheld whole, its name too. */
const byAiRule = (value: unknown, calls: ReadonlyMap<string, unknown>) =>
  hideByAiRule(value, (ids) =>
    Promise.resolve(
      ids.flatMap((id) =>
        calls.has(id)
          ? [{ id, documentType: CALL, global: calls.get(id) }]
          : [],
      ),
    ),
  );

async function operationsOf(
  ctx: AssistantContext,
  id: string,
  since: number,
): Promise<OperationLike[]> {
  const { document } = await ctx.ask(
    null,
    `query History($id: String!, $since: Int) {
      document(idOrSlug: $id) {
        document {
          operations(filter: { scopes: ["global"], sinceRevision: $since }, paging: { limit: ${MOST_CHANGES} }) {
            items { index timestampUtcMs error action { type input context { signer { user { address } app { name } } } } }
          }
        }
      }
    }`,
    { id, since },
  );
  return (document as { document: { operations: { items: OperationLike[] } } })
    .document.operations.items;
}

/** The people's names from the settings, of which a bot learns nothing else, then the asking app's. */
async function namesFor(
  ctx: AssistantContext,
  operations: readonly OperationLike[],
) {
  const signers = operations.flatMap(
    ({ action }) => action.context?.signer?.user?.address ?? [],
  );
  if (signers.length === 0) return () => undefined;
  const [known, settings] = await Promise.all([
    ctx.names([...new Set(signers)]),
    itemsOf(ctx, SETTINGS),
  ]);
  const names = new Map(known);
  for (const { state } of settings) {
    const { people } = (
      state as {
        global: { people?: { address?: string | null; name: string }[] };
      }
    ).global;
    for (const { address, name } of people ?? [])
      if (address && name.trim()) names.set(address.toLowerCase(), name.trim());
  }
  return (address: string) => names.get(address.toLowerCase());
}

interface Result {
  isError?: boolean;
  content: { text: string }[];
  structuredContent?: unknown;
}

/**
 * How well a company fits rests on facts about it, some from private files:
 * never for a bot. Why a reading failed is a code, which it gets in words.
 */
function forBots(value: unknown): unknown {
  type Row = { change: string; details?: unknown };
  const { history } = value as { history?: Row[] };
  const shown = (row: Row): Row => {
    if (row.change === "SET_FIT") return { ...row, details: PRIVATE_NOTE };
    if (row.change !== "FAIL_READING") return row;
    const { why } = (row.details ?? {}) as { why?: string };
    return { ...row, details: { why: readingFailedText(why) } };
  };
  return history
    ? { ...(value as object), history: history.map(shown) }
    : value;
}

/** A tool of the app's own chat, run once for a bot. */
async function run(
  name: string,
  args: Record<string, unknown>,
  ctx: AssistantContext,
) {
  const [{ records, calls }, privacy] = await Promise.all([
    recordsOf(ctx),
    privacyOf(ctx),
  ]);
  const one = records.find(({ documentId }) => documentId === args.documentId);
  if (name === RECORD_HISTORY_TOOL && !one)
    return {
      text: "That isn't the id of a record you can read here.",
      documents: [],
    };
  // Read before the tool runs, since it asks for names one by one.
  const operations = one
    ? await operationsOf(
        ctx,
        one.documentId,
        Math.max(0, one.revision - MOST_CHANGES),
      )
    : [];
  const nameFor = await namesFor(ctx, operations);
  const tools = grantHistoryTools(
    {
      space: never,
      records: () => Promise.resolve(records),
      operations: () => Promise.resolve(operations),
      nameFor,
    },
    ctx.driveId,
  );
  const tool = tools.find((t) => t.name === name);
  if (!tool) throw new Error(`Grant Management has no tool "${name}"`);
  const { isError, content, structuredContent } = (await tool.callback(
    args,
    ctx,
  )) as Result;
  if (isError) return { text: content[0].text, documents: [] };
  // The same rules in the same order as the app's own chat (kit/chat/tools.ts).
  const shown = forBots(hidePrivateHistory(structuredContent, privacy));
  if (quotesKept(shown, privacy))
    return { text: KEPT_TEXT_REFUSED, documents: [] };
  const text = JSON.stringify(
    redactToolResult({}, await byAiRule(shown, calls)),
  );
  const named = records.filter(({ documentId }) => text.includes(documentId));
  const readable = await clean(
    named.map(({ documentId: id, documentType: type, title }) => ({
      id,
      type,
      name: title,
      state: calls.get(id) ?? {},
    })),
    ctx,
  );
  return {
    text,
    documents: readable.map(({ id, name: title }) => ({ id, title })),
  };
}

/** What is left of a record for an AI: the app's own rules, over the record as it is stored. */
async function clean(records: readonly StoredRecord[], ctx: AssistantContext) {
  const privacy = await privacyOf(ctx);
  const calls = new Map(
    records.flatMap(({ id, type, state }) =>
      type === CALL ? [[id, state] as const] : [],
    ),
  );
  return Promise.all(
    records.map(async ({ id, type, name, state }) => {
      const view = hidePrivate(
        { id, documentType: type, name, state: { global: state } },
        privacy,
      );
      if (quotesKept(view, privacy))
        return {
          id,
          name: "Kept from AI",
          state: { withheld: KEPT_TEXT_REFUSED },
        };
      const checked = redactToolResult({}, await byAiRule(view, calls)) as {
        withheld?: string;
        name?: string;
        state?: { global?: unknown; withheld?: string };
      };
      if (checked.withheld)
        return {
          id,
          name: "A call that AI may not read",
          state: { withheld: checked.withheld },
        };
      if (checked.state?.withheld)
        return {
          id,
          name: "Kept from AI",
          state: { withheld: checked.state.withheld },
        };
      return { id, name: checked.name ?? name, state: checked.state?.global };
    }),
  );
}

/** The same, with the reading in a sentence instead of codes. */
const cleanForBots: typeof clean = async (records, ctx) => {
  const left = await clean(records, ctx);
  return left.map((record, at) => {
    const state = record.state as Partial<CallState> | null | undefined;
    if (records[at].type !== CALL || !Array.isArray(state?.files))
      return record;
    const {
      readingProblem: _,
      readingBy: __,
      readAskedAt: ___,
      ...rest
    } = state as CallState;
    const { text } = howReadingIs(state as CallState, ctx.now);
    return { ...record, state: { ...rest, reading: text } };
  });
};

const storedOf = (item: Item): Stored => ({
  id: item.id,
  revision:
    item.revisionsList.find(({ scope }) => scope === "global")?.revision ?? 0,
  global: globalOf(item),
});

/** The records of a kind that an AI may read, by the same rules as above. */
async function readable(
  ctx: AssistantContext,
  type: string,
): Promise<Stored[]> {
  const nodes = await nodesOf(ctx);
  const items = (await itemsOf(ctx, type)).filter(({ id }) => nodes.has(id));
  const left = await clean(
    items.map((item) => ({
      id: item.id,
      type,
      name: item.name ?? "",
      state: globalOf(item),
    })),
    ctx,
  );
  return items.flatMap((item, index) => {
    const { state } = left[index];
    const isKept = typeof state !== "object" || !state || "withheld" in state;
    return isKept ? [] : [{ ...storedOf(item), global: state }];
  });
}

async function stored(
  ctx: AssistantContext,
  type: string,
  id: string,
): Promise<Stored | undefined> {
  const [nodes, items] = await Promise.all([nodesOf(ctx), itemsOf(ctx, type)]);
  const item = nodes.has(id) && items.find((each) => each.id === id);
  return item ? storedOf(item) : undefined;
}

/** What the tools say of themselves here: no other chat, and no drive's own history. */
const DESCRIPTIONS: Record<string, string> = {
  [RECENT_CHANGES_TOOL]:
    "Which calls and sources were added or changed in Grant Management, the most recently changed first: each one's kind, title, when it was added (createdAt), when it last changed (lastChangedAt) and how many changes it has had. For what is new, and what changed this week or since a date. since keeps only records added or changed from then and marks those added since (addedSince).",
  [RECORD_HISTORY_TOOL]:
    "Who changed one call or source of Grant Management, when, and what: its changes, the newest first, each with the time (at), the operation (change, e.g. CORRECT_DATE), who made it (by; null when nobody known signed it) and the change's details. For how a date or a condition came to say what it says now, and what it said before.",
};

const INSTRUCTIONS = `Grant Management is the team's app for going from a funding call to a submitted application. Open to you are calls (dates, AI rule, amounts, what the funder wants, conditions, requirements, criteria) and sources (where new calls come from). Companies, evidence, applications and settings are not: say so when a question needs them, and that people read them in the app.

- Records say what holds now. ${RECENT_CHANGES_TOOL} says what is new or changed and when, ${RECORD_HISTORY_TOOL} who changed a call and what it said before.
- Give a deadline with its time and time zone when the call has them, and say when a call is open all year (rolling). A date or an item that a person corrected holds over what was read from the call.
- A source that failed is never "no new calls": say that it failed and when it last worked (last good at).
- Whether a company fits a call or may apply is worked out in the app from facts you can't read. Name the call's conditions and what would have to be shown for each. Never say that it matches, and never give a score or a chance of winning.
- When a funder bans AI, the call is withheld from you whole. Say so with the reason given, and that people can read it in the app. Never guess what is withheld or try to get round it.
- When AI use is only not stated, say that it isn't stated. Never help to write an application's text: the app checks for each one whether AI is allowed.
- Use the team's words: call, funder, condition, requirement, criterion, source; not document, operation or id.

Changing something: a card waits for a yes, then the app goes on by itself. How it ended is on the card, or else in the call's "reading": tell it when you are asked again, with what is still missing and the next step. Never call something finished before that. What you give for a call counts as a person's word, and no reading corrects it: take it from the funder's page or from a person here, leave out the rest, and never guess.

- add_call needs the link of the call's own page, or its pasted text with a title. The app then opens the page and AI reads dates, amounts, conditions, requirements and criteria, within minutes. Finished when it says "Read: …".
- update_call needs what is different and who says so. A new link is opened and read as for a new call; anything else is finished at once.
- add_to_call gives a call another page of the funder, or text that somebody pasted, word for word; then all is read again.
- read_call has the same pages opened and read again.
- add_source and update_source need a name, and the address of a page that lists calls. The first check comes with the next daily run, so no calls are there before. When a check failed, the source says why: correct its address or turn it off. delete_source is for good; its calls stay.

When a call "couldn't be read", it says why. A page that shows its text only in a browser: ask for its text here and use add_to_call, or have somebody add it as a PDF in the app; the same link again doesn't help. A link that fails: ask for the right one and use update_call. No conditions found: ask for the page or guide with the rules. The AI service or its limit: use read_call later, or an administrator looks at the app's settings.

Only people do this, in the app: confirm a reading, correct conditions and the rule on AI, add PDFs and other files, judge whether a company fits, decide go or no-go, start and write an application.`;

export const assistant = {
  version: 1,
  editors: ["grant-management"],
  types: [CALL, SETTINGS],
  name: "Grants",
  about:
    "Which calls are new or changed and since when, and who changed a date or a condition and what it said before.",
  instructions: INSTRUCTIONS,
  tools: grantHistoryTools(
    {
      space: never,
      records: never,
      operations: never,
      nameFor: () => undefined,
    },
    "",
  ).map(({ name, inputSchema }) => ({
    name,
    description: DESCRIPTIONS[name],
    parameters: z.toJSONSchema(z.object(inputSchema)),
    reads: true,
    run: (args: Record<string, unknown>, ctx: AssistantContext) =>
      run(name, args, ctx),
  })),
  changes: grantChanges({ readable, stored }),
  clean: cleanForBots,
} as const;

function never(): Promise<never> {
  return Promise.reject(new Error("only read for a question"));
}

/** Called when the Switchboard sets the subgraph up; again after a reload, which replaces the offer. */
export function offerAssistant(): void {
  const shared = globalThis as { [REGISTRY]?: Map<string, unknown> };
  (shared[REGISTRY] ??= new Map()).set(PACKAGE, assistant);
}
