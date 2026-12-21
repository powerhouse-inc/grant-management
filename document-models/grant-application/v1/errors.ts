/**
 * The errors the Grant Application operations declare. An error's code derives
 * from its name: NotAllowed has the code NOT_ALLOWED.
 */
import { ph } from "document-model";

export const NotAllowed = ph.error("NotAllowed", {
  description:
    "The action's signer is not on the application's people list, or may not decide and the operation needs a decider.",
});

export const CallAlreadySet = ph.error("CallAlreadySet", {
  description: "The application already belongs to a call.",
});

export const NobodyMayDecide = ph.error("NobodyMayDecide", {
  description: "The people list would hold no person who may decide.",
});

export const WrongStage = ph.error("WrongStage", {
  description:
    "The application's stage does not allow this, or the row can't change in this stage.",
});

export const DeadlinePassed = ph.error("DeadlinePassed", {
  description:
    "The decision would be due after the deadline, or a missed application was given no deadline later than the one it missed.",
});

export const AiNotAllowed = ph.error("AiNotAllowed", {
  description:
    "The application's AI rule is not ALLOWED or DISCLOSE, so nothing a model wrote is accepted and nothing is asked of one.",
});

export const HeldByPerson = ph.error("HeldByPerson", {
  description:
    "A job tried to change a confirmed row, a row with a statement a person wrote or edited, or a person's judgement.",
});

export const NoSource = ph.error("NoSource", {
  description:
    "A model's statement, or a judgement of met or not met, has no source.",
});

export const ReasonRequired = ph.error("ReasonRequired", {
  description: "A reason is needed and none was given.",
});

export const ReadingNotChecked = ph.error("ReadingNotChecked", {
  description:
    "Nobody has checked our reading of the call's current version, which a go needs.",
});

export const NoBrief = ph.error("NoBrief", {
  description: "The application has no brief to confirm.",
});

export const BriefNotConfirmed = ph.error("BriefNotConfirmed", {
  description: "A person must confirm the brief before anything is drafted.",
});

export const NotPartner = ph.error("NotPartner", {
  description: "Only a partner's application holds items asked by the lead.",
});

export const ItemNotFound = ph.error("ItemNotFound", {
  description: "No extra item has the given id.",
});

export const RowChanged = ph.error("RowChanged", {
  description: "The row changed during editing.",
});
export const RowNotFound = ph.error("RowNotFound", {
  description: "No row has the given id.",
});

export const NoQuestion = ph.error("NoQuestion", {
  description: "The row holds no question to answer.",
});

export const EmptyRow = ph.error("EmptyRow", {
  description:
    "The row has no statement and no evidence, so it can't be confirmed.",
});

export const NotAskedFor = ph.error("NotAskedFor", {
  description:
    "The row is not needed. Reopen it first, which works only when the role we apply in asks for it.",
});

export const RowIsMandatory = ph.error("RowIsMandatory", {
  description: "A mandatory row can't be skipped.",
});

export const InvalidAmount = ph.error("InvalidAmount", {
  description: "The amount is negative.",
});

export const LineNotFound = ph.error("LineNotFound", {
  description: "No budget line has the given id.",
});

export const DuplicateId = ph.error("DuplicateId", {
  description: "The id is already used in the list it would be added to.",
});

export const PackageNotFound = ph.error("PackageNotFound", {
  description: "No package has the given id.",
});

export const WrongPackagePurpose = ph.error("WrongPackagePurpose", {
  description:
    "The package was built for another purpose. A submission needs a package built to submit, and an answered request one built to answer the funder.",
});

export const PackageOutdated = ph.error("PackageOutdated", {
  description: "The package was built before the application last changed.",
});

export const FindingNotFound = ph.error("FindingNotFound", {
  description: "No finding has the given id.",
});

export const BlockerStaysOpen = ph.error("BlockerStaysOpen", {
  description:
    "A blocking finding can't be closed by hand. Only a new run of the checks closes it.",
});

export const NotChecked = ph.error("NotChecked", {
  description:
    "The coded checks have not run since a row or the budget last changed.",
});

export const BlockersOpen = ph.error("BlockersOpen", {
  description: "A blocking finding is open.",
});

export const RowsNotConfirmed = ph.error("RowsNotConfirmed", {
  description:
    "A row the package needs is not confirmed: a mandatory row, or a row of an open request.",
});

export const AlreadyAnswered = ph.error("AlreadyAnswered", {
  description:
    "A request from the funder is recorded, so the funder has the submission and it can't be undone.",
});

export const NothingAsked = ph.error("NothingAsked", {
  description: "A request must name at least one row.",
});

export const DueBeforeReceived = ph.error("DueBeforeReceived", {
  description: "The request is due before it was received.",
});

export const RequestNotFound = ph.error("RequestNotFound", {
  description: "No request has the given id.",
});

export const RequestAnswered = ph.error("RequestAnswered", {
  description:
    "The request is already answered, so it can't be corrected or removed.",
});

export const AlreadyRejected = ph.error("AlreadyRejected", {
  description: "A person rejected the proposed result.",
});

export const NothingProposed = ph.error("NothingProposed", {
  description: "No result is proposed.",
});

export const NotFunded = ph.error("NotFunded", {
  description: "Files are kept longer only after a funded result.",
});

export const LessonNotFound = ph.error("LessonNotFound", {
  description: "No lesson has the given id.",
});

export const NothingIncluded = ph.error("NothingIncluded", {
  description: "A write-back must include at least one part.",
});

export const PartNotAllowed = ph.error("PartNotAllowed", {
  description:
    "A part of the write-back names something that can't go back to the vault: a brief or a row that isn't confirmed, a lesson that isn't there, or the same part twice.",
});

export const NothingApproved = ph.error("NothingApproved", {
  description: "No write-back has been approved.",
});

export const WriteBackSent = ph.error("WriteBackSent", {
  description: "The write-back was sent to the vault, so it can't change.",
});

export const WriteBackChanged = ph.error("WriteBackChanged", {
  description:
    "A person approved the write-back again after this send began, so the send doesn't record the newer one.",
});
