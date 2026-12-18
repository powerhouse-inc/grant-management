/**
 * How a job ends: by having the applications it affected brought up to
 * date. A job may not send `requestRefresh`, which is a person's operation,
 * so it goes through the refresh port. The Refresh application job answers
 * in the same step, and has no refresh port of its own, so a refresh can't
 * start another.
 */
import {
  TYPES,
  all,
  inGrantsDrives,
  isOpen,
  type ApplicationState,
} from "./documents.js";
import type { Doc, Ports, RefreshOptions } from "./ports.js";

type RefreshPorts = Pick<Ports, "documents" | "refresh">;

export type Refreshed = { refreshed: string[]; failed: string[] };

/**
 * Refreshes every open application that the test picks, in one drive or in
 * every grants drive. One that fails doesn't stop the others.
 */
export async function refreshWhere(
  ports: RefreshPorts,
  affected: (application: Doc<ApplicationState>) => boolean,
  driveId?: string,
  options?: RefreshOptions,
): Promise<Refreshed> {
  const applications =
    driveId === undefined
      ? await inGrantsDrives(ports, TYPES.application)
      : await all(ports, TYPES.application, driveId);
  const result: Refreshed = { refreshed: [], failed: [] };
  for (const application of applications) {
    if (!isOpen(application.state) || !affected(application)) continue;
    try {
      await ports.refresh.application(application.id, options);
      result.refreshed.push(application.id);
    } catch {
      result.failed.push(application.id);
    }
  }
  return result;
}
