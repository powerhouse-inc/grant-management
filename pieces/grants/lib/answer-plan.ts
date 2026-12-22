/**
 * What each answer of an application will say, settled before any is
 * written: one message per item, the criteria and wishes of the funder it
 * serves, and what to look up for it. So answers don't repeat each other,
 * and every criterion is somebody's job (ADR 0055).
 *
 * The plan lives for one run of Draft and is never stored.
 */
import { z } from "zod";
import { quotesKeptText } from "../../../editors/grant-management/kit/sensitivity/index.js";
import { askModel, type Material, type StopReason } from "./ask-model.js";
import type {
  ApplicationState,
  CallState,
  SettingsState,
} from "./documents.js";
import type { Ports, VaultNote } from "./ports.js";
import { pickedPlans, planList, readablePlans } from "./research.js";
import { itemLine, type AskedItem, type Row } from "./rows.js";

const SEARCHES_MOST = 3;
const WISHES_MOST = 12;

/** What the funder decides by, or says it wants: a criterion, or a point of the call. */
export type Wish = {
  key: string;
  /** Null for a point, which has no id. */
  criterionId: string | null;
  name: string;
  text: string;
};

/**
 * The award criteria, or without any, what the call says it looks for.
 * Drafts serve them and the review judges by them, so both use one list.
 */
export function wishesOf(call: Pick<CallState, "criteria" | "points">): Wish[] {
  const criteria = call.criteria.filter((each) => !each.gone);
  if (criteria.length > 0) {
    return criteria.map((each, index) => ({
      key: `c${index + 1}`,
      criterionId: each.id,
      name: each.name,
      text: `[${each.number}] ${each.name}${each.maxPoints == null ? "" : ` (${each.maxPoints} points)`}`,
    }));
  }
  return (call.points ?? [])
    .filter(({ kind }) => kind === "AIM" || kind === "HOW_DECIDED")
    .slice(0, WISHES_MOST)
    .map((each, index) => ({
      key: `c${index + 1}`,
      criterionId: null,
      name: each.text,
      text: each.text,
    }));
}

const NAMED_MOST = 4;

/** What the answers must serve: what the funder decides by, and the technology it names. */
export function servedBy(call: Pick<CallState, "criteria" | "points">): Wish[] {
  const named = (call.points ?? []).filter(({ kind }) => kind === "TECHNOLOGY");
  return [
    ...wishesOf(call),
    ...named.slice(0, NAMED_MOST).map(({ text }, index) => ({
      key: `t${index + 1}`,
      criterionId: null,
      name: text,
      text,
    })),
  ];
}

export const wishLines = (wishes: Wish[]): string =>
  wishes.map((each) => `${each.key}: ${each.text}`).join("\n");

/** What the match check found, for the plan and the answers to build on. It proves nothing itself. */
export function matchBlock(
  match: ApplicationState["match"],
  settings: SettingsState,
): Material[] {
  if (match == null) return [];
  const about = {
    FIT: "Why it fits",
    FUNDER_GAIN: "What the funder gains",
    COMPANY_GAIN: "What the company gains",
  } as const;
  const text = [
    match.summary,
    ...match.reasons.flatMap((each) =>
      each.about in about && each.outcome === "MET"
        ? [`${about[each.about as keyof typeof about]}: ${each.why}`]
        : [],
    ),
    ...(match.parts ?? []).map((part) => `${part.name}: ${part.does}`),
  ].join("\n");
  return quotesKeptText(text, settings.keptFromModels)
    ? []
    : [
        {
          kind: "OURS",
          key: "match",
          label: "What our match check found",
          text,
        },
      ];
}

export type RowPlan = {
  message: string | null;
  wishes: Wish[];
  searches: string[];
};
export type AnswerPlan = {
  rows: Map<string, RowPlan>;
  /** The scopes of work the answers need. */
  plans: VaultNote[];
};

const words = z.string().trim().min(1);
const Planned = z.object({
  items: z.array(
    z
      .object({
        item: z.string(),
        message: words.nullish().catch(null),
        serves: z.array(z.string().nullable().catch(null)).catch([]),
        searches: z.array(z.string().nullable().catch(null)).catch([]),
      })
      .nullable()
      .catch(null),
  ),
  plans: z.array(z.string().nullable().catch(null)).catch([]),
});

const INSTRUCTIONS = [
  `Plan our application: decide what each line of "items" will say, before anyone writes it.`,
  `Answer {"items": [{"item", "message", "serves", "searches"}], "plans": []}, every item once, by its key.`,
  `message: one or two English sentences that answer the item for us: what we have, what we will build and why it matters to this funder. No two say the same, and none promises what the material doesn't show.`,
  `serves: the keys in "wants" this answer must satisfy. Give every key to at least one item.`,
  `searches: up to ${SEARCHES_MOST} short searches of the company's knowledge vault for proof, by the names of our products and topics.`,
  `plans: the keys of the scopes of work the answers need, at most 3.`,
].join("\n");

/** What a colleague answered on the item, so the plan builds on it. */
const toldUs = ({ question, answer }: Row, settings: SettingsState): string =>
  answer == null || quotesKeptText(answer, settings.keptFromModels)
    ? ""
    : `\nA colleague told us${question == null ? "" : `, asked "${question}"`}: ${answer}`;

const present = (value: string | null): value is string => value !== null;

/**
 * Asks for the plan. Without a usable answer every item still gets a plain
 * one: a draft is worth more than none.
 */
export async function planAnswers(
  ports: Pick<
    Ports,
    "documents" | "writer" | "pages" | "vault" | "model" | "clock" | "ids"
  >,
  applicationId: string,
  settings: SettingsState,
  items: { row: Row; asked: AskedItem }[],
  wishes: Wish[],
  shared: Material[],
): Promise<
  { ok: true; plan: AnswerPlan } | { ok: false; stopped: StopReason }
> {
  const plans = await readablePlans(ports, settings);
  const keyed = items.map((each, index) => ({ ...each, key: `i${index + 1}` }));
  const reply = await askModel(ports, {
    purpose: "DRAFT",
    about: applicationId,
    instructions: INSTRUCTIONS,
    material: [
      {
        kind: "OURS",
        key: "items",
        label: "What the funder asks for",
        text: keyed
          .map(
            ({ key, asked, row }) =>
              `${key}: ${itemLine(asked)}${toldUs(row, settings)}`,
          )
          .join("\n"),
      },
      ...(wishes.length === 0
        ? []
        : [
            {
              kind: "OURS",
              key: "wants",
              label: "What the funder looks for",
              text: wishLines(wishes),
            } as const,
          ]),
      ...shared,
      ...planList(plans),
    ],
    shape: Planned,
    // Nothing in a plan is quoted: every statement is checked when written.
    checkQuotes: (answer) => answer,
    again: true,
  });
  if (!reply.ok && reply.stopped !== "BAD_ANSWER") {
    return { ok: false, stopped: reply.stopped };
  }
  const answer = reply.ok ? reply.answer : { items: [], plans: [] };
  const rows = new Map<string, RowPlan>();
  for (const { key, row } of keyed) {
    const planned = answer.items.find((each) => each?.item === key);
    rows.set(row.id, {
      message: planned?.message ?? null,
      wishes: wishes.filter((each) => planned?.serves.includes(each.key)),
      searches: (planned?.searches ?? [])
        .filter(present)
        .slice(0, SEARCHES_MOST),
    });
  }
  // A wish no item serves goes to the answer with the most room.
  const roomiest = keyed
    .filter(({ asked }) => asked.kind === "ANSWER")
    .toSorted((a, b) => (b.asked.limit ?? 1e9) - (a.asked.limit ?? 1e9))
    .at(0);
  const room = roomiest === undefined ? undefined : rows.get(roomiest.row.id);
  room?.wishes.push(
    ...wishes.filter(
      (each) => ![...rows.values()].some((row) => row.wishes.includes(each)),
    ),
  );
  return {
    ok: true,
    plan: { rows, plans: pickedPlans(plans, answer.plans.filter(present)) },
  };
}
