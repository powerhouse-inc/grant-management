/**
 * The shapes the Call screen reads: a call as the `grants` subgraph sends
 * it, and the application that considers it. Both come from the document
 * models, so a renamed field breaks the build here and not on the screen.
 */
import type { ActionOf, DocumentOf, GlobalStateOf } from "document-model";
import type { GrantApplication } from "document-models/grant-application";
import type { GrantCall } from "document-models/grant-call";

type StoredCallState = GlobalStateOf<typeof GrantCall>;

/**
 * A call's state as a screen gets it. The server takes the score out of
 * every fit, so no screen can show one.
 */
export type CallState = Omit<StoredCallState, "fits"> & {
  fits: Omit<StoredCallState["fits"][number], "score">[];
};

export type CallDate = CallState["dates"][number];
export type CallFile = CallState["files"][number];
export type CallQuote = CallState["conditions"][number]["source"];
export type Condition = CallState["conditions"][number];
export type Requirement = CallState["requirements"][number];
export type Criterion = CallState["criteria"][number];
export type FactTest = NonNullable<Condition["test"]>;
export type CallChange = CallState["changes"][number];
export type CallStatus = CallState["status"];
export type DateKind = CallDate["kind"];
export type CallAction = ActionOf<typeof GrantCall>;

export type ApplicationDocument = DocumentOf<typeof GrantApplication>;
export type ApplicationAction = ActionOf<typeof GrantApplication>;
export type ApplicationState = GlobalStateOf<typeof GrantApplication>;
export type Judgement = ApplicationState["judgements"][number];
export type SourceRef = Judgement["sources"][number];
export type Outcome = Judgement["outcome"];
export type Maker = Judgement["madeBy"];
export type Stage = ApplicationState["stage"];
export type Role = ApplicationState["role"];
export type AiRuleKind = ApplicationState["aiRule"];
export type AllowedPerson = ApplicationState["people"][number];

/** A deadline of the call, as an application stores the one it aims for. */
export type CutOff = NonNullable<ApplicationState["cutOff"]>;

/** Which list of the call an item is in. */
export type ItemKind = "CONDITION" | "REQUIREMENT" | "CRITERION";
