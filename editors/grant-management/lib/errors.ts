/**
 * Plain-English messages for rejected document actions and dispatch failures.
 *
 * A reducer's refusal reaches the browser as its message text only: the
 * server keeps the error's name with the stored operation, but the GraphQL
 * `ReactorOperation` carries just `error` (the message). So the refusal is
 * recognised from the message the six models throw, then shown as the
 * sentence `strings.errors.refusals` gives for that error's name. A test
 * reads every throw in the models and checks each one is recognised, so a
 * reworded message can't slip through unnoticed. When Connect does hand over
 * the error's name or code, that wins.
 */
import { OperationRejectedError } from "@powerhousedao/reactor-browser";
import { strings } from "../ui/strings.js";
import type { UploadTrouble } from "./evidence.js";
import { plainError } from "../kit/plain-words/plain-error.js";

export type ErrorFormatContext = {
  signedIn?: boolean;
};

type ErrorWithCode = Error & {
  errorCode?: string;
  errorName?: string;
};

/** The names of every error the six models declare. */
export type RefusalName = keyof typeof strings.errors.refusals;

/** A refusal as the screen tells it apart: by its error, and for NotAllowed by who it needed. */
type Recognised = { name: RefusalName; listedOnly?: boolean };

/**
 * The models' messages, most specific first. Several errors share a name
 * across models (NotAllowed, DuplicateId, ItemNotFound, NoFile, InvalidAmount);
 * the sentence is written to fit each of them.
 */
const RECOGNISERS: readonly (readonly [Recognised, RegExp])[] = [
  [
    { name: "NotAllowed", listedOnly: true },
    /^Only a person on the people list can do this/,
  ],
  [{ name: "NotAllowed" }, /^Only a job can report a match/],
  [{ name: "NotAllowed" }, /^Only a person who may decide can do this/],
  [
    { name: "NobodyMayDecide" },
    /^At least one person (must have an address and be|on the list must be) allowed to decide/,
  ],
  [{ name: "NoSigner" }, /^Sign in to /],
  [{ name: "CallAlreadySet" }, /already belongs to a call/],
  [
    { name: "DeadlinePassed" },
    /^(A missed application reopens only with a deadline|The decision can't be due after the deadline)/,
  ],
  [
    { name: "AiNotAllowed" },
    /^(AI can be used on this application only after|AI is banned on this application|This funder bans AI)/,
  ],
  [{ name: "HeldByPerson" }, /A job can't change (that|it)\.$/],
  [{ name: "NoSource" }, /needs a source\.$/],
  [{ name: "ReasonRequired" }, /^(Give the reason for the decision|Say why )/],
  [
    { name: "ReadingNotChecked" },
    /^Before a go, a person must confirm our reading/,
  ],
  [{ name: "NoBrief" }, /^Write the brief before confirming it/],
  [{ name: "BriefNotConfirmed" }, /^A person must confirm the brief before/],
  [
    { name: "NotPartner" },
    /^Only a partner's application holds items asked by the lead/,
  ],
  [
    { name: "ItemNotFound" },
    /^No (extra item|condition, required item or criterion) has id /,
  ],
  [{ name: "RowChanged" }, /^The item changed during editing/],
  [{ name: "RowNotFound" }, /^No row has id /],
  [{ name: "NoQuestion" }, /^The row holds no question/],
  [{ name: "EmptyRow" }, /^A row needs a statement or evidence before/],
  [
    { name: "NotAskedFor" },
    /^(The role we apply in does not ask for this row|The row is marked not needed)/,
  ],
  [{ name: "RowIsMandatory" }, /^A mandatory row can't be skipped/],
  // The call's InvalidRange and the application's InvalidAmount share this text.
  [{ name: "InvalidAmount" }, /^An amount can't be negative/],
  [
    { name: "InvalidAmount" },
    /^((An award's amount|A cost|The limit) can't be negative|Give the spending month as)/,
  ],
  [{ name: "InvalidRange" }, /^The lowest amount, .+ is above the highest/],
  [{ name: "LineNotFound" }, /^No budget line has id /],
  [{ name: "DuplicateId" }, /\balready (has|logged with) id /],
  [{ name: "PackageNotFound" }, /^No package has id /],
  [
    { name: "WrongPackagePurpose" },
    /^Record (a submission|the answer) with a package that was built/,
  ],
  [
    { name: "PackageOutdated" },
    /^The application changed after this package was built/,
  ],
  [{ name: "FindingNotFound" }, /^No finding has id /],
  [{ name: "BlockerStaysOpen" }, /^A blocking finding closes only when/],
  [{ name: "NotChecked" }, /^Run the checks again before building/],
  [{ name: "BlockersOpen" }, /^A blocking finding is open/],
  [
    { name: "RowsNotConfirmed" },
    /^Every (mandatory row|row the funder's open requests name) must be confirmed/,
  ],
  [
    { name: "AlreadyAnswered" },
    /^A request from the funder is recorded, so the submission stands/,
  ],
  [{ name: "NothingAsked" }, /^Name at least one row that answers the request/],
  [
    { name: "DueBeforeReceived" },
    /^A request can't be due before it was received/,
  ],
  [{ name: "RequestNotFound" }, /^No request has id /],
  [{ name: "RequestAnswered" }, /^The request is already answered/],
  [{ name: "AlreadyRejected" }, /^A person rejected the proposed result/],
  [{ name: "NothingProposed" }, /^No result is proposed/],
  [{ name: "NotFunded" }, /^Files are kept longer only after a funded result/],
  [{ name: "LessonNotFound" }, /^No lesson has id /],
  [
    { name: "PartNotAllowed" },
    /^(A brief or decision part names no id|Only a confirmed brief goes back to the vault|Only the answer of a confirmed row goes back to the vault|Only a lesson of this application goes back to the vault|A part is included twice)/,
  ],
  [
    { name: "NothingIncluded" },
    /^Include at least one part, or don't give anything back/,
  ],
  [{ name: "NothingApproved" }, /^No write-back has been approved/],
  [{ name: "WriteBackSent" }, /^The write-back was sent to the vault/],
  [
    { name: "WriteBackChanged" },
    /^A person approved the write-back again after this send began/,
  ],
  [{ name: "DateNotFound" }, /^No date of the call has id /],
  [
    { name: "NoFile" },
    /^(Give the file's link or a copy of it|The call has no file with a link|Add a file before asking for it to be read|There is no file to record text for)/,
  ],
  [{ name: "FileNotFound" }, /^No file of the call has id /],
  [
    { name: "NoFileToRead" },
    /^Add a file of the call before asking for a reading/,
  ],
  [
    { name: "NotAsked" },
    /^This request was answered or replaced, so there is nothing to read/,
  ],
  [{ name: "ReadingTaken" }, /^Another run already reads this request/],
  [
    { name: "DuplicateNumber" },
    /( is already numbered |^Two .+ are numbered )/,
  ],
  [
    { name: "MissingWords" },
    /quotes no words of the call|^A point of the call quotes no words/,
  ],
  [
    { name: "InvalidRate" },
    /^The funding rate for \S+ companies, .+, is not between 0% and 100%/,
  ],
  [{ name: "DuplicateSize" }, /^Two funding rates are given for \S+ companies/],
  [{ name: "TooMany" }, /^A call keeps at most \S+ past awards/],
  [
    { name: "EnglishWithoutBasis" },
    /^A translation needs the fingerprint of what it translates/,
  ],
  [
    { name: "ConfirmedFactDiffers" },
    /^A person confirmed .+\. Remove that fact before/,
  ],
  [{ name: "FactNotFound" }, /^No fact has id /],
  [
    { name: "ProfileLineInvalid" },
    /^(A profile has between|A line of the profile needs|Two lines of the profile share)/,
  ],
  [{ name: "NoProposal" }, /^No profile waits for an answer/],
  [{ name: "AwardNotFound" }, /^No award has id /],
  [{ name: "SignerNotFound" }, /^No signer has id /],
  [
    { name: "AlwaysPrivate" },
    /^(A CV or an employment form (is always|keeps its kind)|A personal file is always confidential)/,
  ],
  [{ name: "ExpiresBeforeIssue" }, /^The file can't expire on /],
  [{ name: "PersonNotFound" }, /^No person has id /],
  [{ name: "NothingToKeep" }, /^Give a document or a text to keep/],
  [{ name: "KeptItemNotFound" }, /^No kept item has id /],
  // A fact's value: "A fact needs a value." or "<key> must be <form>."
  [{ name: "WrongValueType" }, /^(A fact needs a value|\S+ must be .+\.$)/],
  // Every stage rule of the application says what is allowed "only" in which stage.
  [
    { name: "WrongStage" },
    /^(Rows can change only while|While answering a request, only the rows it names|A closed application is not refreshed)/,
  ],
  [
    { name: "WrongStage" },
    /\bonly\b.*\b(considered|prepared|submitted|submission|missed|decided|no-go|request is open)\b/i,
  ],
];

const NAMES = new Set<string>(Object.keys(strings.errors.refusals));

const isRefusalName = (value: unknown): value is RefusalName =>
  typeof value === "string" && NAMES.has(value);

/** Which model error a reducer's message is, or undefined when it is none of them. */
export function recogniseRefusal(message: string): Recognised | undefined {
  const text = message.trim();
  for (const [recognised, pattern] of RECOGNISERS) {
    if (pattern.test(text)) return recognised;
  }
  return undefined;
}

/** The name a refused error carries itself, when Connect hands it over. */
function namedRefusal(error: Error): Recognised | undefined {
  const { errorName, errorCode } = error as ErrorWithCode;
  if (isRefusalName(errorName)) return { name: errorName };
  if (typeof errorCode !== "string") return undefined;
  const fromCode = [...NAMES].find(
    (name) => name.replace(/(?!^)[A-Z]/g, "_$&").toUpperCase() === errorCode,
  );
  return fromCode === undefined ? undefined : { name: fromCode as RefusalName };
}

/** The sentence for one recognised refusal; a refusal of a stranger asks them to sign in. */
function sentenceOf(
  recognised: Recognised,
  message: string,
  context: ErrorFormatContext,
): string {
  const { name } = recognised;
  if (name === "NoSigner") return strings.errors.signInRequired;
  if (name === "NotAllowed") {
    if (context.signedIn === false) return strings.errors.signInRequired;
    if (message.startsWith("Only a job can report a match"))
      return strings.errors.matchJobOnly;
    const listedOnly = recognised.listedOnly ?? /people list/i.test(message);
    return listedOnly
      ? strings.errors.listedPersonOnly
      : strings.errors.deciderOnly;
  }
  return strings.errors.refusals[name];
}

/**
 * The screen's sentence for a reducer's refusal message, or undefined when
 * the message is not one the models throw.
 */
export function refusalSentence(
  message: string,
  context: ErrorFormatContext = {},
): string | undefined {
  const recognised = recogniseRefusal(message);
  return recognised && sentenceOf(recognised, message, context);
}

/** Turns one rejected action or write failure into plain English for the screen. */
export function formatDispatchError(
  error: Error | undefined,
  context: ErrorFormatContext = {},
): string {
  if (!error) return strings.errors.notSaved;
  const message = error.message;

  const recognised = namedRefusal(error) ?? recogniseRefusal(message);
  if (recognised) return sentenceOf(recognised, message, context);

  // A refusal the models don't throw may name ids; it is never shown as is.
  if (OperationRejectedError.isError(error)) {
    return strings.errors.rejectedFallback;
  }

  return message
    ? plainError(error, "save this change")
    : strings.errors.notSaved;
}

/** Formats a list of dispatch errors into one readable message. */
export function formatDispatchErrors(
  errors: readonly Error[],
  context: ErrorFormatContext = {},
): string {
  if (errors.length === 0) return strings.errors.notSaved;
  const unique = Array.from(
    new Set(errors.map((err) => formatDispatchError(err, context))),
  );
  return unique.join(" ");
}

/** Formats reducers' refusal messages, as a server write returns them, into one sentence each. */
export function formatRefusals(
  messages: readonly string[],
  context: ErrorFormatContext = {},
): string {
  if (messages.length === 0) return strings.errors.rejectedFallback;
  const unique = Array.from(
    new Set(
      messages.map(
        (message) =>
          refusalSentence(message, context) ?? strings.errors.rejectedFallback,
      ),
    ),
  );
  return unique.join(" ");
}

/** Says in plain words why a file was not uploaded. */
export function formatUploadTrouble(trouble: UploadTrouble): string {
  switch (trouble.kind) {
    case "CONFLICT":
      return strings.errors.uploadConflict;
    case "TOO_LARGE":
      return strings.errors.uploadTooLarge;
    case "CHANGED_ON_THE_WAY":
      return strings.errors.uploadChanged;
    case "CANCELLED":
      return strings.errors.uploadCancelled;
    case "OTHER":
      return trouble.message
        ? plainError(new Error(trouble.message), "upload this file")
        : strings.errors.notSaved;
    default:
      // Bytes the server already holds are no trouble at all.
      return "";
  }
}
