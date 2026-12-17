/**
 * When a personal file is due for deletion: twelve months after the last
 * application that used it closed, or twelve months after it was added when
 * none ever did. After a win it is kept as long as the grant contract
 * requires, and without that date it is kept and the date is asked for.
 */
import { asDay } from "./types.js";
import { addMonths } from "./zones.js";

export type FileUse = {
  applicationId: string;
  closedOn: string | null;
  funded: boolean;
  keepFilesUntil: string | null;
};

export type DeleteOn =
  | { kind: "NOT_PERSONAL" }
  | { kind: "ON"; day: string }
  | { kind: "KEEP"; applicationId: string }
  | { kind: "ASK_CONTRACT_DATE"; applicationId: string };

export function deleteOn(
  file: { personal: boolean; addedAt: string },
  uses: FileUse[],
): DeleteOn {
  if (!file.personal) return { kind: "NOT_PERSONAL" };
  const open = uses.find((use) => use.closedOn === null);
  if (open !== undefined)
    return { kind: "KEEP", applicationId: open.applicationId };
  const undated = uses.find((use) => use.funded && use.keepFilesUntil === null);
  if (undated !== undefined)
    return { kind: "ASK_CONTRACT_DATE", applicationId: undated.applicationId };
  const days = uses.flatMap((use) => [
    addMonths(use.closedOn as string, 12),
    ...(use.keepFilesUntil === null ? [] : [use.keepFilesUntil.slice(0, 10)]),
  ]);
  if (days.length === 0) days.push(addMonths(file.addedAt, 12));
  return { kind: "ON", day: asDay(days.sort().at(-1) as string) };
}
