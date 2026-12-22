/**
 * The version `syncCall` is told an item last changed in. An application
 * that was matched to a call without items, such as a page whose rules were
 * added later, has nothing to compare with. Its first items are new to it,
 * so none may carry a "changed" mark.
 */
export function changedSince(
  application: {
    callVersion: number;
    rows: readonly unknown[];
    judgements?: readonly unknown[] | null;
  },
  changedIn: number,
): number {
  const nothingHeld =
    application.rows.length === 0 && !application.judgements?.length;
  return nothingHeld ? Math.min(changedIn, application.callVersion) : changedIn;
}
