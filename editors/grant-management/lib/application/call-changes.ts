/**
 * Which items a change of the call touched, so the screens mark a row or a
 * condition until a person deals with it (FR-8).
 *
 * An item remembers the call version that last changed it (`changedIn`),
 * and the application the version it last matched (`callVersion`). That
 * alone works only until the refresh: `syncCall` then moves `callVersion`
 * up to the call's, and nothing is newer any more. So a mark comes from one
 * of two places:
 *
 * - Before the refresh: the item changed in a version later than the one
 *   the application follows. The mark says the application hasn't taken
 *   the change in yet.
 * - After it: `syncCall` stored the item in `changedByCall`, with the
 *   version that changed it. The reducers take it out when a person writes,
 *   confirms or skips the row, or judges the condition.
 */
import type { ApplicationState } from "./types.js";

export type ChangeMark = {
  /** The call version that changed the item. */
  version: number;
  /** True once the application was matched to that version. */
  matched: boolean;
};

/** An item of the call, in the fields a mark needs. */
export type MarkedItem = { id: string; changedIn: number; gone: boolean };

type MarkState = Pick<
  ApplicationState,
  "stage" | "callVersion" | "changedByCall"
>;

/** The stages in which the application is matched to its call again. */
const FOLLOWS: readonly ApplicationState["stage"][] = [
  "CONSIDERING",
  "PREPARING",
];

/**
 * The marks of the items, by item id. A gone item gets none: the screens
 * say it is gone. Neither does an item before the application's first
 * match, when every item is new to it.
 */
export function changeMarks(
  application: MarkState,
  items: readonly MarkedItem[],
): Map<string, ChangeMark> {
  const stored = new Map(
    (application.changedByCall ?? []).map((each) => [
      each.itemId,
      each.changedIn,
    ]),
  );
  const follows =
    FOLLOWS.includes(application.stage) && application.callVersion > 0;
  const marks = new Map<string, ChangeMark>();
  for (const item of items) {
    if (item.gone) continue;
    if (follows && item.changedIn > application.callVersion) {
      marks.set(item.id, { version: item.changedIn, matched: false });
      continue;
    }
    const version = stored.get(item.id);
    if (version !== undefined) marks.set(item.id, { version, matched: true });
  }
  return marks;
}

/**
 * The marks of the conditions. One that isn't for the role we apply in
 * gets none, because nobody judges it. Once matched, a person who confirmed
 * our reading of the version that changed it, or of a later one, has dealt
 * with it as well: the reading step showed them what changed.
 */
export function conditionMarks(
  application: MarkState & Pick<ApplicationState, "readingCheck">,
  conditions: readonly (MarkedItem & { applies: boolean })[],
): Map<string, ChangeMark> {
  const checked = application.readingCheck?.callVersion ?? 0;
  const marks = changeMarks(
    application,
    conditions.filter((each) => each.applies),
  );
  for (const [id, mark] of marks) {
    if (mark.matched && checked >= mark.version) marks.delete(id);
  }
  return marks;
}
