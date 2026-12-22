/**
 * The errors the Grant Company operations declare. An error's code derives
 * from its name: FactNotFound has the code FACT_NOT_FOUND.
 */
import { ph } from "document-model";

export const WrongValueType = ph.error("WrongValueType", {
  description:
    "The value doesn't fit the fact's key, such as a size that isn't MICRO, SMALL, MEDIUM or LARGE.",
});

export const ConfirmedFactDiffers = ph.error("ConfirmedFactDiffers", {
  description:
    "A person confirmed another value for this fact. Remove the confirmed fact before setting a different one.",
});

export const FactNotFound = ph.error("FactNotFound", {
  description: "No fact has the given id.",
});

export const NoSigner = ph.error("NoSigner", {
  description: "The action isn't signed, so it can't record who confirmed.",
});

export const InvalidAmount = ph.error("InvalidAmount", {
  description: "The amount is negative or not a finite number.",
});

export const AwardNotFound = ph.error("AwardNotFound", {
  description: "No award has the given id.",
});

export const SignerNotFound = ph.error("SignerNotFound", {
  description: "No signer has the given id.",
});

export const ProfileLineInvalid = ph.error("ProfileLineInvalid", {
  description:
    "A profile has no lines or too many, or a line without a text, a source or its own id.",
});

export const NoProposal = ph.error("NoProposal", {
  description: "No proposed profile waits for an answer.",
});

export const EnglishWithoutBasis = ph.error("EnglishWithoutBasis", {
  description:
    "A translation came without the fingerprint of what it translates, or without a language code.",
});
