/**
 * What every part of the Application screen reads: the application, its
 * call, the evidence and the people, and the one way to change the
 * application.
 */
import type { CodeFinding } from "../../kit/rules/index.js";
import type { AskedItem } from "../../lib/application/call.js";
import type {
  CompanyFacts,
  EvidenceEntry,
} from "../../lib/application/checks.js";
import type { Actor, Allowed } from "../../lib/application/stages.js";
import type {
  AiRuleKind,
  ApplicationAction,
  ApplicationState,
  CallView,
} from "../../lib/application/types.js";
import type { Blocking } from "../../lib/call/requests.js";
import type { GrantsLesson } from "../../lib/grants-types.js";
import type { CallFocus } from "../../lib/routes.js";
import type { SettingsPerson } from "../../lib/settings.js";

export type RunResult = { ok: boolean; message: string | null };

/** Sends actions to the application and answers whether every one applied. */
export type Run = (
  actions: ApplicationAction | ApplicationAction[],
) => Promise<RunResult>;

export type ScreenContext = {
  driveId: string;
  applicationId: string;
  state: ApplicationState;
  /** The call, once the server answered. Null while it loads or when it can't be read. */
  call: CallView | null;
  items: AskedItem[];
  /** Every evidence document of the drive, for looking one up by id. */
  evidence: EvidenceEntry[];
  /** The evidence of the company we apply as, for attaching to a row. */
  companyEvidence: EvidenceEntry[];
  company: CompanyFacts | null;
  /** The people of the settings, for giving a row to one of them. */
  people: readonly SettingsPerson[];
  actor: Actor;
  signedIn: boolean;
  allowed: Allowed;
  /** The rule the screen shows: the funder's ban when the call has one. */
  aiRule: AiRuleKind;
  aiOffered: boolean;
  /** What the coded checks find right now. Null while the call isn't there to check against. */
  liveFindings: CodeFinding[] | null;
  /** Lessons from other applications to this funder. */
  lessons: GrantsLesson[];
  now: string;
  /** What can stop the jobs, from Now. */
  blocking: Blocking;
  run: Run;
  /** True while a change is on its way. */
  busy: boolean;
  /** Opens the application's call on a part of it. Null when the application has no call. */
  openCall: ((focus?: CallFocus) => void) | null;
  /** Opens an item's card in the items table and brings it into view. */
  showRow: (rowId: string) => void;
};
