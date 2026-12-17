/**
 * Items the call no longer has. A later reading drops them, or a person
 * marks them so. They leave the checks and the counts, but stay listed on
 * the Call screen, so a wrong drop can be seen and taken back with
 * `correctItem`.
 */
import type { GrantCall } from "document-models/grant-call";
import type {
  CallState,
  Condition,
  Criterion,
  ItemKind,
  Requirement,
} from "./types.js";

type CallActions = (typeof GrantCall)["actions"];
type ItemCorrection = Parameters<CallActions["correctItem"]>[0];

export type GoneItem = {
  id: string;
  kind: ItemKind;
  number: string;
  /** The wording of a condition or a required item, or the name of a criterion. */
  text: string;
  /** The call version that dropped it. */
  changedIn: number;
};

/** The items of one kind the call still has, and those it no longer has. */
export function splitByGone<Item extends { gone: boolean }>(
  items: readonly Item[],
): { current: Item[]; gone: Item[] } {
  return {
    current: items.filter((item) => !item.gone),
    gone: items.filter((item) => item.gone),
  };
}

const goneOf = (
  kind: ItemKind,
  items: readonly (Condition | Requirement | Criterion)[],
): GoneItem[] =>
  items
    .filter((item) => item.gone)
    .map((item) => ({
      id: item.id,
      kind,
      number: item.number,
      text: "name" in item ? item.name : item.text,
      changedIn: item.changedIn,
    }));

/** Every item the call no longer has, conditions first, in the call's order. */
export function goneItems(
  call: Pick<CallState, "conditions" | "requirements" | "criteria">,
): GoneItem[] {
  return [
    ...goneOf("CONDITION", call.conditions),
    ...goneOf("REQUIREMENT", call.requirements),
    ...goneOf("CRITERION", call.criteria),
  ];
}

/** The correction that puts an item back in the call. */
export function restoreItem(id: string): ItemCorrection {
  return { id, gone: false };
}

/** True when a correction takes an item out of the call, which asks for a confirmation first. */
export function marksGone(
  held: { gone: boolean },
  correction: { gone?: boolean | null } | null,
): boolean {
  return correction?.gone === true && !held.gone;
}
