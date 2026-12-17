/**
 * The errors the Grant Evidence operations declare. An error's code derives
 * from its name: AlwaysPrivate has the code ALWAYS_PRIVATE.
 */
import { ph } from "document-model";

export const AlwaysPrivate = ph.error("AlwaysPrivate", {
  description:
    "A CV or an employment form is always confidential and personal and keeps its kind, and a personal file is always confidential.",
});

export const NoFile = ph.error("NoFile", {
  description: "The evidence has no file yet.",
});

export const ExpiresBeforeIssue = ph.error("ExpiresBeforeIssue", {
  description: "The file would expire before the day it was issued.",
});
