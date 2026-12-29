/**
 * Asks the `grants` subgraph again as soon as a document behind its answer has
 * changed. The open drive's live copy hears of every change at once, whoever
 * made it, so a screen needn't wait for its clock.
 */
import { useEffect, useMemo } from "react";

/** A job writes many changes in a row: they are asked for together. */
export const GATHER_MS = 500;

export function reloadOnChange(reload: () => void) {
  let last: number | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    /** `revision`: how far the document has come, undefined until it is held. */
    see(revision: number | undefined) {
      if (revision === undefined || revision === last) return;
      // The first one held is what the screen asked for as it opened.
      const first = last === undefined;
      last = revision;
      if (first) return;
      timer ??= setTimeout(() => {
        timer = undefined;
        reload();
      }, GATHER_MS);
    },
    stop() {
      clearTimeout(timer);
      timer = undefined;
    },
  };
}

export function useReloadOnChange(
  revision: number | undefined,
  reload: () => void,
): void {
  const changes = useMemo(() => reloadOnChange(reload), [reload]);
  useEffect(() => changes.see(revision), [changes, revision]);
  useEffect(() => changes.stop, [changes]);
}
