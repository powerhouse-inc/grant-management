import { useCallback, useState } from "react";
import { usePHToast } from "@powerhousedao/reactor-browser";
import { formatDispatchErrors } from "../../lib/errors.js";
import { strings } from "../../ui/strings.js";
import { useDriveWrite } from "../data/driveData.js";
import type { Run, RunResult } from "./context.js";

/**
 * The one way this screen changes the application. Every rejection comes
 * back in plain words, as a toast and as the answer, so the part of the
 * screen that asked can show it beside the control. Nothing is ever taken
 * back: this app has no undo.
 */
export function useRun(
  documentId: string,
  signedIn: boolean,
): { run: Run; busy: boolean } {
  const toast = usePHToast();
  const write = useDriveWrite();
  const [pending, setPending] = useState(0);

  const run = useCallback<Run>(
    async (actions) => {
      setPending((count) => count + 1);
      let result: RunResult = { ok: true, message: null };
      try {
        await write.dispatchTo(
          actions,
          documentId,
          (errors) => {
            result = {
              ok: false,
              message: formatDispatchErrors(errors, { signedIn }),
            };
          },
          (_document, { rejected }) => {
            if (rejected.length > 0 && result.ok) {
              result = {
                ok: false,
                message: formatDispatchErrors(rejected, { signedIn }),
              };
            }
          },
        );
      } catch (error) {
        result = {
          ok: false,
          message: formatDispatchErrors(
            [error instanceof Error ? error : new Error(String(error))],
            { signedIn },
          ),
        };
      } finally {
        setPending((count) => count - 1);
      }
      if (result.ok) toast?.(strings.application.saved, { type: "success" });
      else
        toast?.(result.message ?? strings.errors.notSaved, { type: "error" });
      return result;
    },
    [documentId, signedIn, toast, write],
  );

  return { run, busy: pending > 0 };
}
