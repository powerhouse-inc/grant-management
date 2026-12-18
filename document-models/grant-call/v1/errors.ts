/**
 * The errors the Grant Call operations declare. An error's code derives
 * from its name: InvalidRange has the code INVALID_RANGE.
 */
import { ph } from "document-model";

export const InvalidRange = ph.error("InvalidRange", {
  description:
    "The lowest amount is above the highest, or an amount is negative.",
});

export const InvalidRate = ph.error("InvalidRate", {
  description: "A funding rate is below 0% or above 100%.",
});

export const DuplicateSize = ph.error("DuplicateSize", {
  description: "Two funding rates are given for one company size.",
});

export const DuplicateId = ph.error("DuplicateId", {
  description: "The id is already used in the call.",
});

export const DateNotFound = ph.error("DateNotFound", {
  description: "No date of the call has the given id.",
});

export const NoFile = ph.error("NoFile", {
  description: "No file was given, or the call has no file to work on.",
});

export const FileNotFound = ph.error("FileNotFound", {
  description: "No file of the call has the given id.",
});

export const NoFileToRead = ph.error("NoFileToRead", {
  description: "The call has no file, so there is nothing to read.",
});

export const DuplicateNumber = ph.error("DuplicateNumber", {
  description:
    "Two conditions, two required items or two criteria would carry the same number.",
});

export const MissingWords = ph.error("MissingWords", {
  description: "An item's source quotes no words of the call.",
});

export const ItemNotFound = ph.error("ItemNotFound", {
  description: "No condition, required item or criterion has the given id.",
});

export const TooMany = ph.error("TooMany", {
  description: "More than 50 past awards were given.",
});

export const NotAsked = ph.error("NotAsked", {
  description:
    "No reading is asked for, or the request was answered or replaced since.",
});

export const ReadingTaken = ph.error("ReadingTaken", {
  description: "Another run already reads this request.",
});

export const NoSigner = ph.error("NoSigner", {
  description:
    "The action isn't signed by a person, so nobody can be named as having done it.",
});

export const EnglishWithoutBasis = ph.error("EnglishWithoutBasis", {
  description:
    "A translation came without the fingerprint of what it translates, or without a language code.",
});
