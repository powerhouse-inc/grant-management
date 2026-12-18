/**
 * What changed in a call, in plain words. Two ways to find out:
 *
 * - `whatChanged` compares two copies of the call, the one a person was
 *   looking at and the one the server holds now. It names every difference.
 * - `changedSince` has only the newer copy and the version a person
 *   checked. An item remembers the version that last changed it, so it can
 *   say which items are new or changed, but not what they said before.
 *
 * A call's version goes up only for its dates, its AI rule and its numbered
 * items, so those are all that is compared.
 */
import { inZone } from "../../kit/rules/zones.js";
import { strings } from "../../ui/strings.js";
import { aiRules } from "../../ui/vocabulary.js";
import { formatDay } from "../dates.js";
import { deadlineInfo, sharedDeadlineTime } from "../calls/deadline-info.js";
import { fill } from "./text.js";
import type {
  CallDate,
  CallState,
  Condition,
  Criterion,
  ItemKind,
  Requirement,
} from "./types.js";

export type Change = {
  /** Unique in a list, and the same from one comparison to the next. */
  key: string;
  about: "AI_RULE" | "DATE" | ItemKind | "RECORDED";
  what: "ADDED" | "CHANGED" | "GONE";
  /** One plain sentence. */
  text: string;
  /** What it said before and says now, when both copies were at hand. */
  before: string | null;
  after: string | null;
};

type Compared = Pick<
  CallState,
  "aiRule" | "dates" | "conditions" | "requirements" | "criteria"
>;

/** Whether two plain values hold the same data. Null and a missing value are the same. */
function sameValue(a: unknown, b: unknown): boolean {
  if (a == null || b == null) return a == null && b == null;
  if (typeof a !== "object" || typeof b !== "object") return a === b;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].every((key) =>
    sameValue(Reflect.get(a, key), Reflect.get(b, key)),
  );
}

const text = strings.call;

const ITEM_NAMES: Record<ItemKind, string> = {
  CONDITION: text.itemCondition,
  REQUIREMENT: text.itemRequirement,
  CRITERION: text.itemCriterion,
};

const DATE_NAMES: Record<CallDate["kind"], string> = {
  OPENS: text.dateOpens,
  CUT_OFF: text.dateCutOff,
  RESULT: text.dateResult,
};

/** The parts of an item, in the words a person would use for them. */
const FIELD_NAMES: Record<string, string> = {
  number: text.changedNumber,
  text: text.changedWording,
  name: text.changedWording,
  source: text.changedQuote,
  appliesTo: text.changedAppliesTo,
  test: text.changedTest,
  checkedBy: text.changedCheckedBy,
  group: text.changedGroup,
  kind: text.changedKind,
  mandatory: text.changedMandatory,
  formFileId: text.changedForm,
  limit: text.changedLimit,
  limitUnit: text.changedLimit,
  copies: text.changedCopies,
  maxAgeDays: text.changedMaxAge,
  formats: text.changedFormats,
  maxPoints: text.changedPoints,
  threshold: text.changedThreshold,
};

/** Fields that say how an item was handled, not what it asks. */
const MARKS = ["id", "corrected", "gone", "changedIn"];

/** A date as a person reads it, in the funder's time zone. */
/**
 * A date of the call as the funder gives it and as it falls where the viewer
 * is. The same time in the same zone is said once (FR-9).
 */
export function dateWhen(
  date: Pick<CallDate, "at" | "timeKnown" | "timeZone">,
  now: string,
  ourZone?: string,
): string {
  const info = deadlineInfo(date, { now, ourZone });
  if (info === null) return dateLabel(date);
  if (info.kind === "dated") {
    return (
      sharedDeadlineTime(info) ??
      fill(text.dateWhenTimed, {
        funder: info.funderTime ?? "",
        ours: info.ourTime ?? "",
      })
    );
  }
  return fill(text.dateWhenDayOnly, {
    day: info.dateOnly ?? "",
    zone: info.funderZone ?? "",
    noTime: strings.common.timeNotGiven,
  });
}

export function dateLabel(
  date: Pick<CallDate, "at" | "timeKnown" | "timeZone">,
): string {
  if (!date.timeKnown) {
    return fill(text.dateLabelNoTime, {
      day: formatDay(date.at),
      noTime: strings.common.timeNotGiven,
    });
  }
  const shown = inZone(date.at, date.timeZone);
  return fill(text.dateLabelWithTime, {
    day: formatDay(shown.day),
    time: shown.time,
    zone: date.timeZone,
  });
}

function ruleName(call: Pick<CallState, "aiRule">): string {
  return aiRules[call.aiRule?.rule ?? "NOT_STATED"][0];
}

function datesChanged(before: CallDate[], after: CallDate[]): Change[] {
  const changes: Change[] = [];
  const held = new Map(before.map((date) => [date.id, date]));
  for (const date of after) {
    const was = held.get(date.id);
    const name = DATE_NAMES[date.kind];
    const label = dateLabel(date);
    const wasThere = was !== undefined && !was.gone;
    if (!wasThere && !date.gone) {
      changes.push({
        key: `date:${date.id}`,
        about: "DATE",
        what: "ADDED",
        text: fill(text.changeDateAdded, { name, when: label }),
        before: null,
        after: label,
      });
    } else if (wasThere && date.gone) {
      changes.push({
        key: `date:${date.id}`,
        about: "DATE",
        what: "GONE",
        text: fill(text.changeDateGone, { name, when: dateLabel(was) }),
        before: dateLabel(was),
        after: null,
      });
    } else if (
      wasThere &&
      (was.at !== date.at ||
        was.timeKnown !== date.timeKnown ||
        was.timeZone !== date.timeZone ||
        was.kind !== date.kind)
    ) {
      changes.push({
        key: `date:${date.id}`,
        about: "DATE",
        what: "CHANGED",
        text: fill(text.changeDateMoved, {
          name,
          before: dateLabel(was),
          after: label,
        }),
        before: dateLabel(was),
        after: label,
      });
    }
  }
  return changes;
}

type Item = Condition | Requirement | Criterion;

const wording = (item: Item) => ("name" in item ? item.name : item.text);

function changedFields(was: Item, now: Item): string[] {
  const keys = new Set([...Object.keys(was), ...Object.keys(now)]);
  const names = new Set<string>();
  for (const key of keys) {
    if (MARKS.includes(key)) continue;
    if (sameValue(Reflect.get(was, key), Reflect.get(now, key))) continue;
    names.add(FIELD_NAMES[key] ?? key);
  }
  return [...names];
}

function itemsChanged(
  about: ItemKind,
  before: readonly Item[],
  after: readonly Item[],
): Change[] {
  const changes: Change[] = [];
  const held = new Map(before.map((item) => [item.id, item]));
  const name = ITEM_NAMES[about];
  for (const item of after) {
    const was = held.get(item.id);
    const wasThere = was !== undefined && !was.gone;
    const values = { name, number: item.number, text: wording(item) };
    const key = `item:${item.id}`;
    if (!wasThere && !item.gone) {
      changes.push({
        key,
        about,
        what: "ADDED",
        text: fill(text.changeItemAdded, values),
        before: null,
        after: wording(item),
      });
    } else if (wasThere && item.gone) {
      changes.push({
        key,
        about,
        what: "GONE",
        text: fill(text.changeItemGone, values),
        before: wording(was),
        after: null,
      });
    } else if (wasThere) {
      const fields = changedFields(was, item);
      if (fields.length === 0) continue;
      changes.push({
        key,
        about,
        what: "CHANGED",
        text: fill(text.changeItemChanged, {
          ...values,
          fields: fields.join(", "),
        }),
        before: wording(was),
        after: wording(item),
      });
    }
  }
  return changes;
}

/** Every difference between two copies of a call that raises its version. */
export function whatChanged(before: Compared, after: Compared): Change[] {
  const changes: Change[] = [];
  if (!sameValue(before.aiRule, after.aiRule)) {
    const was = ruleName(before);
    const now = ruleName(after);
    changes.push({
      key: "ai-rule",
      about: "AI_RULE",
      what: "CHANGED",
      text:
        was === now
          ? text.changeAiRuleQuote
          : fill(text.changeAiRule, { before: was, after: now }),
      before: was,
      after: now,
    });
  }
  changes.push(...datesChanged(before.dates, after.dates));
  changes.push(
    ...itemsChanged("CONDITION", before.conditions, after.conditions),
    ...itemsChanged("REQUIREMENT", before.requirements, after.requirements),
    ...itemsChanged("CRITERION", before.criteria, after.criteria),
  );
  return changes;
}

/**
 * The items a version later than `sinceVersion` changed. With one copy of
 * the call there is no telling a new item from a changed one.
 */
export function changedSince(
  call: Pick<CallState, "conditions" | "requirements" | "criteria">,
  sinceVersion: number,
): Change[] {
  const lists: [ItemKind, readonly Item[]][] = [
    ["CONDITION", call.conditions],
    ["REQUIREMENT", call.requirements],
    ["CRITERION", call.criteria],
  ];
  const changes: Change[] = [];
  for (const [about, items] of lists) {
    for (const item of items) {
      if (item.changedIn <= sinceVersion) continue;
      const values = {
        name: ITEM_NAMES[about],
        number: item.number,
        text: wording(item),
      };
      changes.push({
        key: `item:${item.id}`,
        about,
        what: item.gone ? "GONE" : "CHANGED",
        text: fill(
          item.gone ? text.changeItemGone : text.changeItemNewOrChanged,
          values,
        ),
        before: null,
        after: item.gone ? null : wording(item),
      });
    }
  }
  return changes;
}

/** What the jobs wrote into the call's history after a moment, the newest last. */
export function recordedSince(
  call: Pick<CallState, "changes">,
  sinceAt: string | null | undefined,
): Change[] {
  const since = sinceAt ? Date.parse(sinceAt) : Number.NEGATIVE_INFINITY;
  return call.changes
    .filter((change) => Date.parse(change.at) > since)
    .toSorted((a, b) => a.at.localeCompare(b.at))
    .map((change) => ({
      key: `recorded:${change.id}`,
      about: "RECORDED" as const,
      what: "CHANGED" as const,
      text: change.what,
      before: change.before ?? null,
      after: change.after ?? null,
    }));
}

/**
 * Everything the call's history holds, the newest first, each sentence
 * with the day it happened. Kept apart from the check, so a person can
 * always see what the jobs changed in the call.
 */
export function callHistory(call: Pick<CallState, "changes">): Change[] {
  return call.changes
    .toSorted((a, b) => b.at.localeCompare(a.at))
    .map((change) => ({
      key: `history:${change.id}`,
      about: "RECORDED" as const,
      what: "CHANGED" as const,
      text: fill(text.changeOnDay, {
        day: formatDay(change.at),
        what: change.what,
      }),
      before: change.before ?? null,
      after: change.after ?? null,
    }));
}

export type ChangesSinceCheck = {
  /** What differs in the dates, the AI rule and the numbered items. */
  found: Change[];
  /** What the call's own history says happened since the check. */
  recorded: Change[];
};

/**
 * What changed in a call since a person checked our reading of it. With
 * the copy the person saw, every difference is named. Without it, the
 * items say which of them a later version touched.
 */
export function changesSinceCheck(input: {
  /** The call as the person saw it, when the screen still holds that copy. */
  shown: (Compared & Pick<CallState, "version">) | null | undefined;
  /** The call as the server holds it now. */
  fresh: CallState;
  checked: { callVersion: number; at: string };
}): ChangesSinceCheck {
  const { shown, fresh, checked } = input;
  const sawCheckedVersion =
    shown != null && shown.version === checked.callVersion;
  return {
    found: sawCheckedVersion
      ? whatChanged(shown, fresh)
      : changedSince(fresh, checked.callVersion),
    recorded: recordedSince(fresh, checked.at),
  };
}
