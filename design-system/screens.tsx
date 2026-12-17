import {
  OverviewTotals,
  OverviewFocus,
} from "../editors/grant-management/ui/overview.js";
import { useState } from "react";
import {
  AlertOctagon,
  Award,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Cpu,
  Euro,
  FilePenLine,
  LockKeyhole,
  MessageSquareWarning,
  PackageCheck,
  Send,
  ShieldAlert,
  ShieldOff,
  Sparkles,
  TriangleAlert,
  Upload,
  UserCheck,
  Users,
  WifiOff,
} from "lucide-react";
import {
  AiRuleBadge,
  AiRuleBanner,
  ApplicationRowCard,
  Button,
  Callout,
  CallStatusBadge,
  CompanySizeBadge,
  ConditionRow,
  ConfirmationMarker,
  DeadlineDisplay,
  Dialog,
  EvidenceKindBadge,
  FindingCard,
  Panel,
  RoleBadge,
  Segment,
  SourceCitation,
  SourceProblemBadge,
  StageBadge,
  StageTracker,
} from "./components.js";
import type {
  AppRequirementRow,
  Citation,
  ConditionItem,
  DeadlineInfo,
  FindingItem,
  StageStep,
} from "./components.js";
import { GrantShell } from "./shell.js";
import type { Preview, ScreenId } from "./shell.js";
import { strings } from "./strings.js";
import {
  aiRules,
  evidenceKinds,
  euros,
  roles,
  stageLabel,
} from "./vocabulary.js";
import type {
  AiRule,
  ApplicationStage,
  CallStatus,
  CompanySize,
  ConditionOutcome,
  EvidenceKind,
  Maker,
  Role,
  SourceProblem,
} from "./vocabulary.js";

/* --- Fictional data types & seed state (no real companies, people, or figures) --- */

export type PersonRecord = {
  id: string;
  name: string;
  title: string;
  initials: string;
  mayDecide: boolean;
  isSigner: boolean;
  signingScope?: string;
};

export type CompanyFact = {
  id: string;
  label: string;
  value: string;
  source: string;
  date: string;
  maker: Maker;
  confirmed: boolean;
  confirmedBy?: string;
  confirmedDate?: string;
};

export type EvidenceFile = {
  id: string;
  name: string;
  kind: EvidenceKind;
  issued: string;
  expires?: string;
  expiringSoon?: boolean;
  confidential: boolean;
  personal: boolean;
  uploadedBy: string;
  uploadedDate: string;
};

export type CompanyRecord = {
  id: string;
  name: string;
  country: string;
  timeZone: string;
  size: CompanySize;
  facts: CompanyFact[];
  pastAwards: {
    id: string;
    funder: string;
    title: string;
    amount: number;
    year: string;
    source: string;
    date: string;
  }[];
  signers: {
    name: string;
    title: string;
    scope: string;
    verifiedDate: string;
  }[];
  evidence: EvidenceFile[];
};

export type CallRecord = {
  id: string;
  title: string;
  funder: string;
  status: CallStatus;
  aiRule: AiRule;
  aiRuleCitation?: Citation;
  deadline: DeadlineInfo;
  decisionOverdueDays?: number;
  decisionDueDate?: string;
  companyId: string;
  role: Role;
  leadName?: string;
  totalCost: number;
  ownShare: number;
  summary: string;
  sourceName: string;
  dateSeen: string;
  readingConfirmed: boolean;
  readingConfirmedBy?: string;
  readingConfirmedDate?: string;
  decision?: {
    outcome: "GO" | "NO_GO";
    by: string;
    date: string;
    reason: string;
  };
  conditions: ConditionItem[];
  pastAwards: {
    winner: string;
    project: string;
    amount: number;
    year: string;
    source: string;
  }[];
};

export type ApplicationRecord = {
  id: string;
  callId: string;
  title: string;
  funder: string;
  companyId: string;
  role: Role;
  leadName?: string;
  aiRule: AiRule;
  aiRuleCitation?: Citation;
  stage: ApplicationStage;
  decisionOutcome?: "funded" | "not_funded";
  awardedAmount?: number;
  deadline: DeadlineInfo;
  stages: StageStep[];
  brief: {
    problem: string;
    work: string;
    result: string;
    months: number;
    totalCost: number;
    ownShare: number;
  };
  funderRequest?: {
    summary: string;
    deadline: DeadlineInfo;
    receivedDate: string;
  };
  packageBuilt?: { date: string; by: string };
  rows: AppRequirementRow[];
  findings: FindingItem[];
};

export type SuggestionRecord = {
  id: string;
  callId?: string;
  title: string;
  funder: string;
  companyName: string;
  ownShare: number;
  totalCost: number;
  aiRule: AiRule;
  deadline: DeadlineInfo;
  source: string;
  dateSeen: string;
  whySuggested: string;
  turnedDownReason?: string;
};

export type MissedGrantRecord = {
  id: string;
  title: string;
  funder: string;
  closedDate: string;
  explanation?: string;
};

export type ProposedResultRecord = {
  id: string;
  title: string;
  funder: string;
  proposedOutcome: "funded" | "not_funded";
  proposedAmount: number;
  citation: Citation;
  confirmed: boolean;
  confirmedBy?: string;
  confirmedDate?: string;
};

export type WatchedSource = {
  id: string;
  name: string;
  url: string;
  enabled: boolean;
  lastWorked: string;
  problem?: SourceProblem;
  problemDetail?: string;
};

export type VaultTopic = {
  id: string;
  name: string;
  notesCount: number;
  approved: boolean;
};

export type GrantState = {
  activeActorId: string;
  activeCompanyId: string;
  people: PersonRecord[];
  companies: CompanyRecord[];
  calls: CallRecord[];
  applications: ApplicationRecord[];
  suggestions: SuggestionRecord[];
  missedGrants: MissedGrantRecord[];
  proposedResults: ProposedResultRecord[];
  sources: WatchedSource[];
  vaultTopics: VaultTopic[];
  keptFromAi: {
    id: string;
    label: string;
    enabled: boolean;
    locked?: boolean;
  }[];
  aiMonthlyLimit: number;
  aiSpentThisMonth: number;
  externalUndoReviewed: boolean;
};

const TODAY = "17 Dec 2026";

export function createInitialState(): GrantState {
  return {
    activeActorId: "p-tomasz",
    activeCompanyId: "co-linden-pt",
    people: [
      {
        id: "p-marta",
        name: "Marta Silva",
        title: "Operations lead",
        initials: "MS",
        mayDecide: false,
        isSigner: false,
      },
      {
        id: "p-tomasz",
        name: "Tomasz Kowalski",
        title: "Managing director",
        initials: "TK",
        mayDecide: true,
        isSigner: true,
        signingScope: "Sole signature up to €500,000",
      },
      {
        id: "p-nadia",
        name: "Nadia Okafor",
        title: "Technical director",
        initials: "NO",
        mayDecide: true,
        isSigner: true,
        signingScope: "Joint signature with managing director",
      },
    ],
    companies: [
      {
        id: "co-linden-pt",
        name: "Linden Grid Systems Lda",
        country: "Portugal",
        timeZone: "WET (Lisbon)",
        size: "SMALL",
        facts: [
          {
            id: "f-reg",
            label: "Legal form and registration",
            value: "Lda · Conservatória de Lisboa #441902 · VAT PT519004218",
            source: "Lisbon-Register-Extract-Nov2026.pdf",
            date: "02 Nov 2026",
            maker: "PERSON",
            confirmed: true,
            confirmedBy: "Tomasz Kowalski",
            confirmedDate: "03 Nov 2026",
          },
          {
            id: "f-staff",
            label: "Staff headcount",
            value: "28 full-time equivalents (Small enterprise)",
            source: "Payroll-Summary-Nov2026.pdf",
            date: "01 Dec 2026",
            maker: "CODE",
            confirmed: true,
            confirmedBy: "Marta Silva",
            confirmedDate: "02 Dec 2026",
          },
          {
            id: "f-turnover",
            label: "2025 annual turnover",
            value: "€3,100,000",
            source: "Linden-Accounts-2025.pdf · Page 4",
            date: "18 Jun 2026",
            maker: "PERSON",
            confirmed: true,
            confirmedBy: "Tomasz Kowalski",
            confirmedDate: "20 Jun 2026",
          },
          {
            id: "f-deminimis",
            label: "De minimis public aid (last 3 years)",
            value: "€42,000 (proposed from Iberian Smart Meter Seed letter)",
            source: "Funder-Award-Letter-2024.pdf · Page 2",
            date: "12 Dec 2026",
            maker: "MODEL",
            confirmed: false,
          },
        ],
        pastAwards: [
          {
            id: "pa-1",
            funder: "Iberian Innovation Board",
            title: "Iberian Smart Meter Seed",
            amount: 42000,
            year: "2024",
            source: "Funder-Award-Letter-2024.pdf",
            date: "14 Mar 2024",
          },
          {
            id: "pa-2",
            funder: "Lisbon Civic Energy Fund",
            title: "Harbour Battery Diagnostic Bench",
            amount: 18000,
            year: "2023",
            source: "Lisbon-Grant-Notice-2023.pdf",
            date: "09 Oct 2023",
          },
        ],
        signers: [
          {
            name: "Tomasz Kowalski",
            title: "Managing director",
            scope: "Sole signature up to €500,000",
            verifiedDate: "02 Nov 2026",
          },
          {
            name: "Nadia Okafor",
            title: "Technical director",
            scope: "Joint signature with managing director",
            verifiedDate: "02 Nov 2026",
          },
        ],
        evidence: [
          {
            id: "ev-tax",
            name: "Linden-Tax-Clearance-2026.pdf",
            kind: "TAX_CERTIFICATE",
            issued: "29 Sep 2026",
            expires: "29 Dec 2026",
            expiringSoon: true,
            confidential: true,
            personal: false,
            uploadedBy: "Marta Silva",
            uploadedDate: "30 Sep 2026",
          },
          {
            id: "ev-reg",
            name: "Lisbon-Register-Extract-Nov2026.pdf",
            kind: "REGISTER_EXTRACT",
            issued: "02 Nov 2026",
            expires: "02 May 2027",
            confidential: false,
            personal: false,
            uploadedBy: "Marta Silva",
            uploadedDate: "02 Nov 2026",
          },
          {
            id: "ev-acc",
            name: "Linden-Accounts-2025.pdf",
            kind: "ACCOUNTS",
            issued: "18 Jun 2026",
            confidential: true,
            personal: false,
            uploadedBy: "Tomasz Kowalski",
            uploadedDate: "20 Jun 2026",
          },
          {
            id: "ev-cv",
            name: "Nadia-Okafor-CV-2026.pdf",
            kind: "CV",
            issued: "14 Oct 2026",
            confidential: true,
            personal: true,
            uploadedBy: "Nadia Okafor",
            uploadedDate: "15 Oct 2026",
          },
          {
            id: "ev-offer",
            name: "Substation-Lab-Quote-2026.pdf",
            kind: "OFFER",
            issued: "08 Dec 2026",
            expires: "08 Feb 2027",
            confidential: true,
            personal: false,
            uploadedBy: "Marta Silva",
            uploadedDate: "09 Dec 2026",
          },
        ],
      },
      {
        id: "co-linden-at",
        name: "Linden Field Services GmbH",
        country: "Austria",
        timeZone: "CET (Vienna)",
        size: "MICRO",
        facts: [
          {
            id: "f-at-reg",
            label: "Legal form and registration",
            value: "GmbH · Firmenbuch Graz FN 618420 k",
            source: "Graz-Register-2026.pdf",
            date: "15 Oct 2026",
            maker: "PERSON",
            confirmed: true,
            confirmedBy: "Tomasz Kowalski",
            confirmedDate: "16 Oct 2026",
          },
          {
            id: "f-at-staff",
            label: "Staff headcount",
            value: "6 full-time equivalents (Micro enterprise)",
            source: "Graz-Payroll-Nov2026.pdf",
            date: "03 Dec 2026",
            maker: "MODEL",
            confirmed: false,
          },
        ],
        pastAwards: [],
        signers: [
          {
            name: "Tomasz Kowalski",
            title: "Managing director",
            scope: "Sole signature",
            verifiedDate: "15 Oct 2026",
          },
        ],
        evidence: [
          {
            id: "ev-at-reg",
            name: "Graz-Register-2026.pdf",
            kind: "REGISTER_EXTRACT",
            issued: "15 Oct 2026",
            expires: "15 Apr 2027",
            confidential: false,
            personal: false,
            uploadedBy: "Marta Silva",
            uploadedDate: "15 Oct 2026",
          },
        ],
      },
    ],
    calls: [
      {
        id: "CALL-2027-02",
        title: "Civic Craft & Open Hardware Fellowship",
        funder: "Northern Civic Trust",
        status: "OPEN",
        aiRule: "BANNED",
        aiRuleCitation: {
          kind: "Applicant Rules PDF",
          page: "4",
          quote:
            "Applications drafted, edited or reviewed with generative AI tools are ineligible. Applicants must write all answers directly.",
          dateSeen: "10 Dec 2026",
          maker: "PERSON",
        },
        deadline: {
          kind: "no_time",
          dateOnly: "05 Jan 2027",
          funderZone: "EET (Helsinki)",
          ourZone: "WET (Lisbon)",
          daysLeft: 19,
        },
        decisionOverdueDays: 3,
        decisionDueDate: "14 Dec 2026",
        companyId: "co-linden-pt",
        role: "ALONE",
        totalCost: 95000,
        ownShare: 15000,
        summary:
          "Funds small European teams releasing open hardware schematics and repairable field diagnostics for municipal infrastructure.",
        sourceName: "Northern Civic Trust portal",
        dateSeen: "10 Dec 2026",
        readingConfirmed: false,
        conditions: [
          {
            number: 1,
            title: "Registered small or micro enterprise in an EEA country",
            outcome: "MET",
            confirmed: true,
            confirmedBy: "Tomasz Kowalski",
            confirmedDate: "11 Dec 2026",
            proof:
              "Linden Grid Systems Lda is a Small enterprise registered in Portugal (28 staff).",
            proofSource: "Lisbon-Register-Extract-Nov2026.pdf",
            proofDate: "02 Nov 2026",
            maker: "CODE",
            citation: {
              kind: "Applicant Rules PDF",
              page: "2",
              quote:
                "Eligible applicants are micro or small legal entities registered in an EEA member state for at least 24 months.",
              dateSeen: "10 Dec 2026",
              maker: "PERSON",
            },
          },
          {
            number: 2,
            title: "Publish hardware schematics under an open hardware licence",
            outcome: "TO_DECLARE",
            confirmed: false,
            proof:
              "Requires director sign-off that controller board v3 schematics can be released.",
            proofSource: "No confirmed company record",
            proofDate: "10 Dec 2026",
            maker: "PERSON",
            citation: {
              kind: "Applicant Rules PDF",
              page: "6",
              quote:
                "All board layouts and firmware funded under this fellowship must be published under CERN-OHL-S v2 or equivalent.",
              dateSeen: "10 Dec 2026",
              maker: "PERSON",
            },
          },
          {
            number: 3,
            title: "Written confirmation from one municipal test site",
            outcome: "NOT_KNOWN",
            confirmed: false,
            proof:
              "Setúbal port workshop expressed verbal interest; signed letter is not on file yet.",
            proofSource: "Company evidence check",
            proofDate: "11 Dec 2026",
            maker: "PERSON",
            citation: {
              kind: "Applicant Rules PDF",
              page: "7",
              quote:
                "Include a signed letter from at least one public facility willing to test the prototype for 90 days.",
              dateSeen: "10 Dec 2026",
              maker: "PERSON",
            },
          },
          {
            number: 4,
            title:
              "Zero AI assistance used in writing or reviewing the submission",
            outcome: "TO_DECLARE",
            confirmed: true,
            confirmedBy: "Marta Silva",
            confirmedDate: "11 Dec 2026",
            proof:
              "AI rule is set to AI banned; Grant Management disables AI drafting and AI review here.",
            proofSource: "Call AI rule setting",
            proofDate: "11 Dec 2026",
            maker: "CODE",
            citation: {
              kind: "Applicant Rules PDF",
              page: "4",
              quote:
                "The authorized signer must declare that no generative AI system drafted, revised or checked the application text.",
              dateSeen: "10 Dec 2026",
              maker: "PERSON",
            },
          },
        ],
        pastAwards: [
          {
            winner: "Kestrel Repair Collective",
            project: "Open controller boards for shared municipal cargo bikes",
            amount: 74000,
            year: "2025",
            source: "Northern Civic Trust 2025 Award List · Page 3",
          },
          {
            winner: "Fjord Sensor Works",
            project: "Repairable harbour air-quality telemetry stations",
            amount: 82000,
            year: "2024",
            source: "Northern Civic Trust 2024 Award List · Page 5",
          },
        ],
      },
      {
        id: "CALL-2027-01",
        title: "Coastal Microgrid Resilience Pilot",
        funder: "Atlantic Energy Foundation",
        status: "OPEN",
        aiRule: "DISCLOSE",
        aiRuleCitation: {
          kind: "Call Guide PDF",
          page: "14",
          quote:
            "Applicants may use AI writing aids, provided every AI-assisted section is disclosed in Annex D.",
          dateSeen: "02 Dec 2026",
          maker: "MODEL",
        },
        deadline: {
          kind: "dated",
          funderTime: "18 Jan 2027, 17:00 CET (Brussels)",
          ourTime: "18 Jan 2027, 16:00 WET (Lisbon)",
          daysLeft: 32,
        },
        companyId: "co-linden-pt",
        role: "ALONE",
        totalCost: 240000,
        ownShare: 72000,
        summary:
          "Co-funds 18-month field trials of battery fault isolation and microgrid switching at coastal substations.",
        sourceName: "Atlantic Energy Foundation RSS",
        dateSeen: "02 Dec 2026",
        readingConfirmed: true,
        readingConfirmedBy: "Tomasz Kowalski",
        readingConfirmedDate: "05 Dec 2026",
        decision: {
          outcome: "GO",
          by: "Tomasz Kowalski",
          date: "05 Dec 2026",
          reason:
            "Matches our existing battery controller hardware and €72,000 own share fits Q1 cash reserve.",
        },
        conditions: [
          {
            number: 1,
            title:
              "Small or medium company with at least €1,000,000 annual turnover",
            outcome: "MET",
            confirmed: true,
            confirmedBy: "Tomasz Kowalski",
            confirmedDate: "05 Dec 2026",
            proof:
              "Confirmed 2025 turnover is €3,100,000 (Small enterprise, 28 staff).",
            proofSource: "Linden-Accounts-2025.pdf",
            proofDate: "18 Jun 2026",
            maker: "CODE",
            citation: {
              kind: "Call Guide PDF",
              page: "5",
              quote:
                "Lead or sole applicants must be SMEs reporting audited turnover of at least EUR 1,000,000 in the latest closed fiscal year.",
              dateSeen: "02 Dec 2026",
              maker: "MODEL",
            },
          },
          {
            number: 2,
            title:
              "Current tax clearance certificate valid past submission date",
            outcome: "NOT_KNOWN",
            confirmed: false,
            proof:
              "Current certificate expires 29 Dec 2026 — 20 days before the 18 Jan 2027 deadline. Renew before packaging.",
            proofSource: "Linden-Tax-Clearance-2026.pdf",
            proofDate: "29 Sep 2026",
            maker: "CODE",
            citation: {
              kind: "Call Guide PDF",
              page: "11",
              quote:
                "Attach a tax clearance certificate valid on the closing date of the call.",
              dateSeen: "02 Dec 2026",
              maker: "MODEL",
            },
          },
          {
            number: 3,
            title:
              "Total de minimis public aid below €300,000 over three fiscal years",
            outcome: "TO_DECLARE",
            confirmed: false,
            proof:
              "Proposed company fact shows €42,000, but fact is still unconfirmed and requires a signed declaration.",
            proofSource: "Funder-Award-Letter-2024.pdf",
            proofDate: "12 Dec 2026",
            maker: "MODEL",
            citation: {
              kind: "Call Guide PDF",
              page: "12",
              quote:
                "An authorized signatory must declare all de minimis grants received during the current and two preceding fiscal years.",
              dateSeen: "02 Dec 2026",
              maker: "MODEL",
            },
          },
          {
            number: 4,
            title: "Travel budget capped at €8,000",
            outcome: "MET",
            confirmed: true,
            confirmedBy: "Marta Silva",
            confirmedDate: "05 Dec 2026",
            proof:
              "Constraint noted in budget check rules (currently flagged by code check in Application).",
            proofSource: "Call Guide PDF",
            proofDate: "02 Dec 2026",
            maker: "CODE",
            citation: {
              kind: "Call Guide PDF",
              page: "21",
              quote:
                "Eligible travel and subsistence costs may not exceed EUR 8,000 per project.",
              dateSeen: "02 Dec 2026",
              maker: "MODEL",
            },
          },
        ],
        pastAwards: [
          {
            winner: "Sable Wave Controls",
            project: "Harbour micro-inverter surge isolation pilot",
            amount: 145000,
            year: "2025",
            source: "Atlantic Energy Foundation Registry · 02 Dec 2026",
          },
          {
            winner: "Bramble Thermal Co.",
            project: "District heat-pump load balancing in island grids",
            amount: 182000,
            year: "2025",
            source: "Atlantic Energy Foundation Registry · 02 Dec 2026",
          },
          {
            winner: "Quarry Storage Lab",
            project: "Ferry dock stationary battery monitoring",
            amount: 118000,
            year: "2024",
            source: "Atlantic Energy Foundation Registry · 02 Dec 2026",
          },
        ],
      },
      {
        id: "CALL-2027-03",
        title: "Cross-Border Battery Recycling Corridor",
        funder: "Danube Clean Industry Agency",
        status: "OPEN",
        aiRule: "ALLOWED",
        aiRuleCitation: {
          kind: "Consortium Handbook PDF",
          page: "8",
          quote:
            "Standard writing and translation tools, including AI assistants, are permitted. Consortium leads remain responsible for factual accuracy.",
          dateSeen: "20 Nov 2026",
          maker: "PERSON",
        },
        deadline: {
          kind: "dated",
          funderTime: "28 Feb 2027, 12:00 CET (Vienna)",
          ourTime: "28 Feb 2027, 11:00 WET (Lisbon)",
          daysLeft: 73,
        },
        companyId: "co-linden-pt",
        role: "PARTNER",
        leadName: "Vltava Materials s.r.o.",
        totalCost: 120000,
        ownShare: 36000,
        summary:
          "Consortium project testing second-life cell grading. Linden supplies diagnostic benches as technical partner; Vltava Materials submits the combined dossier.",
        sourceName: "Partner invitation PDF",
        dateSeen: "20 Nov 2026",
        readingConfirmed: true,
        readingConfirmedBy: "Nadia Okafor",
        readingConfirmedDate: "24 Nov 2026",
        decision: {
          outcome: "GO",
          by: "Nadia Okafor",
          date: "24 Nov 2026",
          reason:
            "Strong consortium lead and low proposal effort for our work package.",
        },
        conditions: [
          {
            number: 1,
            title: "At least three partners from two different countries",
            outcome: "MET",
            confirmed: true,
            confirmedBy: "Nadia Okafor",
            confirmedDate: "24 Nov 2026",
            proof: "Partners confirmed in Czechia, Austria and Portugal.",
            proofSource: "Consortium-Outline-Nov2026.pdf",
            proofDate: "21 Nov 2026",
            maker: "PERSON",
            citation: {
              kind: "Consortium Handbook PDF",
              page: "3",
              quote:
                "Consortia must unite at least three independent entities established in two or more eligible countries.",
              dateSeen: "20 Nov 2026",
              maker: "PERSON",
            },
          },
        ],
        pastAwards: [
          {
            winner: "Vltava Materials s.r.o. (Lead)",
            project: "Automated cell sorting line Phase 1",
            amount: 310000,
            year: "2024",
            source: "Danube Agency Archive · 20 Nov 2026",
          },
        ],
      },
      {
        id: "CALL-2027-04",
        title: "Green Workshop Equipment Grant",
        funder: "Iberian Innovation Board",
        status: "OPEN",
        aiRule: "NOT_STATED",
        deadline: {
          kind: "no_deadline",
        },
        companyId: "co-linden-pt",
        role: "ALONE",
        totalCost: 60000,
        ownShare: 24000,
        summary:
          "Rolling equipment voucher for test benches, thermal cameras and low-waste assembly rigs in Iberia.",
        sourceName: "Iberian Innovation Board Feed",
        dateSeen: "15 Dec 2026",
        readingConfirmed: false,
        conditions: [
          {
            number: 1,
            title: "Operating workshop located in Portugal or Spain",
            outcome: "MET",
            confirmed: true,
            confirmedBy: "Marta Silva",
            confirmedDate: "15 Dec 2026",
            proof: "Registered workshop in Lisbon, Portugal.",
            proofSource: "Lisbon-Register-Extract-Nov2026.pdf",
            proofDate: "02 Nov 2026",
            maker: "CODE",
            citation: {
              kind: "Voucher Guidelines Web Page",
              page: "Section 2",
              quote:
                "Equipment must be installed at a production or testing site in Portugal or Spain.",
              dateSeen: "15 Dec 2026",
              maker: "MODEL",
            },
          },
        ],
        pastAwards: [],
      },
    ],
    applications: [
      {
        id: "APP-2027-01",
        callId: "CALL-2027-01",
        title: "Coastal Microgrid Resilience Pilot",
        funder: "Atlantic Energy Foundation",
        companyId: "co-linden-pt",
        role: "ALONE",
        aiRule: "DISCLOSE",
        aiRuleCitation: {
          kind: "Call Guide PDF",
          page: "14",
          quote:
            "Applicants may use AI writing aids, provided every AI-assisted section is disclosed in Annex D.",
          dateSeen: "02 Dec 2026",
          maker: "MODEL",
        },
        stage: "PREPARING",
        deadline: {
          kind: "dated",
          funderTime: "18 Jan 2027, 17:00 CET (Brussels)",
          ourTime: "18 Jan 2027, 16:00 WET (Lisbon)",
          daysLeft: 32,
        },
        stages: [
          { stage: "CONSIDERING", date: "02 Dec 2026" },
          { stage: "PREPARING", date: "06 Dec 2026" },
          { stage: "SUBMITTED" },
          { stage: "ANSWERING" },
          { stage: "DECIDED" },
        ],
        brief: {
          problem:
            "Salt-air corrosion triggers nuisance trips on coastal battery switches, knocking small harbour microgrids offline during storms.",
          work: "Build and install six sealed fault-isolation controllers, run a 6-month live substation trial and publish reliability logs.",
          result:
            "Verified switch hardware cutting storm downtime on coastal feeders, ready for municipal procurement.",
          months: 18,
          totalCost: 240000,
          ownShare: 72000,
        },
        rows: [
          {
            id: "r-site",
            title: "Host substation site and field access",
            kind: "ANSWER",
            state: "ASKED",
            maker: "PERSON",
            source: "Call Guide PDF · Section 4.2",
            date: "14 Dec 2026",
            content: "",
            question: {
              askedOf: "Nadia Okafor",
              prompt:
                "Which coastal substation will host the 6-month trial, and who signs the site-access permit?",
              citation: {
                kind: "Call Guide PDF",
                page: "16",
                quote:
                  "Name the physical trial site and the utility or port officer authorized to grant installation access.",
                dateSeen: "02 Dec 2026",
                maker: "MODEL",
              },
            },
          },
          {
            id: "r-method",
            title: "Grid fault isolation method (Annex D disclosure item)",
            kind: "ANSWER",
            state: "DRAFTED",
            maker: "MODEL",
            source: "Drafted from Grid hardware notes (3 notes)",
            date: "15 Dec 2026",
            content:
              "Each sealed unit monitors phase impedance every 20 milliseconds and isolates corroded feeder branches before inverter trip thresholds are reached.",
          },
          {
            id: "r-budget",
            title: "Work package budget and own share table",
            kind: "BUDGET",
            state: "CONFIRMED",
            maker: "CODE",
            source: "Substation-Lab-Quote-2026.pdf + Staff rates",
            date: "12 Dec 2026",
            confirmedBy: "Tomasz Kowalski",
            confirmedDate: "13 Dec 2026",
            content:
              "Total €240,000 · Grant requested €168,000 · Own share €72,000 (Staff €138,000, Equipment €62,600, Lab tests €30,000, Travel €9,400).",
          },
          {
            id: "r-tax",
            title: "Valid tax clearance certificate",
            kind: "DOCUMENT",
            state: "OPEN",
            maker: "PERSON",
            source: "Company evidence · expires 29 Dec 2026",
            date: "15 Dec 2026",
            content:
              "Renewed Portuguese tax clearance certificate required before 18 Jan 2027 closing date.",
          },
          {
            id: "r-decl",
            title: "Small enterprise and de minimis declaration",
            kind: "DECLARATION",
            state: "DRAFTED",
            maker: "PERSON",
            source: "Annex B template",
            date: "14 Dec 2026",
            content:
              "Declares Small enterprise status (28 staff, €3,100,000 turnover) and prior de minimis aid for signature by Tomasz Kowalski.",
          },
          {
            id: "r-consort",
            title: "Consortium agreement",
            kind: "DOCUMENT",
            state: "NOT_NEEDED",
            maker: "CODE",
            source: "Role set to Alone",
            date: "06 Dec 2026",
            content: "Not required when applying alone.",
          },
        ],
        findings: [
          {
            id: "fin-travel",
            title: "Travel budget exceeds the €8,000 funder cap",
            detail:
              "Current budget lists €9,400 for site travel, which is €1,400 over the maximum allowed by the call guide.",
            state: "OPEN",
            blocking: true,
            maker: "CODE",
            date: "16 Dec 2026",
            citation: {
              kind: "Call Guide PDF",
              page: "21",
              quote:
                "Eligible travel and subsistence costs may not exceed EUR 8,000 per project.",
              dateSeen: "02 Dec 2026",
              maker: "CODE",
            },
          },
          {
            id: "fin-maint",
            title: "Post-trial maintenance handover is short",
            detail:
              "Section 4.3 asks who maintains the six controllers after month 18; current draft covers installation only.",
            state: "OPEN",
            blocking: false,
            maker: "MODEL",
            date: "16 Dec 2026",
            citation: {
              kind: "Call Guide PDF",
              page: "17",
              quote:
                "Describe how equipment will be maintained or decommissioned after the pilot ends.",
              dateSeen: "02 Dec 2026",
              maker: "MODEL",
            },
          },
          {
            id: "fin-vat",
            title: "Company VAT matches official register extract",
            detail: "PT519004218 matches Lisbon-Register-Extract-Nov2026.pdf.",
            state: "FIXED",
            blocking: true,
            maker: "CODE",
            date: "12 Dec 2026",
            citation: {
              kind: "Call Guide PDF",
              page: "5",
              quote:
                "Tax ID must match the attached commercial register extract.",
              dateSeen: "02 Dec 2026",
              maker: "CODE",
            },
          },
          {
            id: "fin-partner",
            title: "Third-party support letter is optional for sole applicants",
            detail: "No partner support letter attached.",
            state: "DISMISSED",
            blocking: false,
            maker: "MODEL",
            date: "14 Dec 2026",
            dismissReason:
              "Applying alone under Section 3.1; optional letter not needed.",
            citation: {
              kind: "Call Guide PDF",
              page: "8",
              quote:
                "Consortium applicants must attach signed partner commitment letters.",
              dateSeen: "02 Dec 2026",
              maker: "MODEL",
            },
          },
        ],
      },
      {
        id: "APP-2027-03",
        callId: "CALL-2027-03",
        title: "Cross-Border Battery Recycling Corridor",
        funder: "Danube Clean Industry Agency",
        companyId: "co-linden-pt",
        role: "PARTNER",
        leadName: "Vltava Materials s.r.o.",
        aiRule: "ALLOWED",
        stage: "SUBMITTED",
        deadline: {
          kind: "dated",
          funderTime: "28 Feb 2027, 12:00 CET (Vienna)",
          ourTime: "28 Feb 2027, 11:00 WET (Lisbon)",
          daysLeft: 73,
        },
        stages: [
          { stage: "CONSIDERING", date: "20 Nov 2026" },
          { stage: "PREPARING", date: "25 Nov 2026" },
          { stage: "SUBMITTED", date: "11 Dec 2026" },
          { stage: "ANSWERING" },
          { stage: "DECIDED" },
        ],
        brief: {
          problem:
            "Retired fleet battery packs lose resale value when cell health cannot be graded consistently across borders.",
          work: "Deliver two diagnostic test benches and partner calibration protocol to Vltava Materials' sorting facility.",
          result:
            "Shared cell grading workflow across three partner workshops.",
          months: 24,
          totalCost: 120000,
          ownShare: 36000,
        },
        packageBuilt: { date: "11 Dec 2026", by: "Marta Silva" },
        rows: [
          {
            id: "rp-wp3",
            title: "Work package 3 technical scope (Linden share)",
            kind: "ANSWER",
            state: "CONFIRMED",
            maker: "PERSON",
            source: "Handed to Vltava Materials s.r.o.",
            date: "10 Dec 2026",
            confirmedBy: "Nadia Okafor",
            confirmedDate: "10 Dec 2026",
            content:
              "Linden supplies two automated cell impedance benches, operator training and quarterly firmware calibration.",
          },
          {
            id: "rp-letter",
            title: "Signed partner commitment letter",
            kind: "DECLARATION",
            state: "CONFIRMED",
            maker: "PERSON",
            source: "Signed by Tomasz Kowalski",
            date: "11 Dec 2026",
            confirmedBy: "Tomasz Kowalski",
            confirmedDate: "11 Dec 2026",
            content:
              "Confirms €36,000 own contribution and technical delivery schedule handed to Vltava Materials s.r.o.",
          },
        ],
        findings: [],
      },
      {
        id: "APP-2026-14",
        callId: "CALL-2026-14",
        title: "Regional Grid Telemetry Voucher",
        funder: "Iberian Innovation Board",
        companyId: "co-linden-pt",
        role: "ALONE",
        aiRule: "NOT_STATED",
        stage: "ANSWERING",
        deadline: {
          kind: "dated",
          funderTime: "22 Dec 2026, 17:00 CET (Madrid)",
          ourTime: "22 Dec 2026, 16:00 WET (Lisbon)",
          daysLeft: 5,
        },
        stages: [
          { stage: "CONSIDERING", date: "10 Oct 2026" },
          { stage: "PREPARING", date: "14 Oct 2026" },
          { stage: "SUBMITTED", date: "28 Nov 2026" },
          { stage: "ANSWERING", date: "15 Dec 2026" },
          { stage: "DECIDED" },
        ],
        brief: {
          problem: "Manual thermal inspection slows down board validation.",
          work: "Acquire calibrated thermal bench and logger software.",
          result: "Cut board test turnaround from four days to one day.",
          months: 9,
          totalCost: 52000,
          ownShare: 18000,
        },
        funderRequest: {
          summary:
            "Provide the 5-year depreciation schedule for the thermal camera listed in Quote #Q-884.",
          deadline: {
            kind: "dated",
            funderTime: "22 Dec 2026, 17:00 CET (Madrid)",
            ourTime: "22 Dec 2026, 16:00 WET (Lisbon)",
            daysLeft: 5,
          },
          receivedDate: "15 Dec 2026",
        },
        rows: [
          {
            id: "rf-depr",
            title: "Funder clarification: thermal camera depreciation table",
            kind: "BUDGET",
            state: "ASKED",
            maker: "PERSON",
            source: "Funder email · 15 Dec 2026",
            date: "15 Dec 2026",
            content: "",
            question: {
              askedOf: "Tomasz Kowalski",
              prompt:
                "Confirm the monthly depreciation figure we use in our Lisbon accounts for the €18,500 thermal camera over 60 months.",
              citation: {
                kind: "Funder clarification letter",
                page: "1",
                quote:
                  "Please state the depreciation period and monthly eligible charge applied to item 2 (Thermal Camera Bench).",
                dateSeen: "15 Dec 2026",
                maker: "PERSON",
              },
            },
          },
        ],
        findings: [],
      },
      {
        id: "APP-2027-02",
        callId: "CALL-2027-02",
        title: "Civic Craft & Open Hardware Fellowship",
        funder: "Northern Civic Trust",
        companyId: "co-linden-pt",
        role: "ALONE",
        aiRule: "BANNED",
        aiRuleCitation: {
          kind: "Applicant Rules PDF",
          page: "4",
          quote:
            "Applications drafted, edited or reviewed with generative AI tools are ineligible. Applicants must write all answers directly.",
          dateSeen: "10 Dec 2026",
          maker: "PERSON",
        },
        stage: "CONSIDERING",
        deadline: {
          kind: "no_time",
          dateOnly: "05 Jan 2027",
          funderZone: "EET (Helsinki)",
          ourZone: "WET (Lisbon)",
          daysLeft: 19,
        },
        stages: [
          { stage: "CONSIDERING", date: "10 Dec 2026" },
          { stage: "PREPARING" },
          { stage: "SUBMITTED" },
          { stage: "ANSWERING" },
          { stage: "DECIDED" },
        ],
        brief: {
          problem:
            "Small municipalities cannot repair proprietary battery monitors after vendor warranties expire.",
          work: "Release open-hardware schematics and repair manual for controller board v3.",
          result:
            "Public schematics under CERN-OHL-S v2 tested at one municipal workshop.",
          months: 12,
          totalCost: 95000,
          ownShare: 15000,
        },
        rows: [
          {
            id: "rb-story",
            title: "Why open schematics matter for municipal operators",
            kind: "ANSWER",
            state: "OPEN",
            maker: "PERSON",
            source: "Applicant Rules PDF · Section 2",
            date: "11 Dec 2026",
            content: "Write directly without AI assistance.",
          },
        ],
        findings: [],
      },
    ],
    suggestions: [
      {
        id: "sug-1",
        callId: "CALL-2027-04",
        title: "Green Workshop Equipment Grant",
        funder: "Iberian Innovation Board",
        companyName: "Linden Grid Systems Lda",
        ownShare: 24000,
        totalCost: 60000,
        aiRule: "NOT_STATED",
        deadline: { kind: "no_deadline" },
        source: "Iberian Innovation Board Feed",
        dateSeen: "15 Dec 2026",
        whySuggested:
          "Covers Lisbon test bench hardware for Small enterprises.",
      },
      {
        id: "sug-2",
        title: "Port Electrification Feasibility Study",
        funder: "Atlantic Maritime Agency",
        companyName: "Linden Grid Systems Lda",
        ownShare: 28000,
        totalCost: 112000,
        aiRule: "ALLOWED",
        deadline: {
          kind: "dated",
          funderTime: "12 Feb 2027, 15:00 CET (Brussels)",
          ourTime: "12 Feb 2027, 14:00 WET (Lisbon)",
          daysLeft: 57,
        },
        source: "Atlantic Energy Foundation RSS",
        dateSeen: "14 Dec 2026",
        whySuggested: "Open to coastal microgrid and shore-power teams.",
      },
      {
        id: "sug-3",
        title: "Alpine Sensor Field Service Voucher",
        funder: "Styria Clean Tech Office",
        companyName: "Linden Field Services GmbH",
        ownShare: 9000,
        totalCost: 30000,
        aiRule: "DISCLOSE",
        deadline: {
          kind: "no_time",
          dateOnly: "24 Feb 2027",
          funderZone: "CET (Vienna)",
          ourZone: "WET (Lisbon)",
          daysLeft: 69,
        },
        source: "Austrian SME Grants Feed",
        dateSeen: "16 Dec 2026",
        whySuggested: "Eligible for Micro enterprises registered in Graz.",
      },
    ],
    missedGrants: [
      {
        id: "miss-1",
        title: "Rural Micro-Storage Trial",
        funder: "Western Regional Energy Office",
        closedDate: "04 Dec 2026, 17:00 CET (Madrid) · 16:00 WET (Lisbon)",
      },
    ],
    proposedResults: [
      {
        id: "res-1",
        title: "Municipal Sensor Calibration Grant",
        funder: "Lisbon Civic Energy Fund",
        proposedOutcome: "funded",
        proposedAmount: 64000,
        citation: {
          kind: "Funder award email",
          page: "Email body",
          quote:
            "We are pleased to inform Linden Grid Systems Lda that proposal MSC-2026-41 has been approved for EUR 64,000.",
          dateSeen: "16 Dec 2026",
          maker: "MODEL",
        },
        confirmed: false,
      },
    ],
    sources: [
      {
        id: "src-1",
        name: "Atlantic Energy Foundation RSS",
        url: "https://atlantic-energy.example/calls.xml",
        enabled: true,
        lastWorked: "17 Dec 2026, 06:00 WET",
      },
      {
        id: "src-2",
        name: "Iberian Innovation Board Feed",
        url: "https://iberian-board.example/vouchers",
        enabled: true,
        lastWorked: "17 Dec 2026, 06:05 WET",
      },
      {
        id: "src-3",
        name: "Baltic Innovation Feed",
        url: "https://baltic-grants.example/feed.json",
        enabled: true,
        lastWorked: "11 Dec 2026, 06:00 WET",
        problem: "UNREACHABLE",
        problemDetail: "Connection timed out on last 6 scheduled checks.",
      },
      {
        id: "src-4",
        name: "Regional Energy Register",
        url: "https://regional-energy.example/open-calls",
        enabled: true,
        lastWorked: "14 Dec 2026, 06:00 WET",
        problem: "FAR_FEWER",
        problemDetail: "Returned 1 call today compared with 14 calls normally.",
      },
      {
        id: "src-5",
        name: "Nordic Grant Bulletin",
        url: "https://nordic-bulletin.example/export",
        enabled: true,
        lastWorked: "15 Dec 2026, 06:00 WET",
        problem: "EMPTY",
        problemDetail:
          "Returned 0 calls. Marked failed so missed calls are never hidden.",
      },
    ],
    vaultTopics: [
      {
        id: "vt-1",
        name: "Grid hardware specifications",
        notesCount: 14,
        approved: true,
      },
      {
        id: "vt-2",
        name: "Past field trial reports",
        notesCount: 9,
        approved: true,
      },
      {
        id: "vt-3",
        name: "Customer letters of support",
        notesCount: 6,
        approved: true,
      },
      {
        id: "vt-4",
        name: "Board meeting minutes",
        notesCount: 22,
        approved: false,
      },
      {
        id: "vt-5",
        name: "Staff HR and salary notes",
        notesCount: 18,
        approved: false,
      },
    ],
    keptFromAi: [
      {
        id: "ka-1",
        label: "Files marked Confidential",
        enabled: true,
      },
      {
        id: "ka-2",
        label: "Files marked Contains personal data (CVs, payroll)",
        enabled: true,
      },
      {
        id: "ka-3",
        label: "Unconfirmed company facts",
        enabled: true,
      },
      {
        id: "ka-4",
        label: "Calls where the funder bans AI (always enforced)",
        enabled: true,
        locked: true,
      },
    ],
    aiMonthlyLimit: 100,
    aiSpentThisMonth: 100,
    externalUndoReviewed: false,
  };
}

/* --- Main interactive Screens component --- */

export function Screens({
  state,
  setState,
  preview,
  initialPage = "Now",
}: {
  state: GrantState;
  setState: (next: GrantState | ((prev: GrantState) => GrantState)) => void;
  preview: Preview;
  initialPage?: ScreenId;
}) {
  const [page, setPage] = useState<ScreenId>(initialPage);
  const [selectedCallId, setSelectedCallId] = useState<string>(
    state.calls[0].id,
  );
  const [selectedAppId, setSelectedAppId] = useState<string>(
    state.applications[0].id,
  );
  const [notice, setNotice] = useState("");

  // Dialog states
  const [addCallOpen, setAddCallOpen] = useState(false);
  const [newCallLink, setNewCallLink] = useState("");
  const [newCallFile, setNewCallFile] = useState("");

  const [turnDownTarget, setTurnDownTarget] = useState<SuggestionRecord | null>(
    null,
  );
  const [turnDownReason, setTurnDownReason] = useState("");

  const [missedTarget, setMissedTarget] = useState<MissedGrantRecord | null>(
    null,
  );
  const [missedReason, setMissedReason] = useState("");

  const [editReadingOpen, setEditReadingOpen] = useState(false);
  const [editSummary, setEditSummary] = useState("");
  const [editOwnShare, setEditOwnShare] = useState("");
  const [editTotalCost, setEditTotalCost] = useState("");

  const [decisionReason, setDecisionReason] = useState("");

  const [funderReqOpen, setFunderReqOpen] = useState(false);
  const [funderReqText, setFunderReqText] = useState("");
  const [funderReqDue, setFunderReqDue] = useState("29 Dec 2026, 17:00 CET");

  const [resultOpen, setResultOpen] = useState(false);
  const [resultOutcome, setResultOutcome] = useState<"funded" | "not_funded">(
    "funded",
  );
  const [resultAmount, setResultAmount] = useState("168000");

  const [factTarget, setFactTarget] = useState<CompanyFact | null>(null);
  const [factValue, setFactValue] = useState("");
  const [factSource, setFactSource] = useState("");

  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadName, setUploadName] = useState("");
  const [uploadKind, setUploadKind] = useState<EvidenceKind>("TAX_CERTIFICATE");
  const [uploadIssued, setUploadIssued] = useState(TODAY);
  const [uploadExpires, setUploadExpires] = useState("");
  const [uploadConfidential, setUploadConfidential] = useState(true);
  const [uploadPersonal, setUploadPersonal] = useState(false);
  const [confirmNotConfStep, setConfirmNotConfStep] = useState(false);

  const [limitInput, setLimitInput] = useState(String(state.aiMonthlyLimit));

  const actor =
    state.people.find((p) => p.id === state.activeActorId) ?? state.people[0];
  const activeCompany =
    state.companies.find((c) => c.id === state.activeCompanyId) ??
    state.companies[0];
  const selectedCall =
    state.calls.find((c) => c.id === selectedCallId) ?? state.calls[0];
  const selectedApp =
    state.applications.find((a) => a.id === selectedAppId) ??
    state.applications[0];

  const aiLimitReached = state.aiSpentThisMonth >= state.aiMonthlyLimit;
  const failedSources = state.sources.filter((s) => s.enabled && s.problem);
  const overdueCalls = state.calls.filter(
    (c) => c.decisionOverdueDays && !c.decision,
  );
  const activeSuggestions = state.suggestions
    .filter(
      (s) =>
        !s.turnedDownReason &&
        !(s.callId && state.calls.find((c) => c.id === s.callId)?.decision),
    )
    .slice(0, 5);
  const openMissed = state.missedGrants.filter((m) => !m.explanation);
  const unconfirmedResults = state.proposedResults.filter((r) => !r.confirmed);
  const expiringFiles = state.companies.flatMap((co) =>
    co.evidence
      .filter((e) => e.expiringSoon)
      .map((e) => ({ company: co, file: e })),
  );
  const funderRequestApps = state.applications.filter(
    (a) => a.stage === "ANSWERING" && a.funderRequest,
  );
  const openQuestions = state.applications.flatMap((app) =>
    app.rows
      .filter((r) => r.state === "ASKED" && r.question)
      .map((row) => ({ app, row })),
  );

  const nowCount =
    overdueCalls.length +
    funderRequestApps.length +
    unconfirmedResults.length +
    openMissed.length +
    expiringFiles.length +
    openQuestions.length +
    failedSources.length +
    (aiLimitReached ? 1 : 0) +
    (state.externalUndoReviewed ? 0 : 1);

  const counts: Partial<Record<ScreenId, number>> = {
    Now: nowCount,
    Calls: state.calls.length,
    Applications: state.applications.length,
  };

  function navigate(dest: ScreenId) {
    setPage(dest);
    setNotice("");
  }

  function openCall(callId: string) {
    setSelectedCallId(callId);
    setDecisionReason("");
    navigate("Calls");
  }

  function openApplication(appId: string) {
    setSelectedAppId(appId);
    navigate("Applications");
  }

  function handleAddCall() {
    const label = newCallLink.trim() || newCallFile.trim();
    if (!label) return;
    const id = "CALL-2027-0" + (state.calls.length + 1);
    const created: CallRecord = {
      id,
      title: newCallFile.trim()
        ? newCallFile.trim().replace(/\.[^.]+$/, "")
        : "New call from web link",
      funder: "Pending funder reading",
      status: "OPEN",
      aiRule: "NOT_STATED",
      deadline: { kind: "no_deadline" },
      companyId: activeCompany.id,
      role: "ALONE",
      totalCost: 100000,
      ownShare: 30000,
      summary: `Imported from ${label}. Reading is unconfirmed until checked by a person.`,
      sourceName: label,
      dateSeen: TODAY,
      readingConfirmed: false,
      conditions: [
        {
          number: 1,
          title: "Check legal eligibility in imported call guide",
          outcome: "NOT_KNOWN",
          confirmed: false,
          proof: "Waiting for person to verify extracted call terms.",
          proofSource: label,
          proofDate: TODAY,
          maker: "PERSON",
          citation: {
            kind: label,
            page: "1",
            quote: "Imported call text awaiting manual verification.",
            dateSeen: TODAY,
            maker: "PERSON",
          },
        },
      ],
      pastAwards: [],
    };
    setState((prev) => ({ ...prev, calls: [created, ...prev.calls] }));
    setNewCallLink("");
    setNewCallFile("");
    setAddCallOpen(false);
    setSelectedCallId(id);
    setPage("Calls");
    setNotice(`Added ${created.title} as an unconfirmed reading.`);
  }

  function updateCall(callId: string, updater: (c: CallRecord) => CallRecord) {
    setState((prev) => ({
      ...prev,
      calls: prev.calls.map((c) => (c.id === callId ? updater(c) : c)),
    }));
  }

  function updateApp(
    appId: string,
    updater: (a: ApplicationRecord) => ApplicationRecord,
  ) {
    setState((prev) => ({
      ...prev,
      applications: prev.applications.map((a) =>
        a.id === appId ? updater(a) : a,
      ),
    }));
  }

  /* --- Render individual screens --- */

  function renderNow() {
    const pinnedOverdue = overdueCalls.at(0);
    const jump = (selector: string) => () => {
      const el = document.querySelector<HTMLElement>(selector);
      el?.focus({ preventScroll: true });
      el?.scrollIntoView({ block: "center" });
    };
    const dates = [
      ...funderRequestApps.map((app) => ({
        id: app.id,
        title: app.title,
        deadline: app.funderRequest!.deadline,
        kind: strings.now.replyDue,
        open: () => openApplication(app.id),
      })),
      ...overdueCalls.map((call) => ({
        id: call.id,
        title: call.title,
        deadline: call.deadline,
        kind: strings.now.closing,
        open: () => openCall(call.id),
      })),
      ...state.applications
        .filter((app) => app.stage === "PREPARING")
        .map((app) => ({
          id: app.id,
          title: app.title,
          deadline: app.deadline,
          kind: strings.now.closing,
          open: () => openApplication(app.id),
        })),
    ]
      .filter(
        (item) =>
          item.deadline.daysLeft !== undefined && item.deadline.daysLeft >= 0,
      )
      .sort((a, b) => a.deadline.daysLeft! - b.deadline.daysLeft!)
      .map((item) => ({
        ...item,
        when: item.deadline.dateOnly ?? item.deadline.ourTime ?? "",
      }));
    return (
      <div className="gm-stack gm-overview">
        <div className="ds-title">
          <h1 tabIndex={-1}>{strings.now.title}</h1>
          <p className="gm-note">{TODAY}</p>
        </div>
        <OverviewTotals
          applications={{
            count: state.applications.filter((a) =>
              ["PREPARING", "CONSIDERING", "SUBMITTED", "ANSWERING"].includes(
                a.stage,
              ),
            ).length,
            open: () => navigate("Applications"),
          }}
          overdue={{ count: overdueCalls.length, open: jump("#gm-priority") }}
          requests={{
            count: funderRequestApps.length,
            open: jump("#gm-requests"),
          }}
          questions={{
            count: openQuestions.length,
            open: jump("#gm-questions"),
          }}
        />
        <OverviewFocus dates={dates}>
          {/* ONE THING FIRST — Overdue decision stays pinned at the top */}
          {pinnedOverdue ? (
            <Panel className="gm-stack gm-priority-card">
              <div className="gm-between">
                <div className="gm-row gm-wrap-row">
                  <span className="gm-badge" data-tone="red">
                    <AlertOctagon size={14} aria-hidden />
                    {strings.now.oneThingFirst} · {strings.now.overdueBadge}
                  </span>
                  <AiRuleBadge value={pinnedOverdue.aiRule} />
                </div>
                <span className="gm-note">
                  Decision due {pinnedOverdue.decisionDueDate} (
                  {pinnedOverdue.decisionOverdueDays}{" "}
                  {strings.common.daysOverdue})
                </span>
              </div>
              <h2 id="gm-priority" tabIndex={-1}>
                {pinnedOverdue.title}
              </h2>
              <p>
                {pinnedOverdue.funder} · Own share{" "}
                <span className="gm-money">
                  {euros(pinnedOverdue.ownShare)}
                </span>{" "}
                of{" "}
                <span className="gm-money">
                  {euros(pinnedOverdue.totalCost)}
                </span>
              </p>
              <DeadlineDisplay deadline={pinnedOverdue.deadline} />
              <p className="gm-note">{strings.now.overduePinnedNote}</p>
              <div className="gm-actions">
                <Button
                  kind="primary"
                  onClick={() => openCall(pinnedOverdue.id)}
                >
                  {strings.now.reviewCallAction}
                  <ChevronRight size={16} aria-hidden />
                </Button>
              </div>
            </Panel>
          ) : (
            <Callout
              tone="green"
              icon={<CheckCircle2 size={18} aria-hidden />}
              title="No overdue decisions"
            >
              All overdue Go/No-go calls have been decided. Check funder
              requests and open questions below.
            </Callout>
          )}
        </OverviewFocus>
        {/* AI Spending Limit Reached */}
        {aiLimitReached && (
          <Callout
            tone="amber"
            icon={<Euro size={18} aria-hidden />}
            title={`${strings.now.aiLimitTitle} (${euros(state.aiSpentThisMonth)} of ${euros(state.aiMonthlyLimit)})`}
            action={
              <Button onClick={() => navigate("Settings")}>
                {strings.now.openSettingsAction}
              </Button>
            }
          >
            {strings.now.aiLimitNote}
          </Callout>
        )}

        {/* Undo made another way */}
        {!state.externalUndoReviewed && (
          <Callout
            tone="purple"
            icon={<ShieldAlert size={18} aria-hidden />}
            title={strings.now.externalUndoTitle}
            action={
              <div className="gm-row">
                <Button onClick={() => openApplication("APP-2027-01")}>
                  {strings.common.open}
                </Button>
                <Button
                  kind="quiet"
                  onClick={() => {
                    setState((prev) => ({
                      ...prev,
                      externalUndoReviewed: true,
                    }));
                    setNotice(
                      "External revision-history undo marked reviewed.",
                    );
                  }}
                >
                  {strings.now.markReviewedAction}
                </Button>
              </div>
            }
          >
            {strings.now.externalUndoNote} Affected item:{" "}
            <strong>
              Coastal Microgrid Resilience Pilot — Work package budget
            </strong>{" "}
            (16 Dec 2026).
          </Callout>
        )}

        {/* Funder Requests */}
        {funderRequestApps.length > 0 && (
          <section className="gm-stack-sm">
            <h2 id="gm-requests" tabIndex={-1}>
              {strings.now.funderRequests}
            </h2>
            {funderRequestApps.map((app) => (
              <Panel key={app.id} className="gm-stack-sm">
                <div className="gm-between">
                  <div className="gm-row gm-wrap-row">
                    <StageBadge value={app.stage} role={app.role} />
                    <h3>{app.title}</h3>
                  </div>
                  <span className="gm-note">
                    {app.funder} · Received {app.funderRequest?.receivedDate}
                  </span>
                </div>
                <p>{app.funderRequest?.summary}</p>
                {app.funderRequest && (
                  <DeadlineDisplay deadline={app.funderRequest.deadline} />
                )}
                <div className="gm-actions">
                  <Button
                    kind="primary"
                    onClick={() => openApplication(app.id)}
                  >
                    {strings.now.answerQuestionAction}
                    <ChevronRight size={16} aria-hidden />
                  </Button>
                </div>
              </Panel>
            ))}
          </section>
        )}

        {/* Proposed Results (unconfirmed) */}
        {unconfirmedResults.length > 0 && (
          <section className="gm-stack-sm">
            <h2>{strings.now.proposedResults}</h2>
            {unconfirmedResults.map((res) => (
              <Panel key={res.id} unconfirmed className="gm-stack-sm">
                <div className="gm-between">
                  <h3>{res.title}</h3>
                  <ConfirmationMarker
                    confirmed={false}
                    maker={res.citation.maker}
                    unconfirmedLabel="Proposed result · unconfirmed"
                  />
                </div>
                <p>
                  {res.funder} — proposed:{" "}
                  <strong>
                    {res.proposedOutcome === "funded"
                      ? `Funded · ${euros(res.proposedAmount)}`
                      : "Not funded"}
                  </strong>
                </p>
                <SourceCitation citation={res.citation} />
                <div className="gm-actions">
                  <Button
                    kind="primary"
                    onClick={() => {
                      setState((prev) => ({
                        ...prev,
                        proposedResults: prev.proposedResults.map((r) =>
                          r.id === res.id
                            ? {
                                ...r,
                                confirmed: true,
                                confirmedBy: actor.name,
                                confirmedDate: TODAY,
                              }
                            : r,
                        ),
                      }));
                      setNotice(
                        `Confirmed funded result (${euros(res.proposedAmount)}) for ${res.title}.`,
                      );
                    }}
                  >
                    {strings.now.confirmResultAction}
                  </Button>
                </div>
              </Panel>
            ))}
          </section>
        )}

        {/* Questions & Deadlines & Expiring Evidence & Missed Grants */}
        <div className="gm-grid-two">
          <Panel className="gm-stack-sm">
            <h2 id="gm-questions" tabIndex={-1}>
              {strings.now.openQuestions}
            </h2>
            {openQuestions.length === 0 ? (
              <p className="gm-note">No unanswered questions right now.</p>
            ) : (
              openQuestions.map(({ app, row }) => (
                <div key={row.id} className="gm-list-item gm-stack-sm">
                  <div className="gm-between">
                    <strong>{app.title}</strong>
                    <span className="gm-note">For {row.question?.askedOf}</span>
                  </div>
                  <p>{row.question?.prompt}</p>
                  <div className="gm-actions">
                    <Button
                      kind="primary"
                      onClick={() => openApplication(app.id)}
                    >
                      {strings.now.answerQuestionAction}
                    </Button>
                  </div>
                </div>
              ))
            )}
          </Panel>

          <Panel className="gm-stack-sm">
            <h2>{strings.now.upcomingDeadlines}</h2>
            {state.applications
              .filter((a) => a.stage === "PREPARING" || a.stage === "SUBMITTED")
              .map((app) => (
                <div key={app.id} className="gm-list-item gm-stack-sm">
                  <div className="gm-between">
                    <strong>{app.title}</strong>
                    <StageBadge value={app.stage} role={app.role} />
                  </div>
                  <DeadlineDisplay deadline={app.deadline} compact />
                  <div className="gm-actions">
                    <Button onClick={() => openApplication(app.id)}>
                      {strings.common.open}
                    </Button>
                  </div>
                </div>
              ))}
          </Panel>
        </div>

        <div className="gm-grid-two">
          <Panel className="gm-stack-sm">
            <h2>{strings.now.expiringEvidence}</h2>
            {expiringFiles.length === 0 ? (
              <p className="gm-note">
                No certificates expiring within 30 days.
              </p>
            ) : (
              expiringFiles.map(({ company, file }) => (
                <div key={file.id} className="gm-list-item gm-stack-sm">
                  <div className="gm-between">
                    <EvidenceKindBadge value={file.kind} />
                    <span className="gm-badge" data-tone="amber">
                      <Clock3 size={14} aria-hidden />
                      Expires {file.expires}
                    </span>
                  </div>
                  <strong>{file.name}</strong>
                  <p className="gm-note">
                    {company.name} · Issued {file.issued}
                  </p>
                  <div className="gm-actions">
                    <Button
                      onClick={() => {
                        setState((prev) => ({
                          ...prev,
                          activeCompanyId: company.id,
                        }));
                        navigate("Company");
                      }}
                    >
                      {strings.now.openCompanyAction}
                    </Button>
                  </div>
                </div>
              ))
            )}
          </Panel>

          <Panel className="gm-stack-sm">
            <h2>{strings.now.missedGrants}</h2>
            {openMissed.length === 0 ? (
              <p className="gm-note">
                All missed grants have an explanation recorded.
              </p>
            ) : (
              openMissed.map((m) => (
                <div key={m.id} className="gm-list-item gm-stack-sm">
                  <div className="gm-between">
                    <strong>{m.title}</strong>
                    <StageBadge value="MISSED" />
                  </div>
                  <p className="gm-note">
                    {m.funder} · Closed {m.closedDate}
                  </p>
                  <div className="gm-actions">
                    <Button
                      onClick={() => {
                        setMissedTarget(m);
                        setMissedReason("");
                      }}
                    >
                      {strings.now.explainMissedTitle}
                    </Button>
                  </div>
                </div>
              ))
            )}
          </Panel>
        </div>

        {/* Suggested calls (at most five) */}
        <Panel className="gm-stack">
          <div className="gm-between">
            <div>
              <h2>{strings.now.suggestions}</h2>
              <p className="gm-note">{strings.now.suggestionsLimitNote}</p>
            </div>
            <span className="gm-note">
              Showing {activeSuggestions.length} of at most 5
            </span>
          </div>
          {activeSuggestions.length === 0 ? (
            <p className="gm-note">No remaining suggestions in this list.</p>
          ) : (
            <div className="gm-stack-sm">
              {activeSuggestions.map((sug) => (
                <article
                  key={sug.id}
                  className="gm-list-item gm-unconfirmed gm-stack-sm"
                >
                  <div className="gm-between">
                    <div className="gm-row gm-wrap-row">
                      <h3>{sug.title}</h3>
                      <AiRuleBadge value={sug.aiRule} />
                    </div>
                    <span className="gm-note">
                      {sug.source} · {strings.common.seenOn} {sug.dateSeen}
                    </span>
                  </div>
                  <p>
                    {sug.funder} · For <strong>{sug.companyName}</strong> · Own
                    share{" "}
                    <span className="gm-money">{euros(sug.ownShare)}</span> of{" "}
                    <span className="gm-money">{euros(sug.totalCost)}</span>
                  </p>
                  <p className="gm-note">{sug.whySuggested}</p>
                  <DeadlineDisplay deadline={sug.deadline} compact />
                  <div className="gm-actions">
                    <Button
                      onClick={() => {
                        setTurnDownTarget(sug);
                        setTurnDownReason("");
                      }}
                    >
                      {strings.now.turnDownAction}
                    </Button>
                    {sug.callId && (
                      <Button
                        kind="primary"
                        onClick={() => openCall(sug.callId!)}
                      >
                        {strings.common.open}
                      </Button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </Panel>

        {/* Failed sources — ALWAYS stays visible */}
        <Panel className="gm-stack gm-failed-sources">
          <div className="gm-between">
            <div className="gm-row">
              <WifiOff size={18} aria-hidden />
              <h2>{strings.now.failedSources}</h2>
            </div>
            <Button kind="quiet" onClick={() => navigate("Settings")}>
              {strings.now.openSettingsAction}
            </Button>
          </div>
          <p className="gm-note">{strings.now.failedSourcesNote}</p>
          {failedSources.map((src) => (
            <div key={src.id} className="gm-list-item gm-stack-sm">
              <div className="gm-between">
                <strong>{src.name}</strong>
                {src.problem && <SourceProblemBadge value={src.problem} />}
              </div>
              <p className="gm-note">
                {src.problemDetail} ·{" "}
                <strong>
                  {strings.now.lastWorked}: {src.lastWorked}
                </strong>
              </p>
            </div>
          ))}
        </Panel>
      </div>
    );
  }

  function renderCall() {
    const call = selectedCall;
    const callCompany =
      state.companies.find((c) => c.id === call.companyId) ?? activeCompany;

    function decide(outcome: "GO" | "NO_GO") {
      if (!decisionReason.trim()) return;
      updateCall(call.id, (c) => ({
        ...c,
        decisionOverdueDays: undefined,
        decision: {
          outcome,
          by: actor.name,
          date: TODAY,
          reason: decisionReason.trim(),
        },
      }));
      const linkedApp = state.applications.find((a) => a.callId === call.id);
      if (linkedApp) {
        updateApp(linkedApp.id, (a) => ({
          ...a,
          stage: outcome === "GO" ? "PREPARING" : "NO_GO",
          stages: a.stages.map((st) =>
            outcome === "GO" && st.stage === "PREPARING"
              ? { ...st, date: TODAY }
              : st,
          ),
        }));
      } else if (outcome === "GO") {
        const newApp: ApplicationRecord = {
          id: "APP-2027-0" + (state.applications.length + 1),
          callId: call.id,
          title: call.title,
          funder: call.funder,
          companyId: call.companyId,
          role: call.role,
          leadName: call.leadName,
          aiRule: call.aiRule,
          aiRuleCitation: call.aiRuleCitation,
          stage: "PREPARING",
          deadline: call.deadline,
          stages: [
            { stage: "CONSIDERING", date: call.dateSeen },
            { stage: "PREPARING", date: TODAY },
            { stage: "SUBMITTED" },
            { stage: "ANSWERING" },
            { stage: "DECIDED" },
          ],
          brief: {
            problem: call.summary,
            work: `Prepare and deliver the ${call.title} work package for ${callCompany.name}.`,
            result: "Verified workshop hardware and signed delivery records.",
            months: 12,
            totalCost: call.totalCost,
            ownShare: call.ownShare,
          },
          rows: [
            {
              id: `r-${call.id}-scope`,
              title: "Equipment list and workshop site",
              kind: "ANSWER",
              state: "ASKED",
              maker: "PERSON",
              source: call.sourceName,
              date: TODAY,
              content: "",
              question: {
                askedOf: actor.name,
                prompt:
                  "Which workshop room will house the equipment, and which supplier quote sets the price?",
                citation: {
                  kind: call.sourceName,
                  page: "Section 2",
                  quote:
                    "State the installation site and attach a valid supplier quote for each planned item.",
                  dateSeen: call.dateSeen,
                  maker: "PERSON",
                },
              },
            },
            {
              id: `r-${call.id}-decl`,
              title: "Authorized signer declaration",
              kind: "DECLARATION",
              state: "DRAFTED",
              maker: "PERSON",
              source: call.sourceName,
              date: TODAY,
              content: `Confirms ${callCompany.name} meets every call condition and will cover ${euros(call.ownShare)} own share.`,
            },
          ],
          findings: [],
        };
        setState((prev) => ({
          ...prev,
          applications: [newApp, ...prev.applications],
        }));
        setSelectedAppId(newApp.id);
      }
      setDecisionReason("");
      setNotice(
        `Recorded ${outcome === "GO" ? "Go" : "No-go"} decision for ${call.title}.`,
      );
    }

    return (
      <div className="gm-stack">
        <div className="gm-between ds-title">
          <div>
            <p className="gm-note">{strings.call.question}</p>
            <h1 tabIndex={-1}>{call.title}</h1>
          </div>
          <div className="gm-row gm-wrap-row">
            <CallStatusBadge value={call.status} />
            <RoleBadge value={call.role} />
          </div>
        </div>

        {/* Call selector bar */}
        <div
          className="gm-selector-strip"
          role="group"
          aria-label={strings.call.selectCall}
        >
          {state.calls.map((c) => (
            <button
              key={c.id}
              type="button"
              className="gm-selector-pill"
              aria-pressed={c.id === call.id}
              onClick={() => {
                setSelectedCallId(c.id);
                setDecisionReason("");
              }}
            >
              <span>{c.title}</span>
              <AiRuleBadge value={c.aiRule} />
            </button>
          ))}
        </div>

        {/* AI Rule Banner — prominently shown, especially when AI is banned */}
        <AiRuleBanner rule={call.aiRule} citation={call.aiRuleCitation} />

        {/* Company, Role, AI Rule, Budget Share, Deadline */}
        <Panel unconfirmed={!call.readingConfirmed} className="gm-stack">
          <div className="gm-between">
            <div>
              <h2>
                {call.funder} · {call.id}
              </h2>
              <p className="gm-note">
                {call.sourceName} · {strings.common.seenOn} {call.dateSeen}
              </p>
            </div>
            <ConfirmationMarker
              confirmed={call.readingConfirmed}
              confirmedBy={call.readingConfirmedBy}
              confirmedDate={call.readingConfirmedDate}
              unconfirmedLabel="Unconfirmed call reading"
            />
          </div>

          <p>{call.summary}</p>

          <DeadlineDisplay deadline={call.deadline} />

          <div className="gm-facts-strip">
            <div>
              <span className="gm-note">{strings.call.ownShareLabel}</span>
              <strong className="gm-money gm-big-num">
                {euros(call.ownShare)}
              </strong>
            </div>
            <div>
              <span className="gm-note">{strings.call.grantShareLabel}</span>
              <strong className="gm-money gm-big-num">
                {euros(call.totalCost - call.ownShare)}
              </strong>
            </div>
            <div>
              <span className="gm-note">{strings.call.totalCostLabel}</span>
              <strong className="gm-money gm-big-num">
                {euros(call.totalCost)}
              </strong>
            </div>
          </div>

          <div className="gm-grid-three">
            <label>
              {strings.call.companyLabel}
              <select
                value={call.companyId}
                onChange={(e) =>
                  updateCall(call.id, (c) => ({
                    ...c,
                    companyId: e.target.value,
                  }))
                }
              >
                {state.companies.map((co) => (
                  <option key={co.id} value={co.id}>
                    {co.name} ({co.country})
                  </option>
                ))}
              </select>
            </label>

            <label>
              {strings.call.roleLabel}
              <select
                value={call.role}
                onChange={(e) =>
                  updateCall(call.id, (c) => ({
                    ...c,
                    role: e.target.value as Role,
                  }))
                }
              >
                {(Object.keys(roles) as Role[]).map((r) => (
                  <option key={r} value={r}>
                    {roles[r][0]}
                  </option>
                ))}
              </select>
            </label>

            <label>
              {strings.call.aiRuleLabel}
              <select
                value={call.aiRule}
                onChange={(e) =>
                  updateCall(call.id, (c) => ({
                    ...c,
                    aiRule: e.target.value as AiRule,
                  }))
                }
              >
                {(Object.keys(aiRules) as AiRule[]).map((r) => (
                  <option key={r} value={r}>
                    {aiRules[r][0]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="gm-between">
            <span className="gm-note">
              Checking against <strong>{callCompany.name}</strong> (
              {callCompany.timeZone})
            </span>
            <div className="gm-row">
              <Button
                onClick={() => {
                  setEditSummary(call.summary);
                  setEditOwnShare(String(call.ownShare));
                  setEditTotalCost(String(call.totalCost));
                  setEditReadingOpen(true);
                }}
              >
                {strings.call.correctReading}
              </Button>
              {!call.readingConfirmed && (
                <Button
                  kind="primary"
                  onClick={() => {
                    updateCall(call.id, (c) => ({
                      ...c,
                      readingConfirmed: true,
                      readingConfirmedBy: actor.name,
                      readingConfirmedDate: TODAY,
                    }));
                    setNotice(`Confirmed reading for ${call.title}.`);
                  }}
                >
                  {strings.call.confirmReading}
                </Button>
              )}
            </div>
          </div>
        </Panel>

        {/* Numbered Conditions */}
        <section className="gm-stack-sm">
          <h2>
            {strings.call.conditionsHeading} ({call.conditions.length})
          </h2>
          {call.conditions.map((cond) => (
            <ConditionRow
              key={cond.number}
              item={cond}
              onJudge={(outcome: ConditionOutcome) => {
                updateCall(call.id, (c) => ({
                  ...c,
                  conditions: c.conditions.map((item) =>
                    item.number === cond.number
                      ? {
                          ...item,
                          outcome,
                          confirmed: true,
                          confirmedBy: actor.name,
                          confirmedDate: TODAY,
                          maker: "PERSON",
                        }
                      : item,
                  ),
                }));
                setNotice(
                  `Condition ${String(cond.number).padStart(2, "0")} marked ${outcome} by ${actor.name}.`,
                );
              }}
            />
          ))}
        </section>

        {/* Past Awards */}
        <Panel className="gm-stack-sm">
          <h2>{strings.call.pastAwardsHeading}</h2>
          {call.pastAwards.length === 0 ? (
            <p className="gm-note">{strings.call.pastAwardsEmpty}</p>
          ) : (
            <table className="gm-table">
              <thead>
                <tr>
                  <th>Who won</th>
                  <th>For what</th>
                  <th>Year</th>
                  <th>Amount</th>
                </tr>
              </thead>
              <tbody>
                {call.pastAwards.map((aw) => (
                  <tr key={aw.winner + aw.year}>
                    <td>
                      <strong>{aw.winner}</strong>
                      <div className="gm-note">{aw.source}</div>
                    </td>
                    <td>{aw.project}</td>
                    <td>{aw.year}</td>
                    <td className="gm-money">{euros(aw.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>

        {/* Go / No-go decision */}
        <Panel className="gm-stack">
          <div className="gm-between">
            <h2>{strings.call.decisionHeading}</h2>
            <span className="gm-note">
              Decider: <strong>{actor.name}</strong> (
              {actor.mayDecide
                ? strings.settings.mayDecide
                : strings.settings.preparesOnly}
              )
            </span>
          </div>
          {call.decision ? (
            <Callout
              tone={call.decision.outcome === "GO" ? "green" : "slate"}
              icon={<UserCheck size={18} aria-hidden />}
              title={`${call.decision.outcome === "GO" ? "Go" : "No-go"} · ${call.decision.by} · ${call.decision.date}`}
              action={
                call.decision.outcome === "GO" &&
                state.applications.find((a) => a.callId === call.id) ? (
                  <Button
                    kind="primary"
                    onClick={() => {
                      const linked = state.applications.find(
                        (a) => a.callId === call.id,
                      );
                      if (linked) openApplication(linked.id);
                    }}
                  >
                    Open application
                    <ChevronRight size={16} aria-hidden />
                  </Button>
                ) : undefined
              }
            >
              {call.decision.reason}
            </Callout>
          ) : (
            <>
              {!actor.mayDecide && (
                <Callout
                  tone="amber"
                  icon={<LockKeyhole size={18} aria-hidden />}
                >
                  {actor.name} is set to “Prepares only”. Ask a decider in
                  Settings to record Go or No-go.
                </Callout>
              )}
              <label>
                {strings.call.decisionReasonLabel}
                <textarea
                  rows={2}
                  value={decisionReason}
                  placeholder="Record why this company should or should not spend time on this call…"
                  onChange={(e) => setDecisionReason(e.target.value)}
                />
              </label>
              <p className="gm-note">{strings.common.noUndoNotice}</p>
              <div className="gm-actions">
                <Button
                  disabled={!actor.mayDecide || !decisionReason.trim()}
                  onClick={() => decide("NO_GO")}
                >
                  {strings.call.decideNoGo}
                </Button>
                <Button
                  kind="primary"
                  disabled={!actor.mayDecide || !decisionReason.trim()}
                  onClick={() => decide("GO")}
                >
                  {strings.call.decideGo}
                </Button>
              </div>
            </>
          )}
        </Panel>
      </div>
    );
  }

  function renderApplication() {
    const app = selectedApp;
    const blockingOpen = app.findings.filter(
      (f) => f.blocking && f.state === "OPEN",
    );
    const unconfirmedRows = app.rows.filter(
      (r) => r.state !== "CONFIRMED" && r.state !== "NOT_NEEDED",
    );
    const canBuildPackage =
      blockingOpen.length === 0 &&
      unconfirmedRows.length === 0 &&
      app.stage === "PREPARING";
    const confirmedCount = app.rows.filter(
      (r) => r.state === "CONFIRMED",
    ).length;

    return (
      <div className="gm-stack">
        <div className="gm-between ds-title">
          <div>
            <p className="gm-note">
              {app.funder} · {app.id}
            </p>
            <h1 tabIndex={-1}>{app.title}</h1>
          </div>
          <div className="gm-row gm-wrap-row">
            <StageBadge
              value={app.stage}
              role={app.role}
              decision={app.decisionOutcome}
            />
            <RoleBadge value={app.role} />
          </div>
        </div>

        {/* Application selector strip */}
        <div
          className="gm-selector-strip"
          role="group"
          aria-label={strings.application.selectApplication}
        >
          {state.applications.map((item) => (
            <button
              key={item.id}
              type="button"
              className="gm-selector-pill"
              aria-pressed={item.id === app.id}
              onClick={() => setSelectedAppId(item.id)}
            >
              <span>{item.title}</span>
              <StageBadge
                value={item.stage}
                role={item.role}
                decision={item.decisionOutcome}
              />
            </button>
          ))}
        </div>

        {/* Stages across top with dates below */}
        <StageTracker
          steps={app.stages}
          current={app.stage}
          role={app.role}
          decision={app.decisionOutcome}
        />

        {/* AI Rule Banner */}
        <AiRuleBanner rule={app.aiRule} citation={app.aiRuleCitation} />

        {/* Partner lead callout */}
        {app.role === "PARTNER" && app.leadName && (
          <Callout
            tone="blue"
            icon={<Users size={18} aria-hidden />}
            title={`${strings.application.partnerLeadNote}: ${app.leadName}`}
          >
            Because our role is Partner, submission is tracked as “Handed to the
            lead” rather than sent directly to the funder.
          </Callout>
        )}

        {/* Active funder request callout */}
        {app.funderRequest && (
          <Callout
            tone="purple"
            icon={<MessageSquareWarning size={18} aria-hidden />}
            title={`Funder request received ${app.funderRequest.receivedDate}`}
          >
            <p>{app.funderRequest.summary}</p>
            <div style={{ marginTop: 8 }}>
              <DeadlineDisplay deadline={app.funderRequest.deadline} compact />
            </div>
          </Callout>
        )}

        {/* Deadline & Project Brief */}
        <Panel className="gm-stack">
          <div className="gm-between">
            <h2>{strings.application.briefHeading}</h2>
            <DeadlineDisplay deadline={app.deadline} compact />
          </div>
          <dl className="gm-properties">
            <div>
              <dt>{strings.application.briefProblem}</dt>
              <dd>{app.brief.problem}</dd>
            </div>
            <div>
              <dt>{strings.application.briefWork}</dt>
              <dd>{app.brief.work}</dd>
            </div>
            <div>
              <dt>{strings.application.briefResult}</dt>
              <dd>{app.brief.result}</dd>
            </div>
            <div>
              <dt>{strings.application.briefMonths}</dt>
              <dd>{app.brief.months} months</dd>
            </div>
            <div>
              <dt>{strings.application.briefCost}</dt>
              <dd className="gm-money">{euros(app.brief.totalCost)}</dd>
            </div>
            <div>
              <dt>{strings.application.briefOwnShare}</dt>
              <dd className="gm-money">{euros(app.brief.ownShare)}</dd>
            </div>
          </dl>
        </Panel>

        {/* Required submission rows (one question at a time) */}
        <section className="gm-stack-sm">
          <div className="gm-between">
            <h2>{strings.application.rowsHeading}</h2>
            <span className="gm-note">
              {confirmedCount} confirmed · {unconfirmedRows.length} remaining
            </span>
          </div>
          {app.rows.map((row) => (
            <ApplicationRowCard
              key={row.id}
              row={row}
              aiRule={app.aiRule}
              aiPaused={aiLimitReached}
              onAnswer={(answer) => {
                updateApp(app.id, (a) => ({
                  ...a,
                  rows: a.rows.map((r) =>
                    r.id === row.id
                      ? {
                          ...r,
                          state: "DRAFTED",
                          maker: "PERSON",
                          source: `Answered by ${actor.name}`,
                          date: TODAY,
                          content: answer,
                          question: undefined,
                        }
                      : r,
                  ),
                }));
                setNotice(`Saved answer for ${row.title}. Confirm when ready.`);
              }}
              onEdit={(nextText) => {
                updateApp(app.id, (a) => ({
                  ...a,
                  rows: a.rows.map((r) =>
                    r.id === row.id
                      ? {
                          ...r,
                          content: nextText,
                          state: "DRAFTED",
                          // Hard rule: a statement written by AI stays marked as AI after a person edits it!
                          maker: r.maker === "MODEL" ? "MODEL" : "PERSON",
                          editedBy:
                            r.maker === "MODEL" ? actor.name : r.editedBy,
                          editedDate:
                            r.maker === "MODEL" ? TODAY : r.editedDate,
                          date: TODAY,
                        }
                      : r,
                  ),
                }));
                setNotice(
                  row.maker === "MODEL"
                    ? `Saved edit on ${row.title}. Remains marked Written by AI.`
                    : `Saved edit on ${row.title}.`,
                );
              }}
              onDraftAi={
                app.aiRule === "BANNED"
                  ? undefined
                  : () => {
                      updateApp(app.id, (a) => ({
                        ...a,
                        rows: a.rows.map((r) =>
                          r.id === row.id
                            ? {
                                ...r,
                                state: "DRAFTED",
                                maker: "MODEL",
                                source:
                                  "Drafted by AI from approved company records",
                                date: TODAY,
                                content:
                                  "Draft statement prepared from confirmed company records. Review every figure and confirm before packaging.",
                              }
                            : r,
                        ),
                      }));
                      setNotice(
                        `Created unconfirmed AI draft for ${row.title}.`,
                      );
                    }
              }
              onConfirm={() => {
                updateApp(app.id, (a) => ({
                  ...a,
                  rows: a.rows.map((r) =>
                    r.id === row.id
                      ? {
                          ...r,
                          state: "CONFIRMED",
                          confirmedBy: actor.name,
                          confirmedDate: TODAY,
                        }
                      : r,
                  ),
                }));
                setNotice(`Confirmed ${row.title}.`);
              }}
            />
          ))}
        </section>

        {/* Funder-style check findings */}
        <section className="gm-stack-sm">
          <div className="gm-between">
            <h2>
              {strings.application.findingsHeading} ({app.findings.length})
            </h2>
            <div className="gm-row">
              <Button
                onClick={() => {
                  setNotice(
                    "Code checks ran against call budget caps, dates and company register facts.",
                  );
                }}
              >
                <Cpu size={15} aria-hidden />
                Run code check
              </Button>
              {app.aiRule !== "BANNED" && (
                <Button
                  disabled={aiLimitReached}
                  onClick={() => {
                    setNotice(
                      "AI review ran against call criteria. New findings appear below.",
                    );
                  }}
                >
                  <Sparkles size={15} aria-hidden />
                  Run AI review
                </Button>
              )}
            </div>
          </div>
          {app.aiRule === "BANNED" && (
            <p className="gm-note">
              <ShieldOff size={14} aria-hidden /> AI review is unavailable
              because this funder bans AI. Code checks remain available.
            </p>
          )}
          {app.findings.length === 0 ? (
            <Panel>
              <p className="gm-note">No open findings on this application.</p>
            </Panel>
          ) : (
            app.findings.map((finding) => (
              <FindingCard
                key={finding.id}
                finding={finding}
                onFix={() => {
                  updateApp(app.id, (a) => ({
                    ...a,
                    findings: a.findings.map((f) =>
                      f.id === finding.id
                        ? { ...f, state: "FIXED", date: TODAY }
                        : f,
                    ),
                  }));
                  setNotice(`Marked "${finding.title}" as fixed.`);
                }}
                onDismiss={(reason) => {
                  updateApp(app.id, (a) => ({
                    ...a,
                    findings: a.findings.map((f) =>
                      f.id === finding.id
                        ? {
                            ...f,
                            state: "DISMISSED",
                            dismissReason: reason,
                            date: TODAY,
                          }
                        : f,
                    ),
                  }));
                  setNotice(
                    `Dismissed "${finding.title}" with recorded reason.`,
                  );
                }}
              />
            ))
          )}
        </section>

        {/* Package, Submission, Funder Request & Result */}
        <Panel className="gm-stack">
          <h2>{strings.application.packageHeading}</h2>
          {app.packageBuilt ? (
            <Callout
              tone="green"
              icon={<PackageCheck size={18} aria-hidden />}
              title={`Package built on ${app.packageBuilt.date} by ${app.packageBuilt.by}`}
            >
              Ready to upload to the funder portal or hand to the consortium
              lead.
            </Callout>
          ) : blockingOpen.length > 0 || unconfirmedRows.length > 0 ? (
            <Callout
              tone="amber"
              icon={<TriangleAlert size={18} aria-hidden />}
            >
              {strings.application.packageBlockedNote} ({blockingOpen.length}{" "}
              blocking findings, {unconfirmedRows.length} unconfirmed items)
            </Callout>
          ) : (
            <Callout tone="green" icon={<CheckCircle2 size={18} aria-hidden />}>
              {strings.application.packageReadyNote}
            </Callout>
          )}

          {app.decisionOutcome && (
            <Callout
              tone={app.decisionOutcome === "funded" ? "green" : "slate"}
              icon={<Award size={18} aria-hidden />}
              title={stageLabel("DECIDED", app.role, app.decisionOutcome)}
            >
              {app.decisionOutcome === "funded" && app.awardedAmount
                ? `Awarded ${euros(app.awardedAmount)}.`
                : "Final funder outcome recorded."}
            </Callout>
          )}

          <div className="gm-actions">
            {app.stage === "PREPARING" && (
              <Button
                disabled={!canBuildPackage}
                onClick={() => {
                  updateApp(app.id, (a) => ({
                    ...a,
                    packageBuilt: { date: TODAY, by: actor.name },
                  }));
                  setNotice(`Built submission package for ${app.title}.`);
                }}
              >
                <PackageCheck size={16} aria-hidden />
                {strings.application.buildPackage}
              </Button>
            )}
            {(app.stage === "PREPARING" || app.stage === "ANSWERING") && (
              <Button
                kind="primary"
                disabled={app.stage === "PREPARING" && !app.packageBuilt}
                onClick={() => {
                  updateApp(app.id, (a) => ({
                    ...a,
                    stage: "SUBMITTED",
                    funderRequest: undefined,
                    stages: a.stages.map((st) =>
                      st.stage === "SUBMITTED" ? { ...st, date: TODAY } : st,
                    ),
                  }));
                  setNotice(
                    app.role === "PARTNER"
                      ? `Recorded "${app.title}" as Handed to the lead.`
                      : `Recorded submission for "${app.title}".`,
                  );
                }}
              >
                <Send size={16} aria-hidden />
                {app.role === "PARTNER"
                  ? strings.application.recordHandedToLead
                  : strings.application.recordSubmission}
              </Button>
            )}
            {app.stage === "SUBMITTED" && (
              <Button onClick={() => setFunderReqOpen(true)}>
                {strings.application.recordFunderRequest}
              </Button>
            )}
            {(app.stage === "SUBMITTED" || app.stage === "ANSWERING") && (
              <Button onClick={() => setResultOpen(true)}>
                {strings.application.recordResult}
              </Button>
            )}
          </div>
        </Panel>
      </div>
    );
  }

  function renderCompany() {
    const company = activeCompany;

    function updateCompany(updater: (c: CompanyRecord) => CompanyRecord) {
      setState((prev) => ({
        ...prev,
        companies: prev.companies.map((c) =>
          c.id === company.id ? updater(c) : c,
        ),
      }));
    }

    return (
      <div className="gm-stack">
        <div className="gm-between ds-title">
          <div>
            <h1 tabIndex={-1}>{company.name}</h1>
            <p className="gm-note">
              {company.country} · {company.timeZone}
            </p>
          </div>
          <div className="gm-row gm-wrap-row">
            <CompanySizeBadge value={company.size} />
            <Button
              kind="primary"
              onClick={() => {
                setUploadName("");
                setUploadKind("TAX_CERTIFICATE");
                setUploadIssued(TODAY);
                setUploadExpires("");
                setUploadConfidential(true);
                setUploadPersonal(false);
                setConfirmNotConfStep(false);
                setUploadOpen(true);
              }}
            >
              <Upload size={16} aria-hidden />
              {strings.company.uploadFile}
            </Button>
          </div>
        </div>

        <Segment
          label={strings.company.selectCompany}
          items={state.companies.map((c) => c.name)}
          value={company.name}
          change={(name) => {
            const match = state.companies.find((c) => c.name === name);
            if (match) {
              setState((prev) => ({ ...prev, activeCompanyId: match.id }));
            }
          }}
        />

        {/* Company facts */}
        <section className="gm-stack-sm">
          <h2>{strings.company.factsHeading}</h2>
          {company.facts.map((fact) => (
            <Panel
              key={fact.id}
              unconfirmed={!fact.confirmed}
              className="gm-stack-sm"
            >
              <div className="gm-between">
                <h3>{fact.label}</h3>
                <ConfirmationMarker
                  confirmed={fact.confirmed}
                  confirmedBy={fact.confirmedBy}
                  confirmedDate={fact.confirmedDate}
                  maker={fact.maker}
                />
              </div>
              <p className="gm-fact-val">{fact.value}</p>
              <p className="gm-note">
                {fact.source} · {fact.date}
              </p>
              <div className="gm-actions">
                <Button
                  onClick={() => {
                    setFactTarget(fact);
                    setFactValue(fact.value);
                    setFactSource(fact.source);
                  }}
                >
                  <FilePenLine size={15} aria-hidden />
                  {strings.company.correctFact}
                </Button>
                {!fact.confirmed && (
                  <Button
                    kind="primary"
                    onClick={() => {
                      updateCompany((c) => ({
                        ...c,
                        facts: c.facts.map((f) =>
                          f.id === fact.id
                            ? {
                                ...f,
                                confirmed: true,
                                confirmedBy: actor.name,
                                confirmedDate: TODAY,
                              }
                            : f,
                        ),
                      }));
                      setNotice(`Confirmed company fact "${fact.label}".`);
                    }}
                  >
                    {strings.company.confirmFact}
                  </Button>
                )}
              </div>
            </Panel>
          ))}
        </section>

        {/* Evidence files */}
        <Panel className="gm-stack">
          <div className="gm-between">
            <h2>{strings.company.evidenceHeading}</h2>
            <span className="gm-note">{company.evidence.length} files</span>
          </div>
          <div className="gm-stack-sm">
            {company.evidence.map((file) => (
              <article
                key={file.id}
                className={
                  "gm-list-item gm-stack-sm" +
                  (file.expiringSoon ? " gm-unconfirmed" : "")
                }
              >
                <div className="gm-between">
                  <div className="gm-row gm-wrap-row">
                    <EvidenceKindBadge value={file.kind} />
                    <strong>{file.name}</strong>
                  </div>
                  <div className="gm-row gm-wrap-row">
                    {file.expiringSoon && (
                      <span className="gm-badge" data-tone="amber">
                        <Clock3 size={14} aria-hidden />
                        {strings.company.expiringSoon}
                      </span>
                    )}
                    <span
                      className="gm-badge"
                      data-tone={file.confidential ? "blue" : "slate"}
                    >
                      <LockKeyhole size={14} aria-hidden />
                      {file.confidential
                        ? strings.company.confidential
                        : strings.company.notConfidential}
                    </span>
                    {file.personal && (
                      <span className="gm-badge" data-tone="purple">
                        {strings.company.personalData}
                      </span>
                    )}
                  </div>
                </div>
                <p className="gm-note">
                  {strings.company.issuedLabel}: {file.issued} ·{" "}
                  {strings.company.expiresLabel}:{" "}
                  <strong>{file.expires ?? strings.company.noExpiry}</strong> ·
                  Uploaded by {file.uploadedBy} ({file.uploadedDate})
                </p>
              </article>
            ))}
          </div>
        </Panel>

        {/* Signers and Past awards */}
        <div className="gm-grid-two">
          <Panel className="gm-stack-sm">
            <h2>{strings.company.signersHeading}</h2>
            {company.signers.map((sig) => (
              <div key={sig.name} className="gm-list-item gm-stack-sm">
                <strong>{sig.name}</strong>
                <p>{sig.title}</p>
                <p className="gm-note">
                  {sig.scope} · Verified {sig.verifiedDate}
                </p>
              </div>
            ))}
          </Panel>

          <Panel className="gm-stack-sm">
            <h2>{strings.company.awardsHeading}</h2>
            {company.pastAwards.length === 0 ? (
              <p className="gm-note">No past grant awards recorded yet.</p>
            ) : (
              company.pastAwards.map((aw) => (
                <div key={aw.id} className="gm-list-item gm-stack-sm">
                  <div className="gm-between">
                    <strong>{aw.title}</strong>
                    <span className="gm-money">{euros(aw.amount)}</span>
                  </div>
                  <p className="gm-note">
                    {aw.funder} ({aw.year}) · {aw.source} · {aw.date}
                  </p>
                </div>
              ))
            )}
          </Panel>
        </div>
      </div>
    );
  }

  function renderSettings() {
    const deciderCount = state.people.filter((p) => p.mayDecide).length;
    const spendFillWidth =
      state.aiMonthlyLimit <= 0
        ? 100
        : Math.min(
            100,
            Math.round((state.aiSpentThisMonth / state.aiMonthlyLimit) * 100),
          );

    return (
      <div className="gm-stack gm-settings-page">
        <div className="ds-title">
          <h1 tabIndex={-1}>{strings.settings.title}</h1>
        </div>

        {/* People (who may decide) */}
        <Panel className="gm-stack">
          <div>
            <h2>{strings.settings.peopleHeading}</h2>
            <p className="gm-note">{strings.settings.peopleNote}</p>
          </div>
          {state.people.map((person) => {
            const isLastDecider = person.mayDecide && deciderCount === 1;
            return (
              <div key={person.id} className="gm-between gm-list-item">
                <div>
                  <strong>{person.name}</strong>
                  <p className="gm-note">{person.title}</p>
                </div>
                <label className="gm-check">
                  <input
                    type="checkbox"
                    checked={person.mayDecide}
                    disabled={isLastDecider}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setState((prev) => ({
                        ...prev,
                        people: prev.people.map((p) =>
                          p.id === person.id ? { ...p, mayDecide: next } : p,
                        ),
                      }));
                      setNotice(
                        `${person.name}: ${next ? strings.settings.mayDecide : strings.settings.preparesOnly}.`,
                      );
                    }}
                  />
                  {person.mayDecide
                    ? strings.settings.mayDecide
                    : strings.settings.preparesOnly}
                </label>
              </div>
            );
          })}
        </Panel>

        {/* Approved Knowledge Vault topics */}
        <Panel className="gm-stack">
          <div>
            <h2>{strings.settings.vaultHeading}</h2>
            <p className="gm-note">{strings.settings.vaultNote}</p>
          </div>
          {state.vaultTopics.map((topic) => (
            <div key={topic.id} className="gm-between gm-list-item">
              <label className="gm-check">
                <input
                  type="checkbox"
                  checked={topic.approved}
                  onChange={(e) => {
                    const approved = e.target.checked;
                    setState((prev) => ({
                      ...prev,
                      vaultTopics: prev.vaultTopics.map((t) =>
                        t.id === topic.id ? { ...t, approved } : t,
                      ),
                    }));
                  }}
                />
                <span>
                  <strong>{topic.name}</strong>
                </span>
              </label>
              <span
                className="gm-badge"
                data-tone={topic.approved ? "green" : "slate"}
              >
                {topic.approved
                  ? `${topic.notesCount} ${strings.settings.notesOpened}`
                  : `${topic.notesCount} notes closed`}
              </span>
            </div>
          ))}
        </Panel>

        {/* What is kept from AI models */}
        <Panel className="gm-stack">
          <div>
            <h2>{strings.settings.keptFromAiHeading}</h2>
            <p className="gm-note">{strings.settings.keptFromAiNote}</p>
          </div>
          {state.keptFromAi.map((rule) => (
            <label key={rule.id} className="gm-check gm-list-item">
              <input
                type="checkbox"
                checked={rule.enabled}
                disabled={rule.locked}
                onChange={(e) => {
                  const enabled = e.target.checked;
                  setState((prev) => ({
                    ...prev,
                    keptFromAi: prev.keptFromAi.map((k) =>
                      k.id === rule.id ? { ...k, enabled } : k,
                    ),
                  }));
                }}
              />
              <span>{rule.label}</span>
            </label>
          ))}
        </Panel>

        {/* Sources we watch */}
        <Panel className="gm-stack">
          <div>
            <h2>{strings.settings.sourcesHeading}</h2>
            <p className="gm-note">{strings.settings.sourcesNote}</p>
          </div>
          {state.sources.map((src) => (
            <div key={src.id} className="gm-list-item gm-stack-sm">
              <div className="gm-between">
                <label className="gm-check">
                  <input
                    type="checkbox"
                    checked={src.enabled}
                    onChange={(e) => {
                      const enabled = e.target.checked;
                      setState((prev) => ({
                        ...prev,
                        sources: prev.sources.map((s) =>
                          s.id === src.id ? { ...s, enabled } : s,
                        ),
                      }));
                    }}
                  />
                  <strong>{src.name}</strong>
                </label>
                {src.problem ? (
                  <SourceProblemBadge value={src.problem} />
                ) : (
                  <span className="gm-badge" data-tone="green">
                    <CheckCircle2 size={14} aria-hidden />
                    Working
                  </span>
                )}
              </div>
              <p className="gm-note">
                {src.url} · {strings.now.lastWorked}: {src.lastWorked}
                {src.problemDetail ? ` · ${src.problemDetail}` : ""}
              </p>
            </div>
          ))}
        </Panel>

        {/* AI spending against monthly limit (starts at 100 EUR, no percentages!) */}
        <Panel className="gm-stack">
          <div>
            <h2>{strings.settings.aiSpendHeading}</h2>
            <p className="gm-note">{strings.settings.aiSpendNote}</p>
          </div>
          <div className="gm-between">
            <span>{strings.settings.spentThisMonth}</span>
            <strong className="gm-money">
              {euros(state.aiSpentThisMonth)} of {euros(state.aiMonthlyLimit)}
            </strong>
          </div>
          <div
            className="gm-meter"
            role="meter"
            aria-label="Monthly AI spending in euros"
            aria-valuemin={0}
            aria-valuemax={state.aiMonthlyLimit}
            aria-valuenow={state.aiSpentThisMonth}
          >
            <div
              className="gm-meter-fill"
              data-limit={aiLimitReached ? "reached" : "ok"}
              style={{ width: `${spendFillWidth}%` }}
            />
          </div>
          <div className="gm-row gm-wrap-row">
            <label style={{ flex: "1 1 200px" }}>
              {strings.settings.monthlyLimitLabel}
              <input
                inputMode="numeric"
                value={limitInput}
                onChange={(e) => setLimitInput(e.target.value)}
              />
            </label>
            <Button
              kind="primary"
              disabled={!/^\d+$/.test(limitInput) || Number(limitInput) < 0}
              onClick={() => {
                const nextLimit = Number(limitInput);
                setState((prev) => ({ ...prev, aiMonthlyLimit: nextLimit }));
                setNotice(
                  `Updated monthly AI spending limit to ${euros(nextLimit)}.`,
                );
              }}
            >
              {strings.settings.saveLimit}
            </Button>
          </div>
        </Panel>
      </div>
    );
  }

  return (
    <>
      <GrantShell
        {...preview}
        page={page}
        navigate={navigate}
        counts={counts}
        companyName={activeCompany.name}
        actor={actor.name}
        actorRole={
          actor.mayDecide
            ? `${actor.title} · ${strings.settings.mayDecide}`
            : `${actor.title} · ${strings.settings.preparesOnly}`
        }
        initials={actor.initials}
        onAddCall={() => setAddCallOpen(true)}
      >
        <section className="ds-content">
          {notice && (
            <div
              role="status"
              className="gm-callout gm-notice-bar"
              data-tone="blue"
            >
              <CheckCircle2 size={17} aria-hidden />
              <div className="gm-callout-body">{notice}</div>
            </div>
          )}
          {page === "Now" && renderNow()}
          {page === "Calls" && renderCall()}
          {page === "Applications" && renderApplication()}
          {page === "Company" && renderCompany()}
          {page === "Settings" && renderSettings()}
        </section>
      </GrantShell>

      {/* Dialog: Add call by link or file */}
      {addCallOpen && (
        <Dialog
          title={strings.now.addCallTitle}
          close={() => setAddCallOpen(false)}
        >
          <div className="gm-stack">
            <label>
              {strings.now.addCallByLink}
              <input
                type="url"
                value={newCallLink}
                placeholder="https://funder.example/calls/2027-pilot"
                onChange={(e) => setNewCallLink(e.target.value)}
              />
            </label>
            <label>
              {strings.now.addCallByFile}
              <input
                type="text"
                value={newCallFile}
                placeholder="e.g. Call-Guide-2027.pdf"
                onChange={(e) => setNewCallFile(e.target.value)}
              />
            </label>
            <p className="gm-note">
              Imported calls start as unconfirmed readings until a person checks
              the quoted conditions, deadline and AI rule.
            </p>
            <div className="gm-actions">
              <Button onClick={() => setAddCallOpen(false)}>
                {strings.common.cancel}
              </Button>
              <Button
                kind="primary"
                disabled={!newCallLink.trim() && !newCallFile.trim()}
                onClick={handleAddCall}
              >
                {strings.now.addCallSubmit}
              </Button>
            </div>
          </div>
        </Dialog>
      )}

      {/* Dialog: Turn down suggestion (requires reason) */}
      {turnDownTarget && (
        <Dialog
          title={strings.now.turnDownTitle}
          close={() => setTurnDownTarget(null)}
        >
          <div className="gm-stack">
            <p>
              <strong>{turnDownTarget.title}</strong> ({turnDownTarget.funder})
            </p>
            <label>
              {strings.now.turnDownPrompt}
              <textarea
                rows={3}
                value={turnDownReason}
                placeholder="e.g. Own share exceeds Q1 reserve, or equipment type is out of scope."
                onChange={(e) => setTurnDownReason(e.target.value)}
              />
            </label>
            <p className="gm-note">{strings.common.noUndoNotice}</p>
            <div className="gm-actions">
              <Button onClick={() => setTurnDownTarget(null)}>
                {strings.common.cancel}
              </Button>
              <Button
                kind="primary"
                disabled={!turnDownReason.trim()}
                onClick={() => {
                  const target = turnDownTarget;
                  setState((prev) => ({
                    ...prev,
                    suggestions: prev.suggestions.map((s) =>
                      s.id === target.id
                        ? { ...s, turnedDownReason: turnDownReason.trim() }
                        : s,
                    ),
                  }));
                  setTurnDownTarget(null);
                  setNotice(
                    `Turned down "${target.title}" with recorded reason.`,
                  );
                }}
              >
                {strings.now.turnDownAction}
              </Button>
            </div>
          </div>
        </Dialog>
      )}

      {/* Dialog: Explain missed grant (requires reason) */}
      {missedTarget && (
        <Dialog
          title={strings.now.explainMissedTitle}
          close={() => setMissedTarget(null)}
        >
          <div className="gm-stack">
            <p>
              <strong>{missedTarget.title}</strong> · Closed{" "}
              {missedTarget.closedDate}
            </p>
            <label>
              {strings.now.explainMissedPrompt}
              <textarea
                rows={3}
                value={missedReason}
                placeholder="e.g. Waiting for renewed tax certificate; started too late."
                onChange={(e) => setMissedReason(e.target.value)}
              />
            </label>
            <div className="gm-actions">
              <Button onClick={() => setMissedTarget(null)}>
                {strings.common.cancel}
              </Button>
              <Button
                kind="primary"
                disabled={!missedReason.trim()}
                onClick={() => {
                  const target = missedTarget;
                  setState((prev) => ({
                    ...prev,
                    missedGrants: prev.missedGrants.map((m) =>
                      m.id === target.id
                        ? { ...m, explanation: missedReason.trim() }
                        : m,
                    ),
                  }));
                  setMissedTarget(null);
                  setNotice(
                    `Recorded explanation for missed grant "${target.title}".`,
                  );
                }}
              >
                {strings.now.explainMissedAction}
              </Button>
            </div>
          </div>
        </Dialog>
      )}

      {/* Dialog: Correct call reading */}
      {editReadingOpen && (
        <Dialog
          title={strings.call.editReadingTitle}
          close={() => setEditReadingOpen(false)}
        >
          <div className="gm-stack">
            <label>
              {strings.call.editReadingSummary}
              <textarea
                rows={3}
                value={editSummary}
                onChange={(e) => setEditSummary(e.target.value)}
              />
            </label>
            <div className="gm-grid-two">
              <label>
                {strings.call.editReadingOwnShare}
                <input
                  inputMode="numeric"
                  value={editOwnShare}
                  onChange={(e) => setEditOwnShare(e.target.value)}
                />
              </label>
              <label>
                {strings.call.editReadingTotalCost}
                <input
                  inputMode="numeric"
                  value={editTotalCost}
                  onChange={(e) => setEditTotalCost(e.target.value)}
                />
              </label>
            </div>
            <div className="gm-actions">
              <Button onClick={() => setEditReadingOpen(false)}>
                {strings.common.cancel}
              </Button>
              <Button
                kind="primary"
                disabled={
                  !editSummary.trim() ||
                  !/^\d+$/.test(editOwnShare) ||
                  !/^\d+$/.test(editTotalCost)
                }
                onClick={() => {
                  updateCall(selectedCall.id, (c) => ({
                    ...c,
                    summary: editSummary.trim(),
                    ownShare: Number(editOwnShare),
                    totalCost: Number(editTotalCost),
                    readingConfirmed: true,
                    readingConfirmedBy: actor.name,
                    readingConfirmedDate: TODAY,
                  }));
                  setEditReadingOpen(false);
                  setNotice(
                    `Corrected and confirmed reading for ${selectedCall.title}.`,
                  );
                }}
              >
                {strings.common.save}
              </Button>
            </div>
          </div>
        </Dialog>
      )}

      {/* Dialog: Record funder request */}
      {funderReqOpen && (
        <Dialog
          title={strings.application.recordFunderRequest}
          close={() => setFunderReqOpen(false)}
        >
          <div className="gm-stack">
            <label>
              {strings.application.funderRequestPrompt}
              <textarea
                rows={3}
                value={funderReqText}
                placeholder="Describe what the funder asked for…"
                onChange={(e) => setFunderReqText(e.target.value)}
              />
            </label>
            <label>
              {strings.application.funderRequestDeadline}
              <input
                value={funderReqDue}
                onChange={(e) => setFunderReqDue(e.target.value)}
              />
            </label>
            <div className="gm-actions">
              <Button onClick={() => setFunderReqOpen(false)}>
                {strings.common.cancel}
              </Button>
              <Button
                kind="primary"
                disabled={!funderReqText.trim()}
                onClick={() => {
                  updateApp(selectedApp.id, (a) => ({
                    ...a,
                    stage: "ANSWERING",
                    stages: a.stages.map((st) =>
                      st.stage === "ANSWERING" ? { ...st, date: TODAY } : st,
                    ),
                    funderRequest: {
                      summary: funderReqText.trim(),
                      receivedDate: TODAY,
                      deadline: {
                        kind: "dated",
                        funderTime: funderReqDue,
                        ourTime: `${funderReqDue} (check offset)`,
                        daysLeft: 12,
                      },
                    },
                  }));
                  setFunderReqText("");
                  setFunderReqOpen(false);
                  setNotice(`Recorded funder request on ${selectedApp.title}.`);
                }}
              >
                {strings.common.save}
              </Button>
            </div>
          </div>
        </Dialog>
      )}

      {/* Dialog: Record result */}
      {resultOpen && (
        <Dialog
          title={strings.application.recordResult}
          close={() => setResultOpen(false)}
        >
          <div className="gm-stack">
            <label>
              {strings.application.resultOutcomeLabel}
              <select
                value={resultOutcome}
                onChange={(e) =>
                  setResultOutcome(e.target.value as "funded" | "not_funded")
                }
              >
                <option value="funded">
                  {strings.application.resultFunded}
                </option>
                <option value="not_funded">
                  {strings.application.resultNotFunded}
                </option>
              </select>
            </label>
            {resultOutcome === "funded" && (
              <label>
                {strings.application.resultAmountLabel}
                <input
                  inputMode="numeric"
                  value={resultAmount}
                  onChange={(e) => setResultAmount(e.target.value)}
                />
              </label>
            )}
            <p className="gm-note">{strings.common.noUndoNotice}</p>
            <div className="gm-actions">
              <Button onClick={() => setResultOpen(false)}>
                {strings.common.cancel}
              </Button>
              <Button
                kind="primary"
                onClick={() => {
                  updateApp(selectedApp.id, (a) => ({
                    ...a,
                    stage: "DECIDED",
                    decisionOutcome: resultOutcome,
                    awardedAmount:
                      resultOutcome === "funded"
                        ? Number(resultAmount) || 0
                        : undefined,
                    stages: a.stages.map((st) =>
                      st.stage === "DECIDED" ? { ...st, date: TODAY } : st,
                    ),
                  }));
                  setResultOpen(false);
                  setNotice(
                    `Recorded final decision for ${selectedApp.title}.`,
                  );
                }}
              >
                {strings.common.save}
              </Button>
            </div>
          </div>
        </Dialog>
      )}

      {/* Dialog: Correct company fact */}
      {factTarget && (
        <Dialog
          title={strings.company.correctFactTitle}
          close={() => setFactTarget(null)}
        >
          <div className="gm-stack">
            <p>
              <strong>{factTarget.label}</strong>
            </p>
            <label>
              {strings.company.factValueLabel}
              <input
                value={factValue}
                onChange={(e) => setFactValue(e.target.value)}
              />
            </label>
            <label>
              {strings.company.factSourceLabel}
              <input
                value={factSource}
                onChange={(e) => setFactSource(e.target.value)}
              />
            </label>
            <div className="gm-actions">
              <Button onClick={() => setFactTarget(null)}>
                {strings.common.cancel}
              </Button>
              <Button
                kind="primary"
                disabled={!factValue.trim() || !factSource.trim()}
                onClick={() => {
                  const target = factTarget;
                  setState((prev) => ({
                    ...prev,
                    companies: prev.companies.map((co) =>
                      co.id === activeCompany.id
                        ? {
                            ...co,
                            facts: co.facts.map((f) =>
                              f.id === target.id
                                ? {
                                    ...f,
                                    value: factValue.trim(),
                                    source: factSource.trim(),
                                    date: TODAY,
                                    maker: "PERSON",
                                    confirmed: true,
                                    confirmedBy: actor.name,
                                    confirmedDate: TODAY,
                                  }
                                : f,
                            ),
                          }
                        : co,
                    ),
                  }));
                  setFactTarget(null);
                  setNotice(`Updated and confirmed "${target.label}".`);
                }}
              >
                {strings.common.save}
              </Button>
            </div>
          </div>
        </Dialog>
      )}

      {/* Dialog: Upload evidence file (asks explicitly before accepting "Not confidential") */}
      {uploadOpen && (
        <Dialog
          title={
            confirmNotConfStep
              ? strings.company.notConfidentialConfirmTitle
              : strings.company.uploadDialogTitle
          }
          close={() => setUploadOpen(false)}
        >
          {confirmNotConfStep ? (
            <div className="gm-stack">
              <Callout
                tone="amber"
                icon={<TriangleAlert size={18} aria-hidden />}
                title={strings.company.notConfidentialConfirmTitle}
              >
                {strings.company.notConfidentialConfirmBody}
              </Callout>
              <p className="gm-note">
                File: <strong>{uploadName || "New evidence file"}</strong>
              </p>
              <div className="gm-actions">
                <Button
                  onClick={() => {
                    setUploadConfidential(true);
                    setConfirmNotConfStep(false);
                  }}
                >
                  {strings.company.notConfidentialKeep}
                </Button>
                <Button
                  kind="primary"
                  onClick={() => {
                    setUploadConfidential(false);
                    setConfirmNotConfStep(false);
                  }}
                >
                  {strings.company.notConfidentialAccept}
                </Button>
              </div>
            </div>
          ) : (
            <div className="gm-stack">
              <label>
                {strings.company.fileNameLabel}
                <input
                  value={uploadName}
                  placeholder="e.g. Linden-Tax-Clearance-2027.pdf"
                  onChange={(e) => setUploadName(e.target.value)}
                />
              </label>
              <label>
                {strings.company.evidenceKindLabel}
                <select
                  value={uploadKind}
                  onChange={(e) =>
                    setUploadKind(e.target.value as EvidenceKind)
                  }
                >
                  {(Object.keys(evidenceKinds) as EvidenceKind[]).map((k) => (
                    <option key={k} value={k}>
                      {evidenceKinds[k][0]}
                    </option>
                  ))}
                </select>
              </label>
              <div className="gm-grid-two">
                <label>
                  {strings.company.issueDateLabel}
                  <input
                    value={uploadIssued}
                    onChange={(e) => setUploadIssued(e.target.value)}
                  />
                </label>
                <label>
                  {strings.company.expiryDateLabel}
                  <input
                    value={uploadExpires}
                    placeholder="e.g. 29 Mar 2027"
                    onChange={(e) => setUploadExpires(e.target.value)}
                  />
                </label>
              </div>
              <fieldset className="gm-fieldset">
                <legend>{strings.company.confidentialityLabel}</legend>
                <label className="gm-check">
                  <input
                    type="radio"
                    name="confidentiality"
                    checked={uploadConfidential}
                    onChange={() => setUploadConfidential(true)}
                  />
                  {strings.company.confidentialOption}
                </label>
                <label className="gm-check">
                  <input
                    type="radio"
                    name="confidentiality"
                    checked={!uploadConfidential}
                    onChange={() => setConfirmNotConfStep(true)}
                  />
                  {strings.company.notConfidentialOption}
                </label>
              </fieldset>
              <label className="gm-check">
                <input
                  type="checkbox"
                  checked={uploadPersonal}
                  onChange={(e) => setUploadPersonal(e.target.checked)}
                />
                {strings.company.personalCheckLabel}
              </label>
              <div className="gm-actions">
                <Button onClick={() => setUploadOpen(false)}>
                  {strings.common.cancel}
                </Button>
                <Button
                  kind="primary"
                  disabled={!uploadName.trim() || !uploadIssued.trim()}
                  onClick={() => {
                    const created: EvidenceFile = {
                      id: "ev-" + Date.now(),
                      name: uploadName.trim(),
                      kind: uploadKind,
                      issued: uploadIssued.trim(),
                      expires: uploadExpires.trim() || undefined,
                      confidential: uploadConfidential,
                      personal: uploadPersonal,
                      uploadedBy: actor.name,
                      uploadedDate: TODAY,
                    };
                    setState((prev) => ({
                      ...prev,
                      companies: prev.companies.map((co) =>
                        co.id === activeCompany.id
                          ? { ...co, evidence: [created, ...co.evidence] }
                          : co,
                      ),
                    }));
                    setUploadOpen(false);
                    setNotice(
                      `Uploaded ${created.name} (${created.confidential ? "Confidential" : "Not confidential"}).`,
                    );
                  }}
                >
                  {strings.company.uploadFile}
                </Button>
              </div>
            </div>
          )}
        </Dialog>
      )}
    </>
  );
}
