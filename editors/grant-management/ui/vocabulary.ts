import {
  Eye,
  CircleX,
  CalendarX2,
  FilePenLine,
  Send,
  MessageSquareWarning,
  Award,
  Ban,
  Circle,
  CircleHelp,
  CircleCheck,
  CircleMinus,
  ListTodo,
  PenLine,
  Sparkles,
  Cpu,
  Bot,
  UserCheck,
  TriangleAlert,
  ShieldOff,
  ShieldAlert,
  CalendarClock,
  Radio,
  Lock,
  WifiOff,
  ShieldBan,
  Inbox,
  TrendingDown,
  FileWarning,
  User,
  Users,
  Handshake,
  AlignLeft,
  FileText,
  FilePen,
  Table,
  Building2,
  FileSpreadsheet,
  FileBadge,
  Receipt,
  FileCheck,
  Mail,
  IdCard,
  Briefcase,
  ClipboardList,
  Archive,
  MailCheck,
  Paperclip,
  Building,
  Factory,
  Landmark,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { strings } from "./strings.js";

export type Tone = "slate" | "blue" | "purple" | "red" | "amber" | "green";
export type VocabEntry = readonly [
  label: string,
  tone: Tone,
  icon: LucideIcon,
  description: string,
];

type Words = { readonly label: string; readonly description: string };
type Look = readonly [tone: Tone, icon: LucideIcon];

/**
 * Each value of a list, with its words from the strings file and the tone
 * and icon it shows with. The words name the values, so a value without a
 * look, or a look for a value with no words, doesn't compile.
 */
function withLooks<Value extends string>(
  words: Readonly<Record<Value, Words>>,
  looks: NoInfer<Record<Value, Look>>,
): Readonly<Record<Value, VocabEntry>> {
  const entries = Object.entries<Words>(words).map(([value, said]) => {
    const [tone, icon] = looks[value as Value];
    return [value, [said.label, tone, icon, said.description] as const];
  });
  return Object.fromEntries(entries) as Record<Value, VocabEntry>;
}

const words = strings.vocabulary;

export const applicationStages = withLooks(words.applicationStages, {
  CONSIDERING: ["slate", Eye],
  NO_GO: ["slate", CircleX],
  MISSED: ["red", CalendarX2],
  PREPARING: ["blue", FilePenLine],
  SUBMITTED: ["blue", Send],
  ANSWERING: ["purple", MessageSquareWarning],
  DECIDED: ["green", Award],
  WITHDRAWN: ["slate", Ban],
});
export type ApplicationStage = keyof typeof applicationStages;

export const rowStates = withLooks(words.rowStates, {
  OPEN: ["slate", Circle],
  ASKED: ["blue", CircleHelp],
  DRAFTED: ["amber", FilePenLine],
  CONFIRMED: ["green", CircleCheck],
  NOT_NEEDED: ["slate", CircleMinus],
});
export type RowState = keyof typeof rowStates;

export const conditionOutcomes = withLooks(words.conditionOutcomes, {
  MET: ["green", CircleCheck],
  NOT_MET: ["red", CircleX],
  NOT_KNOWN: ["amber", CircleHelp],
  TO_DECLARE: ["amber", PenLine],
  TO_DO: ["slate", ListTodo],
});
export type ConditionOutcome = keyof typeof conditionOutcomes;

export const profileChanges = withLooks(words.profileChanges, {
  NEW: ["green", Sparkles],
  CHANGED: ["amber", PenLine],
  GONE: ["slate", CircleMinus],
});

export const makers = withLooks(words.makers, {
  CODE: ["blue", Cpu],
  MODEL: ["purple", Bot],
  PERSON: ["green", UserCheck],
});
export type Maker = keyof typeof makers;

export const aiRules = withLooks(words.aiRules, {
  NOT_STATED: ["slate", CircleHelp],
  ALLOWED: ["green", CircleCheck],
  DISCLOSE: ["amber", TriangleAlert],
  BANNED: ["red", ShieldOff],
});
export type AiRule = keyof typeof aiRules;

export const findingStates = withLooks(words.findingStates, {
  OPEN: ["amber", TriangleAlert],
  FIXED: ["green", CircleCheck],
  DISMISSED: ["slate", CircleMinus],
});
export type FindingState = keyof typeof findingStates;

export const standings = withLooks(words.standings, {
  STRONG: ["green", CircleCheck],
  WEAK: ["amber", TriangleAlert],
  MISSING: ["red", CircleX],
  NOT_JUDGED: ["slate", CircleHelp],
});

export const findingSerious: VocabEntry = [
  words.findingSerious.label,
  "red",
  TriangleAlert,
  words.findingSerious.description,
];

export const findingBlocking: VocabEntry = [
  words.findingBlocking.label,
  "red",
  ShieldAlert,
  words.findingBlocking.description,
];

export const callStatuses = withLooks(words.callStatuses, {
  UPCOMING: ["slate", CalendarClock],
  OPEN: ["green", Radio],
  CLOSED: ["slate", Lock],
  CANCELLED: ["red", Ban],
});
export type CallStatus = keyof typeof callStatuses;

export const sourceProblems = withLooks(words.sourceProblems, {
  UNREACHABLE: ["red", WifiOff],
  REFUSED: ["red", ShieldBan],
  EMPTY: ["red", Inbox],
  FAR_FEWER: ["amber", TrendingDown],
  UNREADABLE: ["red", FileWarning],
});
export type SourceProblem = keyof typeof sourceProblems;

export const roles = withLooks(words.roles, {
  ALONE: ["blue", User],
  LEAD: ["purple", Users],
  PARTNER: ["slate", Handshake],
});
export type Role = keyof typeof roles;

export const requirementKinds = withLooks(words.requirementKinds, {
  ANSWER: ["blue", AlignLeft],
  DOCUMENT: ["slate", FileText],
  DECLARATION: ["amber", FilePen],
  BUDGET: ["green", Table],
});
export type RequirementKind = keyof typeof requirementKinds;

export const evidenceKinds = withLooks(words.evidenceKinds, {
  REGISTER_EXTRACT: ["slate", Building2],
  ACCOUNTS: ["slate", FileSpreadsheet],
  TAX_CERTIFICATE: ["amber", FileBadge],
  OFFER: ["blue", Receipt],
  CONTRACT: ["slate", FileCheck],
  LETTER: ["blue", Mail],
  CV: ["slate", IdCard],
  EMPLOYMENT_FORM: ["slate", Briefcase],
  FILLED_FORM: ["blue", ClipboardList],
  SIGNED_FORM: ["green", FilePen],
  PAST_APPLICATION: ["purple", Archive],
  FUNDER_LETTER: ["purple", MailCheck],
  OTHER: ["slate", Paperclip],
});
export type EvidenceKind = keyof typeof evidenceKinds;

export const companySizes = withLooks(words.companySizes, {
  MICRO: ["slate", Building],
  SMALL: ["blue", Building2],
  MEDIUM: ["purple", Factory],
  LARGE: ["slate", Landmark],
});
export type CompanySize = keyof typeof companySizes;

export const factKeys = words.factKeys;
export type FactKey = keyof typeof factKeys;

export const sourceKinds = words.sourceKinds;
export type SourceKind = keyof typeof sourceKinds;

export function isCompanySize(value: string): value is CompanySize {
  return Object.hasOwn(companySizes, value);
}

export function isEvidenceKind(value: string): value is EvidenceKind {
  return Object.hasOwn(evidenceKinds, value);
}

export function stageLabel(
  stage: ApplicationStage,
  role?: Role,
  decision?: "funded" | "not_funded",
): string {
  const words = strings.applications.stageLabels;
  if (stage === "SUBMITTED" && role === "PARTNER") {
    return words.handedToLead;
  }
  if (stage === "DECIDED" && decision === "funded") {
    return words.decidedFunded;
  }
  if (stage === "DECIDED" && decision === "not_funded") {
    return words.decidedNotFunded;
  }
  return applicationStages[stage][0];
}

export function euros(amount: number): string {
  return new Intl.NumberFormat("en-IE", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 0,
  }).format(amount);
}
