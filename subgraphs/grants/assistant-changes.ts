/**
 * What a bot of another app may change in Grant Management: add a call,
 * correct one, give it another page or text, have it read again, and add,
 * change or delete a source to watch. The rest of the
 * app (companies, evidence, applications, settings) is closed to bots, and so
 * is a call whose funder bans AI or that a person kept from AI: it is answered
 * like one that isn't there.
 *
 * `plan` reads and says what would happen, in the words of the screens, and
 * goes through the same forms as they do. `run` does exactly that, with
 * `change`: a mutation in the name of the bot's owner, whom the Switchboard
 * checks. A reducer's refusal fails no mutation, so `run` believes only what
 * it reads back.
 *
 * Whatever has a call read isn't over when it is written: `follow` says, each
 * time it is asked, how the reading goes and how it ended.
 *
 * As in the app's own chat (kit/chat/chat-actions.ts), correcting what a
 * funder said and deleting always wait for a person: they are `careful`.
 */
import { createHash } from "node:crypto";
import { deriveDocumentId, type Action, type PHDocument } from "document-model";
import { z } from "zod";
import { GrantCall } from "../../document-models/grant-call/index.js";
import { same } from "../../document-models/grant-call/v1/values.js";
import { GrantSource } from "../../document-models/grant-source/index.js";
import { inOrder } from "../../editors/grant-management/kit/live-drive/in-order.js";
import {
  dateCorrection,
  dateFields,
  dateFormOf,
  detailsCorrection,
  detailsFormOf,
  type Built,
  type DateCorrection,
  type DetailsCorrection,
  type NewDate,
} from "../../editors/grant-management/lib/call/corrections.js";
import { requestState } from "../../editors/grant-management/lib/call/requests.js";
import {
  fill,
  plainAmount,
} from "../../editors/grant-management/lib/call/text.js";
import type {
  CallDate,
  CallState,
} from "../../editors/grant-management/lib/call/types.js";
import { formatDay } from "../../editors/grant-management/lib/dates.js";
import {
  callLinkKey,
  existingCall,
  isCallLink,
  nameOfNewCall,
} from "../../editors/grant-management/lib/now/add-call.js";
import {
  SOURCE_PRESETS,
  sourceDraftProblem,
  type SourceDraft,
  type SourceDraftProblem,
} from "../../editors/grant-management/lib/sources/presets.js";
import { strings } from "../../editors/grant-management/ui/strings.js";
import type { AssistantContext } from "./assistant.js";
import { howReadingIs, type Reached } from "./assistant-reading.js";

export interface ChangeContext extends AssistantContext {
  /** A mutation on this Switchboard in the name of the bot's owner. Rejects on any error. */
  change(
    subgraph: string | null,
    mutation: string,
    variables?: Record<string, unknown>,
  ): Promise<Record<string, unknown>>;
  /** Ids are made from it, so doing it twice makes nothing twice. */
  changeId: string;
}

/** A call or a source as it is stored. */
export interface Stored {
  id: string;
  /** How many changes it has had. */
  revision: number;
  global: unknown;
}

/** How the changes read; the offer brings its own rules along. */
export interface Reading {
  /** The records of a kind that this bot may read, in what the app's rules leave of them. */
  readable: (ctx: AssistantContext, type: string) => Promise<Stored[]>;
  /** A record as it is now, whoever may see it. */
  stored: (
    ctx: AssistantContext,
    type: string,
    id: string,
  ) => Promise<Stored | undefined>;
}

export interface Line {
  label: string;
  before?: string;
  after: string;
}
export interface Plan<Todo> {
  title: string;
  lines: Line[];
  touches: string[];
  basis: string;
  todo: Todo;
}
export interface Done {
  text: string;
  documents: { id: string; title: string }[];
  /** What `follow` needs, where it isn't over yet. */
  follow?: Follow;
}
interface Follow {
  callId: string;
  /** What was done already: it stays true however the reading ends. */
  done: string;
}

/** As much text as fits on a card in full, beside everything else of a call. */
const MOST_TEXT = 32_000;
const MOST_LINE = 2_000;

const CALL = "grant-management/call";
const SOURCE = "grant-management/source";
type SourceState = ReturnType<
  typeof GrantSource.utils.createDocument
>["state"]["global"];

const text = strings.call;
const words = strings.settings;

/** People read it on the card or as the answer, so it is a sentence of its own. */
const no = (sentence: string) => new Error(sentence);

/** A name in a title of at most 120 letters. */
const short = (name: string) =>
  name.length > 80 ? `${name.slice(0, 79).trimEnd()}…` : name;
const quoted = (name: string | null | undefined) =>
  name?.trim() ? `“${short(name.trim())}”` : "without a title";
/** What a call goes by: until it has a title, the name that its link gave it. */
const nameOf = ({ title, url }: Pick<CallState, "title" | "url">) =>
  title?.trim() || nameOfNewCall({ link: url ?? null, files: [] }) || null;
/** A line holds at most 2,000 letters. */
const cut = (value: string) =>
  value.length > MOST_LINE ? `${value.slice(0, MOST_LINE - 1)}…` : value;
/** All of a text, since somebody says yes to it: in as many lines as it takes. */
function textLines(value: string): Line[] {
  const lines: Line[] = [];
  for (let at = 0; at < value.length; at += MOST_LINE)
    lines.push({
      label: at === 0 ? "Text" : "Text, continued",
      after: value.slice(at, at + MOST_LINE),
    });
  return lines;
}

/** The same id each time for the same change, in the form of the others. */
function idFrom(changeId: string, what: string): string {
  const hex = createHash("sha256").update(`${changeId}:${what}`).digest("hex");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `8${hex.slice(13, 16)}`,
    `a${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join("-");
}

function valueOf<T>(built: Built<T>): T {
  if (!built.ok) throw no(built.message);
  return built.value;
}

export function grantChanges({ readable, stored }: Reading) {
  // ── finding and writing ─────────────────────────────────────────────────

  const kindOf = (type: string) => (type === CALL ? "call" : "source");

  async function records(ctx: AssistantContext, type: string) {
    if (ctx.types && !ctx.types.includes(type))
      throw no(`This bot has no access to ${kindOf(type)}s here.`);
    return readable(ctx, type);
  }

  /** One that isn't there, one of another kind and one kept from AI get the same answer. */
  async function one<State>(ctx: AssistantContext, type: string, id: string) {
    const found = (await records(ctx, type)).find((each) => each.id === id);
    if (!found)
      throw no(
        `That isn't a ${kindOf(type)} that can be changed from here. People find everything in Grant Management.`,
      );
    return { ...found, state: found.global as State };
  }

  /** The same one, still as it was when the change was shown. */
  async function unchanged<State>(
    ctx: AssistantContext,
    type: string,
    { id, revision }: { id: string; revision: number },
  ) {
    const found = await one<State>(ctx, type, id);
    if (found.revision !== revision)
      throw no(
        `This ${kindOf(type)} was changed in the meantime, so nothing was done.`,
      );
    return found;
  }

  const send = (ctx: ChangeContext, id: string, actions: Action[]) =>
    ctx.change(
      null,
      `mutation Change($id: String!, $actions: [JSONObject!]!) {
        mutateDocument(documentIdentifier: $id, actions: $actions) { id }
      }`,
      { id, actions: inOrder(actions) },
    );

  /** Tries it, then says what of `wanted` isn't there; undefined when there is no record at all. */
  async function lacking<State>(
    ctx: ChangeContext,
    type: string,
    id: string,
    write: () => Promise<unknown>,
    wanted: (state: State) => string[],
  ): Promise<{ missing: string[] | undefined; cause?: unknown }> {
    let cause: unknown;
    try {
      await write();
    } catch (error) {
      cause = error;
    }
    const now = await stored(ctx, type, id);
    return { missing: now && wanted(now.global as State), cause };
  }

  /**
   * A new record with its first changes. The server takes only an id that comes
   * from the header's nonce and time, so these are the change's and the plan's:
   * a second run then finds the first one's record.
   */
  async function make<State>(
    ctx: ChangeContext,
    draft: PHDocument,
    { name, at }: { name: string; at: string },
    actions: Action[] | ((id: string) => Promise<Action[]>),
    wanted: (state: State) => string[],
  ): Promise<string> {
    const { documentType, protocolVersions = {} } = draft.header;
    const nonce = idFrom(ctx.changeId, documentType);
    const id = deriveDocumentId({
      documentType,
      createdAtUtcIso: at,
      nonce,
      protocolVersions,
    });
    const document = {
      ...draft,
      header: {
        ...draft.header,
        id,
        name,
        createdAtUtcIso: at,
        lastModifiedAtUtcIso: at,
        sig: { ...draft.header.sig, nonce },
      },
    };
    if (await stored(ctx, documentType, id))
      throw no(`“${name}” was added before, so nothing was done.`);
    const { missing, cause } = await lacking<State>(
      ctx,
      documentType,
      id,
      async () => {
        await ctx.change(
          null,
          `mutation Add($document: JSONObject!, $driveId: String!) {
            createDocument(document: $document, parentIdentifier: $driveId) { id }
          }`,
          { driveId: ctx.driveId, document },
        );
        await send(
          ctx,
          id,
          typeof actions === "function" ? await actions(id) : actions,
        );
      },
      wanted,
    );
    if (!missing)
      throw new Error(`“${name}” couldn't be added to Grant Management.`, {
        cause,
      });
    if (missing.length > 0)
      throw new Error(
        `“${name}” was added, but not all of it was saved: ${missing.join(", ")}. Complete it in Grant Management.`,
        { cause },
      );
    return id;
  }

  /** Changes a record that is there. */
  async function correct<State>(
    ctx: ChangeContext,
    type: string,
    id: string,
    actions: Action[] | (() => Promise<Action[]>),
    wanted: (state: State) => string[],
  ) {
    const { missing, cause } = await lacking<State>(
      ctx,
      type,
      id,
      async () =>
        send(
          ctx,
          id,
          typeof actions === "function" ? await actions() : actions,
        ),
      wanted,
    );
    if (!missing || missing.length > 0)
      throw new Error(
        `Not saved in Grant Management: ${(missing ?? ["the record is gone"]).join(", ")}.`,
        { cause },
      );
  }

  // ── calls ───────────────────────────────────────────────────────────────

  /** A new call before anything is known of it. */
  const NEW_CALL = GrantCall.utils.createDocument().state.global;

  const DETAILS = {
    title: text.fieldTitle,
    funder: text.fieldFunder,
    programme: text.fieldProgramme,
    url: text.fieldLink,
    summary: text.fieldSummary,
    status: text.fieldStatus,
    rolling: text.fieldRolling,
    amountMin: text.fieldAmountMin,
    amountMax: text.fieldAmountMax,
    currency: text.fieldCurrency,
    fundingRate: text.fieldFundingRate,
  } as const;
  type Detail = keyof typeof DETAILS;
  const FIELDS = Object.keys(DETAILS) as Detail[];

  function shown(field: Detail, state: Partial<CallState>): string | undefined {
    const value = state[field];
    if (value == null || value === "") return undefined;
    if (field === "status")
      return strings.vocabulary.callStatuses[value as CallState["status"]]
        .label;
    if (typeof value === "boolean") return value ? "Yes" : "No";
    if (field === "amountMin" || field === "amountMax")
      return plainAmount(Number(value));
    return cut(String(value));
  }

  const dateText = (date: Omit<CallDate, "id" | "corrected">) => {
    const { day, time, timeZone } = dateFormOf(
      { ...date, id: "", corrected: false },
      "",
    );
    return date.timeKnown
      ? fill(text.dateLabelWithTime, {
          day: formatDay(day),
          time,
          zone: timeZone,
        })
      : `${formatDay(day)}, no time given (${timeZone})`;
  };

  const pasted = z
    .string()
    .min(20)
    .max(MOST_TEXT)
    .describe(
      "The funder's text, word for word as a person gave it here. Never your own words or a summary.",
    );
  const ofCall = {
    title: z
      .string()
      .max(300)
      .describe(
        "What the funder calls it. Leave it out unless the page or a person says it: the reading finds it.",
      ),
    link: z
      .string()
      .max(2000)
      .describe("The funder's page of the call, in full, with https://."),
    funder: z.string().max(200).optional().describe("Who gives the money."),
    programme: z
      .string()
      .max(200)
      .optional()
      .describe("The series the call belongs to."),
    summary: z
      .string()
      .max(1500)
      .optional()
      .describe("What the funder wants, in a few plain sentences."),
    status: z.enum(["UPCOMING", "OPEN", "CLOSED", "CANCELLED"]).optional(),
    rolling: z
      .boolean()
      .optional()
      .describe("True when the call is open all year, with no closing date."),
    amountMin: z.number().optional().describe("The smallest grant."),
    amountMax: z.number().optional().describe("The largest grant."),
    currency: z.string().max(3).optional().describe("Such as EUR."),
    fundingRate: z
      .number()
      .optional()
      .describe("How much of the costs the funder pays, in percent."),
    deadline: z
      .object({
        day: z.string().optional().describe("YYYY-MM-DD, the funder's day."),
        time: z
          .string()
          .optional()
          .describe("HH:MM on the funder's clock. Leave out when not given."),
        timeZone: z
          .string()
          .max(60)
          .optional()
          .describe(
            "The funder's, such as Europe/Brussels. A new deadline needs it.",
          ),
        insteadOf: z
          .string()
          .optional()
          .describe(
            "When the call has several deadlines: the day, YYYY-MM-DD, of the one that changes.",
          ),
      })
      .optional()
      .describe("When applications have to be in."),
  };
  type CallGiven = Partial<z.infer<z.ZodObject<typeof ofCall>>>;

  interface DateChange {
    was: CallDate | null;
    /** The new date without its id, or what changes of the one there is. */
    add?: Omit<NewDate, "id">;
    correct?: DateCorrection;
    now: Omit<CallDate, "id" | "corrected">;
  }

  function dateChange(
    dates: CallState["dates"],
    given: CallGiven["deadline"],
  ): DateChange | null {
    if (!given || Object.keys(given).length === 0) return null;
    const { insteadOf, day, time, timeZone } = given;
    const live = dates.filter((d) => d.kind === "CUT_OFF" && !d.gone);
    const meant = insteadOf
      ? live.filter((d) => dateFormOf(d, "").day === insteadOf)
      : live;
    if (insteadOf && meant.length === 0)
      throw no(
        `This call has no deadline on ${formatDay(insteadOf) || insteadOf}.`,
      );
    if (meant.length > 1)
      throw no(
        `This call has several deadlines: ${meant.map(dateText).join("; ")}. Say which one changes.`,
      );
    const was = meant.at(0) ?? null;
    const form = {
      ...dateFormOf(was, ""),
      ...(day ? { day } : {}),
      ...(time ? { time, timeKnown: true } : {}),
      ...(timeZone ? { timeZone } : {}),
    };
    const fields = valueOf(dateFields(form));
    const now = { ...fields, source: null, gone: false };
    if (!was) return { was, add: fields, now };
    const correction = valueOf(dateCorrection(was, form));
    return correction && { was, correct: correction, now };
  }

  interface CallTodo {
    /** What people call it after the change. */
    title: string;
    details: DetailsCorrection | null;
    date: DateChange | null;
  }

  function callPlan(known: CallState | null, given: CallGiven) {
    const held = known ?? NEW_CALL;
    const { link, deadline, amountMin, amountMax, fundingRate, ...rest } =
      given;
    const before = detailsFormOf(held);
    const details = valueOf(
      detailsCorrection(held, {
        ...before,
        ...rest,
        url: link ?? before.url,
        amountMin: amountMin?.toString() ?? before.amountMin,
        amountMax: amountMax?.toString() ?? before.amountMax,
        fundingRate: fundingRate?.toString() ?? before.fundingRate,
      }),
    );
    const date = dateChange(held.dates, deadline);
    const lines = FIELDS.flatMap((field): Line[] => {
      const after = details && shown(field, details as Partial<CallState>);
      if (!after) return [];
      const was = known && shown(field, known);
      return [
        { label: DETAILS[field], ...(was ? { before: was } : {}), after },
      ];
    });
    if (date)
      lines.push({
        label: text.dateCutOff,
        ...(date.was ? { before: dateText(date.was) } : {}),
        after: dateText(date.now),
      });
    return { details, date, lines };
  }

  /** The actions for it, and what has to be there afterwards. */
  function callWork({ details, date }: CallTodo, changeId: string) {
    const dateId = date?.was?.id ?? idFrom(changeId, "deadline");
    return {
      actions: [
        ...(details ? [GrantCall.actions.correctDetails(details)] : []),
        ...(date?.add
          ? [GrantCall.actions.addDate({ ...date.add, id: dateId })]
          : []),
        ...(date?.correct ? [GrantCall.actions.correctDate(date.correct)] : []),
      ],
      wanted: (state: CallState): string[] => {
        const isThere =
          !date ||
          state.dates.some(
            (d) =>
              d.id === dateId &&
              !d.gone &&
              Date.parse(d.at) === Date.parse(date.now.at) &&
              d.timeKnown === date.now.timeKnown &&
              d.timeZone === date.now.timeZone,
          );
        return [
          ...FIELDS.filter(
            (field) =>
              details?.[field] !== undefined &&
              !same(state[field], details[field]),
          ).map((field) => DETAILS[field]),
          ...(isThere ? [] : [text.dateCutOff]),
        ];
      },
    };
  }

  // ── having it read ──────────────────────────────────────────────────────

  /** What a call gets to be read, as the app's own "Add a file" gives it. */
  interface ToRead {
    link?: string;
    text?: string;
  }

  const AFTER = {
    label: "After that",
    after:
      "The app opens the link, keeps a copy, and AI reads the dates and conditions from it.",
  };
  const AFTER_TEXT = {
    label: "After that",
    after:
      "The app keeps the text as a file of the call, and AI reads the dates and conditions from it.",
  };
  const afterOf = ({ link }: ToRead) => (link ? AFTER : AFTER_TEXT);

  const linkFile = (changeId: string) => idFrom(changeId, "page");
  const textFile = (changeId: string) => idFrom(changeId, "text");

  /** Keeps a text as an attachment of the call, in the owner's name, and gives its reference. */
  async function keepText(ctx: ChangeContext, callId: string, words: string) {
    const { grantsKeepText } = await ctx.change(
      "grants",
      `mutation Keep($callId: String!, $name: String!, $text: String!) {
        grantsKeepText(callId: $callId, name: $name, text: $text)
      }`,
      { callId, name: `${text.addFilePasteName}.txt`, text: words },
    );
    return grantsKeepText as `attachment://v1:${string}`;
  }

  async function readActions(
    ctx: ChangeContext,
    callId: string,
    { link, text: words }: ToRead,
  ): Promise<Action[]> {
    return [
      ...(link
        ? [
            GrantCall.actions.addCallFile({
              id: linkFile(ctx.changeId),
              name: link,
              url: link,
            }),
          ]
        : []),
      ...(words
        ? [
            GrantCall.actions.addCallFile({
              id: textFile(ctx.changeId),
              name: `${text.addFilePasteName}.txt`,
              copy: await keepText(ctx, callId, words),
            }),
          ]
        : []),
      GrantCall.actions.requestReading({ at: new Date(ctx.now).toISOString() }),
    ];
  }

  /** What of it the call doesn't have. */
  const lacksFiles = (
    { link, text: words }: ToRead,
    changeId: string,
    { files }: CallState,
  ): string[] => {
    const has = (id: string) => files.some((file) => file.id === id);
    return [
      ...(link && !has(linkFile(changeId)) ? ["the page to read"] : []),
      ...(words && !has(textFile(changeId)) ? ["the text to read"] : []),
    ];
  };

  const hasLink = ({ files }: Pick<CallState, "files">, link: string) =>
    files.some(
      (file) => file.url && callLinkKey(file.url) === callLinkKey(link),
    );

  function checkLink(link: string | undefined) {
    if (link && !isCallLink(link)) throw no(strings.now.addCall.linkInvalid);
  }

  /** How the reading goes that a change asked for. */
  async function follow(
    { callId, done }: Follow,
    ctx: AssistantContext,
  ): Promise<Reached> {
    const found = (await records(ctx, CALL)).find(({ id }) => id === callId);
    if (found) {
      const { state, text } = howReadingIs(found.global as CallState, ctx.now);
      return { state, text: `${done} ${text}` };
    }
    return {
      state: "STUCK",
      text: `It was done. The app keeps this call from AI now, such as because its funder bans AI. People go on with it in Grant Management.`,
    };
  }

  const addCall = offered({
    name: "add_call",
    label: "Add a call",
    about:
      "A call that somebody found, with its link, funder and deadline. The app then opens the link and reads it.",
    description:
      "Adds a funding call that isn't in Grant Management yet. Give its link, or its text when somebody pasted it here, and beyond that only what the funder's page or a person here says: the app keeps what you give as corrected by a person, so a guess stays wrong, and it finds dates, amounts, conditions, requirements and criteria by reading, within minutes. Finished when the call says “Read: …”. It starts no application; people do that in the app.",
    careful: true,
    fields: {
      ...ofCall,
      title: ofCall.title.optional(),
      link: ofCall.link.optional(),
      text: pasted.optional(),
    },
    async plan({ text: words, ...given }, ctx) {
      const { link } = given;
      if (!link && !words) throw no("A call needs its link or its text.");
      if (!link && !given.title)
        throw no("A call without a link needs its title.");
      if (link) refuseTwice(await records(ctx, CALL), link);
      const { details, date, lines } = callPlan(null, given);
      const title =
        given.title ?? nameOfNewCall({ link: link ?? null, files: [] });
      return {
        title: `Add the call ${quoted(title)}`,
        lines: [...lines, ...textLines(words ?? ""), afterOf({ link })],
        touches: [ctx.driveId],
        basis: "new",
        todo: {
          title,
          link,
          text: words,
          details,
          date,
          at: new Date().toISOString(),
        },
      };
    },
    async run(todo: CallTodo & ToRead & { at: string }, ctx) {
      const known = await records(ctx, CALL);
      if (todo.link) refuseTwice(known, todo.link);
      const { actions, wanted } = callWork(todo, ctx.changeId);
      const id = await make<CallState>(
        ctx,
        GrantCall.utils.createDocument(),
        { name: todo.title, at: todo.at },
        // As the app's own "Add a call" does: the link is a file to fetch, and to read.
        async (callId) => [
          ...actions,
          ...(await readActions(ctx, callId, todo)),
        ],
        (state) => [...wanted(state), ...lacksFiles(todo, ctx.changeId, state)],
      );
      const done = `The call ${quoted(todo.title)} is added.`;
      return {
        text: `${done} Its reading is on the way.`,
        documents: [{ id, title: todo.title }],
        follow: { callId: id, done },
      };
    },
    follow,
  });

  const addToCall = offered({
    name: "add_to_call",
    label: "Give a call another page or text",
    about:
      "A further link of the funder, or text that somebody pasted in the chat. The app keeps it with the call and reads the call again.",
    description:
      "Adds a page or a text to a call that is there, and has the call read again. For a call whose page couldn't be opened or shows its text only in a browser, or whose rules are on another page. When somebody gives you what a call's page says, propose this at once with all of it, rather than picking facts out for update_call. The text is the funder's, as a person gave it here; a long text or a PDF is added in the app.",
    careful: true,
    fields: {
      callId: z.string().describe("The call's id."),
      link: ofCall.link.optional().describe("Another page of the funder."),
      text: pasted.optional(),
    },
    async plan({ callId, link: page, text: words }, ctx) {
      const { id, state } = await one<CallState>(ctx, CALL, callId);
      // With a text, a page that is there already only says where it is from.
      const link = page && words && hasLink(state, page) ? undefined : page;
      if (!link && !words) throw no("Give a link or a text to add.");
      checkLink(link);
      if (link && hasLink(state, link))
        throw no(
          "The call has this page already. To have it opened and read again, use read_call.",
        );
      return {
        title: `Add to the call ${quoted(nameOf(state))}`,
        lines: [
          ...(link ? [{ label: text.fieldLink, after: link }] : []),
          ...textLines(words ?? ""),
          afterOf({ link }),
        ],
        touches: [id],
        // Whatever else the call says by then, this only adds to it.
        basis: id,
        todo: {
          id,
          link,
          text: words,
          title: nameOf(state) ?? text.untitledCall,
        },
      };
    },
    async run(todo: ToRead & { id: string; title: string }, ctx) {
      const { state } = await one<CallState>(ctx, CALL, todo.id);
      if (todo.link && hasLink(state, todo.link))
        throw no("The call has this page by now, so nothing was done.");
      await correct<CallState>(
        ctx,
        CALL,
        todo.id,
        () => readActions(ctx, todo.id, todo),
        (now) => lacksFiles(todo, ctx.changeId, now),
      );
      const done = `The call ${quoted(todo.title)} has the new ${todo.link ? "page" : "text"}.`;
      return {
        text: `${done} Its reading is on the way.`,
        documents: [{ id: todo.id, title: todo.title }],
        follow: { callId: todo.id, done },
      };
    },
    follow,
  });

  const readCall = offered({
    name: "read_call",
    label: "Read a call again",
    about:
      "The app opens the call's links once more, and AI reads what they say now. What a person corrected stays.",
    description:
      "Has a call's pages fetched and read again: after a reading that failed because of the AI service or its limit, or when the funder changed the page. It gives nothing new when the page only shows its text in a browser: then add the text with add_to_call.",
    careful: false,
    fields: { callId: z.string().describe("The call's id.") },
    async plan({ callId }, ctx) {
      const { id, state } = await one<CallState>(ctx, CALL, callId);
      const { files, readAskedAt, readingProblem } = state;
      if (files.length === 0)
        throw no(
          "This call has no page or text to read. Add its link or text with add_to_call.",
        );
      // One that has waited longer may have been cut off: the app's own screen
      // offers to ask again then, too.
      if (
        requestState(readAskedAt, new Date(ctx.now).toISOString()) === "RUNNING"
      )
        throw no("This call is being read right now.");
      if (readingProblem === "NEEDS_BROWSER")
        throw no(
          "The call's page shows its text only in a browser, so reading it again finds nothing. Ask for its text and add it with add_to_call.",
        );
      return {
        title: `Read the call ${quoted(nameOf(state))} again`,
        lines: [
          {
            label: "What happens",
            after:
              "The app opens the call's links again, and AI reads the dates and conditions. What a person corrected stays.",
          },
        ],
        touches: [id],
        basis: id,
        todo: {
          id,
          isLinked: files.some(({ url }) => url),
          title: nameOf(state) ?? text.untitledCall,
        },
      };
    },
    async run(todo: { id: string; isLinked: boolean; title: string }, ctx) {
      const at = new Date(ctx.now).toISOString();
      const before = await one<CallState>(ctx, CALL, todo.id);
      await correct<CallState>(
        ctx,
        CALL,
        todo.id,
        [
          ...(todo.isLinked ? [GrantCall.actions.requestFetch({ at })] : []),
          GrantCall.actions.requestReading({ at }),
        ],
        ({ readAskedAt, reading }) =>
          readAskedAt || reading !== before.state.reading
            ? []
            : ["the request to read it"],
      );
      const done = `A new reading of the call ${quoted(todo.title)} was asked for.`;
      return {
        text: `The call ${quoted(todo.title)} is being read again.`,
        documents: [{ id: todo.id, title: todo.title }],
        follow: { callId: todo.id, done },
      };
    },
    follow,
  });

  /** One that the bot may not read isn't told of: the drive then holds it twice, as after "Add anyway". */
  function refuseTwice(calls: Stored[], link: string) {
    const known = calls.map(({ id, global }) => ({
      ...(global as CallState),
      id,
    }));
    const twin = existingCall(known, link);
    if (twin)
      throw no(
        `This drive already has a call with this link: ${quoted(known.find(({ id }) => id === twin.id)?.title)}.`,
      );
  }

  const updateCall = offered({
    name: "update_call",
    label: "Correct a call",
    about:
      "Its deadline, status, title, funder, link, summary or amounts. What was read from the call later doesn't change it back.",
    description:
      "Corrects what Grant Management says about a call: only what the funder's page or a person here says is different. Give only what changes. Another link is opened and read, as for a new call; anything else is finished at once. The rule on AI, conditions, requirements and the go or no-go decision are for people in the app.",
    careful: true,
    fields: {
      callId: z.string().describe("The call's id."),
      ...ofCall,
      title: ofCall.title.optional(),
      link: ofCall.link.optional(),
    },
    async plan({ callId, ...given }, ctx) {
      const { id, revision, state } = await one<CallState>(ctx, CALL, callId);
      const { details, date, lines } = callPlan(state, given);
      if (lines.length === 0)
        throw no("The call says that already, so nothing would change.");
      const link = details?.url ?? undefined;
      if (link)
        refuseTwice(
          (await records(ctx, CALL)).filter((each) => each.id !== id),
          link,
        );
      return {
        title: `Correct the call ${quoted(nameOf(state))}`,
        lines: [
          ...lines,
          ...(link ? [AFTER] : []),
          ...(date
            ? [
                {
                  label: "After that",
                  after:
                    "The call has a new version, so whoever confirmed its reading has to confirm it again.",
                },
              ]
            : []),
        ],
        touches: [id],
        basis: `${id}:${revision}`,
        todo: {
          id,
          revision,
          title: details?.title ?? nameOf(state) ?? text.untitledCall,
          details,
          date,
          link,
        },
      };
    },
    async run(
      todo: CallTodo & { id: string; revision: number; link?: string },
      ctx,
    ) {
      const { state } = await unchanged<CallState>(ctx, CALL, todo);
      const { actions, wanted } = callWork(todo, ctx.changeId);
      const { link } = todo;
      // A page that the call has already is only opened once more.
      const isKnown = link !== undefined && hasLink(state, link);
      const at = new Date(ctx.now).toISOString();
      const toRead = isKnown ? {} : { link };
      await correct<CallState>(
        ctx,
        CALL,
        todo.id,
        async () => [
          ...actions,
          ...(isKnown ? [GrantCall.actions.requestFetch({ at })] : []),
          ...(link ? await readActions(ctx, todo.id, toRead) : []),
        ],
        (now) => [...wanted(now), ...lacksFiles(toRead, ctx.changeId, now)],
      );
      const done = `The call ${quoted(todo.title)} is corrected.`;
      return {
        text: link ? `${done} Its reading is on the way.` : done,
        documents: [{ id: todo.id, title: todo.title }],
        ...(link ? { follow: { callId: todo.id, done } } : {}),
      };
    },
    follow,
  });

  // ── sources ─────────────────────────────────────────────────────────────

  const HOW = {
    WEB_PAGE: [words.sourceReaderWebPage, words.sourceReaderWebPageNote],
    EU_PORTAL: [words.sourceReaderEuPortal, words.sourceReaderEuPortalNote],
    CORDIS: [words.sourceReaderCordis, words.sourceReaderCordisNote],
    BY_HAND: [words.sourceReaderNone, words.sourceReaderNoneNote],
  } as const;
  const PROBLEMS: Record<SourceDraftProblem, string> = {
    TITLE_MISSING: words.sourceTitleRequired,
    URL_INVALID: words.sourceUrlInvalid,
    URL_MISSING: words.sourceUrlRequired,
    READER_GIVES_OTHER: words.sourceReaderGivesOther,
    WINNERS_NEED_READER: words.sourceWinnersNeedReader,
  };

  const ofSource = {
    name: z.string().max(200).describe("Such as the funder's name."),
    link: z
      .string()
      .max(2000)
      .optional()
      .describe(
        "The page that lists the calls, in full, with https://. Not needed for EU_PORTAL, CORDIS and BY_HAND.",
      ),
    howRead: z
      .enum(["WEB_PAGE", "EU_PORTAL", "CORDIS", "BY_HAND"])
      .optional()
      .describe(
        "WEB_PAGE: a page checked every day; what fits nearly always. EU_PORTAL: the search of EU Funding & Tenders. CORDIS: the list of who won EU money, no calls. BY_HAND: nothing checks it, people add its calls.",
      ),
  };
  type SourceGiven = Partial<z.infer<z.ZodObject<typeof ofSource>>>;

  const draftOf = (state: SourceState): SourceDraft => ({
    title: state.title ?? "",
    url: state.url ?? "",
    reader: state.reader ?? null,
    gives: state.gives,
  });

  function draftFrom(
    held: SourceDraft,
    { name, link, howRead }: SourceGiven,
  ): SourceDraft {
    const how = howRead && {
      reader: howRead === "BY_HAND" ? null : howRead,
      gives: howRead === "CORDIS" ? ("WINNERS" as const) : ("CALLS" as const),
    };
    // The two that aren't a page have one address, which the app knows.
    const known =
      how?.reader && how.reader !== "WEB_PAGE"
        ? SOURCE_PRESETS.find(({ reader }) => reader === how.reader)?.url
        : undefined;
    const draft = {
      ...held,
      ...how,
      title: (name ?? held.title).trim(),
      url: (known ?? link ?? held.url).trim(),
    };
    const problem = sourceDraftProblem(draft);
    if (problem) throw no(PROBLEMS[problem]);
    return draft;
  }

  const howOf = ({ reader }: Pick<SourceDraft, "reader">) =>
    HOW[reader ?? "BY_HAND"];

  function sourceLines(held: SourceDraft | null, draft: SourceDraft): Line[] {
    const rows: [string, string | undefined, string][] = [
      [words.sourceTitleLabel, held?.title, draft.title],
      [words.sourceUrlLabel, held?.url, draft.url],
      [words.sourceReaderLabel, held ? howOf(held)[0] : "", howOf(draft)[0]],
    ];
    return rows.flatMap(([label, before, after]) =>
      after === (before ?? "")
        ? []
        : [{ label, ...(before ? { before } : {}), after }],
    );
  }

  /** The source with this address that is there already. */
  function refuseSameAddress(
    sources: Stored[],
    { url }: SourceDraft,
    self?: string,
  ) {
    const key = callLinkKey(url);
    const twin = sources.find(({ id, global }) => {
      const other = (global as SourceState).url;
      return id !== self && key && other && callLinkKey(other) === key;
    });
    if (twin)
      throw no(
        `This drive already has a source with this address: ${quoted((twin.global as SourceState).title)}.`,
      );
  }

  const setSource = (draft: SourceDraft) =>
    GrantSource.actions.setSource({ ...draft, url: draft.url || null });
  /** What of the draft, and of the switch, isn't there. */
  const sourceLacks =
    (draft: SourceDraft | null, active?: boolean) => (state: SourceState) => [
      ...(draft && !same(draftOf(state), draft) ? ["the source"] : []),
      ...(active !== undefined && state.active !== active
        ? [words.sourceWatchLabel]
        : []),
    ];

  const addSource = offered({
    name: "add_source",
    label: "Add a source to watch",
    about:
      "A funder's page or portal where new calls appear. The app then checks it every day.",
    description:
      "Adds a place that Grant Management watches for new calls. Use add_call for one single call. The first check comes with the next daily run, so no calls are there before.",
    careful: false,
    fields: ofSource,
    async plan(given, ctx) {
      const draft = draftFrom(
        { title: "", url: "", reader: "WEB_PAGE", gives: "CALLS" },
        given,
      );
      refuseSameAddress(await records(ctx, SOURCE), draft);
      return {
        title: `Add the source ${quoted(draft.title)}`,
        lines: [
          ...sourceLines(null, draft),
          { label: "After that", after: howOf(draft)[1] },
        ],
        touches: [ctx.driveId],
        basis: "new",
        todo: {
          draft,
          at: new Date().toISOString(),
        },
      };
    },
    async run({ draft, at }: { draft: SourceDraft; at: string }, ctx) {
      refuseSameAddress(await records(ctx, SOURCE), draft);
      const id = await make(
        ctx,
        GrantSource.utils.createDocument(),
        { name: draft.title, at },
        [setSource(draft)],
        sourceLacks(draft),
      );
      return {
        text: `The source ${quoted(draft.title)} is added.${draft.reader ? ` ${words.sourceNotCheckedNote}` : ""}`,
        documents: [{ id, title: draft.title }],
      };
    },
  });

  const updateSource = offered({
    name: "update_source",
    label: "Change a source",
    about:
      "Its name, address or how it is read, and whether the app watches it.",
    description:
      "Changes a source of Grant Management, or turns watching it off or on. Give only what changes. When a check failed, the source says why: correct its address, or turn it off.",
    careful: false,
    fields: {
      sourceId: z.string().describe("The source's id."),
      ...ofSource,
      name: ofSource.name.optional(),
      watch: z
        .boolean()
        .optional()
        .describe("False: nothing checks it any more, until it is true again."),
    },
    async plan({ sourceId, watch, ...given }, ctx) {
      const sources = await records(ctx, SOURCE);
      const { id, revision, state } = await one<SourceState>(
        ctx,
        SOURCE,
        sourceId,
      );
      const held = draftOf(state);
      const isDescribed = Object.keys(given).length > 0;
      const draft = isDescribed ? draftFrom(held, given) : held;
      if (draft.url !== held.url) refuseSameAddress(sources, draft, id);
      const lines = sourceLines(held, draft);
      const isDraft = lines.length > 0;
      const isSwitched = watch !== undefined && watch !== state.active;
      const onOff = (on: boolean) => (on ? "On" : words.sourceOff);
      if (isSwitched)
        lines.push({
          label: words.sourceWatchLabel,
          before: onOff(state.active),
          after: onOff(watch),
        });
      if (lines.length === 0)
        throw no("The source is like that already, so nothing would change.");
      return {
        title: `Change the source ${quoted(held.title)}`,
        lines,
        touches: [id],
        basis: `${id}:${revision}`,
        todo: {
          id,
          revision,
          title: draft.title,
          draft: isDraft ? draft : null,
          ...(isSwitched ? { active: watch } : {}),
        },
      };
    },
    async run(
      todo: {
        id: string;
        revision: number;
        title: string;
        draft: SourceDraft | null;
        active?: boolean;
      },
      ctx,
    ) {
      await unchanged(ctx, SOURCE, todo);
      const { id, title, draft, active } = todo;
      const actions = [
        ...(draft ? [setSource(draft)] : []),
        ...(active === undefined
          ? []
          : [GrantSource.actions.setActive({ active })]),
      ];
      await correct(ctx, SOURCE, id, actions, sourceLacks(draft, active));
      return {
        text: `The source ${quoted(title)} is changed.`,
        documents: [{ id, title }],
      };
    },
  });

  const deleteSource = offered({
    name: "delete_source",
    label: "Delete a source",
    about:
      "For everyone, and for good. The calls found in it stay. Watching can also just be turned off.",
    description:
      "Deletes a source of Grant Management for good; its calls stay. Only when somebody asks for exactly that; to stop checking it, use update_source with watch false.",
    careful: true,
    fields: { sourceId: z.string().describe("The source's id.") },
    async plan({ sourceId }, ctx) {
      const { id, revision, state } = await one<SourceState>(
        ctx,
        SOURCE,
        sourceId,
      );
      const name = quoted(state.title);
      return {
        title: `Delete the source ${name}`,
        lines: [
          ...(state.url
            ? [{ label: words.sourceUrlLabel, after: state.url }]
            : []),
          {
            label: words.sourceDelete,
            after: fill(words.sourceDeleteBody, { name }),
          },
        ],
        touches: [id, ctx.driveId],
        basis: `${id}:${revision}`,
        todo: { id, revision, name },
      };
    },
    async run(todo: { id: string; revision: number; name: string }, ctx) {
      await unchanged(ctx, SOURCE, todo);
      const { missing, cause } = await lacking(
        ctx,
        SOURCE,
        todo.id,
        () =>
          ctx.change(
            null,
            `mutation Delete($id: String!) { deleteDocument(identifier: $id) }`,
            { id: todo.id },
          ),
        () => [],
      );
      if (missing)
        throw new Error(`The source ${todo.name} couldn't be deleted.`, {
          cause,
        });
      return { text: `The source ${todo.name} is deleted.`, documents: [] };
    },
  });

  return [
    addCall,
    updateCall,
    addToCall,
    readCall,
    addSource,
    updateSource,
    deleteSource,
  ];
}

/** An AI fills in what it doesn't know with nothing: that is as good as not given. */
function given(value: unknown): unknown {
  if (value === null || typeof value !== "object" || Array.isArray(value))
    return typeof value === "string" ? value.trim() : value;
  return Object.fromEntries(
    Object.entries(value)
      .map(([key, inner]) => [key, given(inner)] as const)
      .filter(([, inner]) => inner !== null && inner !== ""),
  );
}

/** A change as Power Chat takes it: what the AI gave is checked before `plan` sees it. */
function offered<Fields extends z.ZodRawShape, Todo>({
  fields,
  plan,
  run,
  follow,
  ...rest
}: {
  name: string;
  label: string;
  about: string;
  description: string;
  careful: boolean;
  fields: Fields;
  plan: (
    args: z.infer<z.ZodObject<Fields>>,
    ctx: AssistantContext,
  ) => Promise<Plan<Todo>>;
  run: (todo: Todo, ctx: ChangeContext) => Promise<Done>;
  follow?: (what: Follow, ctx: AssistantContext) => Promise<Reached>;
}) {
  const schema = z.object(fields);
  return {
    ...rest,
    parameters: z.toJSONSchema(schema),
    async plan(
      args: Record<string, unknown>,
      ctx: AssistantContext,
    ): Promise<Plan<unknown>> {
      const read = schema.safeParse(given(args));
      if (!read.success)
        throw no(
          `Missing, or not as it has to be: ${read.error.issues[0].path.join(" ")}.`,
        );
      return plan(read.data, ctx);
    },
    run: (todo: unknown, ctx: ChangeContext) => run(todo as Todo, ctx),
    /** Asked again after `run`, with what it gave as `follow`, until it isn't WAITING. */
    ...(follow
      ? {
          follow: (what: unknown, ctx: AssistantContext) =>
            follow(what as Follow, ctx),
        }
      : {}),
  };
}
