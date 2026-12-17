/**
 * The server orders the actions of one write by their time and then by their
 * id, not by their place in the list, and actions built in the same
 * millisecond share a time. So a write whose actions depend on each other
 * (checks before the package, remove before set, the file before its reading)
 * could be applied in a random order. Giving each action a strictly later time
 * than the one before keeps the order the caller wrote.
 */

/** The part of an action this module reads and sets. */
interface Timed {
  timestampUtcMs: string;
}

/**
 * The actions with times one millisecond apart, in the given order. The first
 * keeps the latest of `now` and the times already on the actions, so no action
 * moves earlier than it was built. A single action is returned as it is.
 */
export function inOrder<A extends Timed>(
  actions: readonly A[],
  now: number = Date.now(),
): A[] {
  if (actions.length < 2) return [...actions];
  const first = Math.max(
    now,
    ...actions.map((action) => {
      const at = Date.parse(action.timestampUtcMs);
      return Number.isNaN(at) ? 0 : at;
    }),
  );
  return actions.map((action, index) => ({
    ...action,
    timestampUtcMs: new Date(first + index).toISOString(),
  }));
}
