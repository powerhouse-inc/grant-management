/**
 * The errors the Grant Settings operations declare. An error's code derives
 * from its name: NotAllowed has the code NOT_ALLOWED.
 */
import { ph } from "document-model";

export const NotAllowed = ph.error("NotAllowed", {
  description:
    "The action's signer is not on the people list, or may not decide and the operation needs a decider.",
});

export const NobodyMayDecide = ph.error("NobodyMayDecide", {
  description:
    "The change would leave no person who may decide and has an address.",
});

export const PersonNotFound = ph.error("PersonNotFound", {
  description: "No person has the given id.",
});

export const NothingToKeep = ph.error("NothingToKeep", {
  description: "Neither a document nor a text was given to keep from models.",
});

export const KeptItemNotFound = ph.error("KeptItemNotFound", {
  description: "No kept item has the given id.",
});

export const InvalidAmount = ph.error("InvalidAmount", {
  description: "The amount is negative or not a finite number.",
});
