/**
 * What the last reading of a call didn't read: the files that didn't fit in
 * the parts one reading asks, or whose part gave no answer (ADR 0029, ADR
 * 0030). Each comes once with its name, so the Call screen can say which
 * files a person should read by hand, and who already did.
 */
import { strings } from "../../ui/strings.js";
import { fill } from "./text.js";
import type { CallState } from "./types.js";

const text = strings.call;

export type LeftOutLine = {
  fileId: string;
  name: string;
  /** How many of its first pages were read. 0 when none were. */
  pagesRead: number;
  /** Who said they read the file themselves, and when. Null while nobody has. */
  readBy: { by: string; at: string } | null;
};

/** The files the last reading left out, in part or whole, that the call still has. */
export function leftOutFiles(call: CallState): LeftOutLine[] {
  return (call.leftOut ?? []).flatMap(({ fileId, pagesRead }) => {
    const file = call.files.find((each) => each.id === fileId);
    if (file === undefined) return [];
    const mark = (call.filesReadByHand ?? []).find(
      (each) => each.fileId === fileId,
    );
    return [
      {
        fileId,
        name: file.name,
        pagesRead,
        readBy: mark === undefined ? null : { by: mark.by, at: mark.at },
      },
    ];
  });
}

/** The left-out files nobody has read by hand yet. Empty once a person read them all. */
export function unreadLeftOut(call: CallState): LeftOutLine[] {
  return leftOutFiles(call).filter((line) => line.readBy === null);
}

/**
 * What the screen says of one left-out file: how much the AI read of it,
 * or who checked it by hand and when.
 * @param nameOf a person's name from the address that signed
 * @param dayOf a day as the screen writes it
 */
export function leftOutStatus(
  line: LeftOutLine,
  nameOf: (address: string) => string,
  dayOf: (at: string) => string,
): string {
  if (line.readBy !== null) {
    return fill(text.leftOutChecked, {
      by: nameOf(line.readBy.by),
      day: dayOf(line.readBy.at),
    });
  }
  if (line.pagesRead === 0) return text.leftOutNone;
  return line.pagesRead === 1
    ? text.leftOutPartOne
    : fill(text.leftOutPart, { pages: line.pagesRead });
}

/** The note beside Confirm reading while some left-out files are unchecked. Null when none are. */
export function unreadConfirmNote(count: number): string | null {
  if (count === 0) return null;
  return count === 1
    ? text.confirmUnreadOne
    : fill(text.confirmUnreadMany, { count });
}
