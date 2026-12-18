/**
 * The shapes the Application screen works with: the application's own state,
 * and the part of its call that the screen reads. The call arrives from the
 * server as plain JSON, so `CallView` names only what was checked on the way
 * in (see `call.ts`).
 */
import type { ActionOf, DocumentOf, GlobalStateOf } from "document-model";
import type { GrantApplication } from "document-models/grant-application";
import type { GrantEvidence } from "document-models/grant-evidence";
import type { SizeRateValue } from "../../kit/rules/funding-rate.js";

export type ApplicationDocument = DocumentOf<typeof GrantApplication>;
export type ApplicationAction = ActionOf<typeof GrantApplication>;
export type ApplicationState = GlobalStateOf<typeof GrantApplication>;
export type Stage = ApplicationState["stage"];
export type AiRuleKind = ApplicationState["aiRule"];
export type Row = ApplicationState["rows"][number];
export type Statement = Row["statements"][number];
export type SourceRef = Statement["sources"][number];
export type ExtraItem = ApplicationState["extraItems"][number];
export type BudgetLine = ApplicationState["budget"][number];
export type Finding = ApplicationState["findings"][number];
export type Package = ApplicationState["packages"][number];
export type PackagePurpose = Package["purpose"];
export type FunderRequest = ApplicationState["requests"][number];
export type Lesson = ApplicationState["lessons"][number];
export type AllowedPerson = ApplicationState["people"][number];
export type RequirementKind = ExtraItem["kind"];
export type LimitUnit = NonNullable<ExtraItem["limitUnit"]>;
export type AiUse = ApplicationState["aiUses"][number];
export type AiPurpose = AiUse["purpose"];

export type EvidenceDocument = DocumentOf<typeof GrantEvidence>;
export type EvidenceState = GlobalStateOf<typeof GrantEvidence>;

/** The funder's exact words, with the file and page they are on. */
export type CallQuote = { fileId: string; page: number | null; words: string };

export type CallRequirement = {
  id: string;
  number: string;
  text: string;
  kind: RequirementKind;
  mandatory: boolean;
  formFileId: string | null;
  limit: number | null;
  limitUnit: LimitUnit | null;
  copies: number | null;
  maxAgeDays: number | null;
  formats: string[];
  source: CallQuote | null;
  gone: boolean;
  changedIn: number;
};

/** A condition of the call, in the few fields the Application screen reads. */
export type CallCondition = {
  id: string;
  number: string;
  text: string;
  gone: boolean;
  changedIn: number;
};

export type CallCriterion = {
  id: string;
  number: string;
  name: string;
  maxPoints: number | null;
  gone: boolean;
};

export type CallFile = { id: string; name: string };

/** A deadline the call gives, in the shape an application stores the one it aims for. */
export type CallCutOff = NonNullable<ApplicationState["cutOff"]>;

/** The part of a call that the Application screen reads. */
export type CallView = {
  id: string;
  title: string | null;
  funder: string | null;
  programme: string | null;
  version: number;
  aiRule: { rule: AiRuleKind; source: CallQuote | null } | null;
  amountMin: number | null;
  amountMax: number | null;
  fundingRate: number | null;
  /** The highest rate for each company size, when the call sets them by size (ADR 0031). */
  fundingRatesBySize: SizeRateValue[];
  currency: string | null;
  /** The languages an application may be written in, as two-letter codes. */
  languages: string[];
  files: CallFile[];
  /** The deadlines the call gives now, the earliest first. */
  cutOffs: CallCutOff[];
  requirements: CallRequirement[];
  conditions: CallCondition[];
  criteria: CallCriterion[];
};
