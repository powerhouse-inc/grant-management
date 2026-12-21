import { createRoot } from "react-dom/client";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Bot,
  Building2,
  Check,
  CheckCircle2,
  CircleAlert,
  Clock3,
  Compass,
  Copy,
  FileText,
  FolderKanban,
  LockKeyhole,
  Monitor,
  Moon,
  RotateCcw,
  Send,
  Settings,
  ShieldAlert,
  ShieldOff,
  Sun,
  TriangleAlert,
  UserCheck,
  UserRound,
  WifiOff,
  Zap,
} from "lucide-react";
import { createInitialState, Screens } from "./screens.js";
import {
  AiRuleBadge,
  AiRuleBanner,
  ApplicationRowCard,
  Badge,
  Button,
  Callout,
  CallStatusBadge,
  CompanySizeBadge,
  ConditionOutcomeBadge,
  ConditionRow,
  ConfirmationMarker,
  DeadlineDisplay,
  Dialog,
  EvidenceKindBadge,
  FindingCard,
  FindingStateBadge,
  MakerBadge,
  Panel,
  RequirementKindBadge,
  RoleBadge,
  RowStateBadge,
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
  FindingItem,
} from "./components.js";
import { strings } from "./strings.js";
import {
  aiRules,
  applicationStages,
  callStatuses,
  companySizes,
  conditionOutcomes,
  evidenceKinds,
  findingBlocking,
  findingStates,
  makers,
  requirementKinds,
  roles,
  rowStates,
  sourceProblems,
} from "./vocabulary.js";
import type {
  AiRule,
  ApplicationStage,
  CallStatus,
  CompanySize,
  ConditionOutcome,
  EvidenceKind,
  FindingState,
  Maker,
  RequirementKind,
  Role,
  RowState,
  SourceProblem,
} from "./vocabulary.js";

const pages = strings.showcase.pages;
type ShowcasePage = (typeof pages)[number];

const modes = [
  ["System", Monitor],
  ["Light", Sun],
  ["Dark", Moon],
] as const;
type ThemeMode = (typeof modes)[number][0];

const palettes = [
  [
    "Interface",
    "canvas surface rail soft unconfirmed unconfirmed-muted unconfirmed-tag unconfirmed-tag-ink text muted line field primary on-primary hover link selected ring",
  ],
  [
    "Status and meaning",
    "slate slate-bg blue blue-bg amber amber-bg green green-bg red red-bg purple-ink purple-bg",
  ],
  ["Accents", "brand progress success warning destructive purple"],
] as const;

function Palette({ theme }: { theme: "light" | "dark" }) {
  const ref = useRef<HTMLElement>(null);
  const [colors, setColors] = useState<Record<string, string>>({});
  const [copied, setCopied] = useState("");

  useEffect(() => {
    const style = getComputedStyle(ref.current!);
    setColors(
      Object.fromEntries(
        palettes.flatMap(([, keys]) =>
          keys.split(" ").map((key) => [
            key,
            style
              .getPropertyValue("--gm-" + key)
              .trim()
              .toUpperCase(),
          ]),
        ),
      ),
    );
  }, []);

  async function copy(key: string) {
    const hex = colors[key];
    if (!hex) return;
    try {
      await navigator.clipboard.writeText(hex);
      setCopied(key);
      setTimeout(() => setCopied(""), 1600);
    } catch {
      window.prompt("Copy hex value", hex);
    }
  }

  return (
    <section
      ref={ref}
      data-theme={theme}
      className="gm-panel ds-palette gm-stack"
    >
      <h2>{theme === "light" ? "Light" : "Dark"}</h2>
      {palettes.map(([title, keys]) => (
        <div key={title}>
          <h3>{title}</h3>
          <div className="ds-swatches">
            {keys.split(" ").map((key) => (
              <button
                type="button"
                key={key}
                title={"Copy " + (colors[key] ?? "")}
                onClick={() => void copy(key)}
              >
                <i style={{ background: "var(--gm-" + key + ")" }} />
                <span>
                  --gm-{key}
                  <code>{colors[key]}</code>
                </span>
                {copied === key ? <Check /> : <Copy />}
              </button>
            ))}
          </div>
        </div>
      ))}
      <span className="sr" role="status">
        {copied && "Copied " + colors[copied]}
      </span>
    </section>
  );
}

const typeScale = [
  ["display", 32, "€72,000"],
  ["heading", 28, "Coastal Microgrid Resilience Pilot"],
  ["title", 20, "Items we must send"],
  ["lead", 16, "Can we win this, as this company?"],
  ["body", 14, "Check the quoted words and dates before deciding."],
  ["small", 13, "Funder time: 18 Jan 2027, 17:00 CET (Brussels)"],
  ["caption", 12, "Seen 02 Dec 2026 · Page 14"],
] as const;

function Foundations() {
  return (
    <div className="ds-doc gm-stack">
      <h1>Foundations</h1>
      <p>
        Grant Management pairs Connect&rsquo;s neutral surfaces with clear
        status colors and a distinct warm surface for unconfirmed values. Select
        any swatch to copy its hex value.
      </p>
      <div className="ds-two">
        <Palette theme="light" />
        <Palette theme="dark" />
      </div>

      <div className="gm-panel gm-stack">
        <h2>Inter Variable</h2>
        {typeScale.map(([token, px, sample], i) => (
          <div key={token} className="gm-between ds-sample">
            <span
              className={i === 0 ? "gm-money" : undefined}
              style={{
                fontSize: "var(--gm-" + token + ")",
                fontWeight: i < 3 ? 640 : 450,
              }}
            >
              {sample}
            </span>
            <code>
              --gm-{token} · {px} px
            </code>
          </div>
        ))}
        <p className="gm-note">
          Use tabular figures for euro amounts, dates and item numbers. Always
          show both the funder&rsquo;s time zone and our time zone.
        </p>
      </div>

      <div className="ds-two">
        <div className="gm-panel gm-stack">
          <h2>Spacing</h2>
          {[1, 2, 3, 4, 5, 6, 8, 10, 12].map((i) => (
            <div key={i} className="gm-row">
              <code>--gm-{i}</code>
              <i className="ds-size" style={{ width: 4 * i }} />
              <span className="gm-note">{4 * i} px</span>
            </div>
          ))}
        </div>
        <div className="gm-panel gm-stack">
          <h2>Shape, touch and motion</h2>
          <p className="gm-note">
            Confirmed items sit on a clean surface. The card that holds
            something to check is a plain yellow sheet with a solid label, so
            the difference is clear without reading every card.
          </p>
          {(
            [
              ["radius-sm", "Inline tag or number", 6],
              ["radius", "Control or card", 10],
              ["radius-lg", "Panel or dialog", 16],
            ] as const
          ).map(([token, label, px]) => (
            <div
              key={token}
              className="ds-shape"
              style={{ borderRadius: "var(--gm-" + token + ")" }}
            >
              {label} · <code>--gm-{token}</code> ({px} px)
            </div>
          ))}
          <p className="gm-note">
            Controls respond in 140 ms and dialogs open in 200 ms. Reduced
            motion sets both to 0 ms. Touch devices and screens at 600 px or
            below raise controls to 44 px.
          </p>
        </div>
      </div>

      <div className="gm-panel gm-stack">
        <h2>Grant Management mark</h2>
        <div className="gm-row">
          <img
            src="app-icon.svg"
            width="56"
            height="56"
            alt="Grant Management mark"
          />
          <div>
            <strong>{strings.appName}</strong>
            <p className="gm-note">
              512 &times; 512 tile with 68-unit corners on emerald green
              (#1EA070 to #0F6148), a white application page and a gold check
              seal (#FFD25C).
            </p>
          </div>
        </div>
        <div>
          <a download href="app-icon.svg">
            Download SVG
          </a>
        </div>
      </div>
    </div>
  );
}

const sampleCitation: Citation = {
  kind: "Call Guide PDF",
  page: "14",
  quote:
    "Applicants may use AI writing aids, provided every AI-assisted section is disclosed in Annex D.",
  dateSeen: "02 Dec 2026",
  maker: "MODEL",
};

const initialCondition: ConditionItem = {
  number: 2,
  title: "Written confirmation from one municipal test site",
  outcome: "NOT_KNOWN",
  confirmed: false,
  proof:
    "Setúbal port workshop gave verbal interest; no signed letter is on file yet.",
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
};

const initialAskedRow: AppRequirementRow = {
  id: "kit-asked",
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
      "Which coastal substation will host the 6-month trial, and who signs the access permit?",
    citation: {
      kind: "Call Guide PDF",
      page: "16",
      quote:
        "Name the physical trial site and the utility or port officer authorized to grant installation access.",
      dateSeen: "02 Dec 2026",
      maker: "MODEL",
    },
  },
};

const initialAiDraftRow: AppRequirementRow = {
  id: "kit-ai-draft",
  title: "Grid fault isolation method",
  kind: "ANSWER",
  state: "DRAFTED",
  maker: "MODEL",
  source: "Drafted from Grid hardware notes (3 notes)",
  date: "15 Dec 2026",
  content:
    "Each sealed unit checks phase impedance every 20 ms and isolates corroded branches before inverter trips occur.",
};

const initialOpenRow: AppRequirementRow = {
  id: "kit-open",
  title: "Valid tax clearance certificate",
  kind: "DOCUMENT",
  state: "OPEN",
  maker: "PERSON",
  source: "Company evidence",
  date: "15 Dec 2026",
  content:
    "Attach renewed Portuguese tax clearance certificate before closing.",
};

const initialConfirmedRow: AppRequirementRow = {
  id: "kit-confirmed",
  title: "Work package budget table",
  kind: "BUDGET",
  state: "CONFIRMED",
  maker: "CODE",
  source: "Substation-Lab-Quote-2026.pdf",
  date: "12 Dec 2026",
  confirmedBy: "Tomasz Kowalski",
  confirmedDate: "13 Dec 2026",
  content: "Total €240,000 · Funder share €168,000 · Own share €72,000.",
};

const initialNotNeededRow: AppRequirementRow = {
  id: "kit-not-needed",
  title: "Consortium agreement",
  kind: "DOCUMENT",
  state: "NOT_NEEDED",
  maker: "CODE",
  source: "Role set to Alone",
  date: "06 Dec 2026",
  content: "Not required when applying alone.",
};

const initialFinding: FindingItem = {
  id: "kit-finding",
  title: "Travel budget exceeds the €8,000 cap",
  detail:
    "Budget lists €9,400 for site travel, which is €1,400 over the call limit.",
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
};

function Kit({ theme }: { theme: "light" | "dark" }) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [ruleTab, setRuleTab] = useState<string>("BANNED");
  const [rowTab, setRowTab] = useState<string>("Question");
  const [condition, setCondition] = useState<ConditionItem>(initialCondition);
  const [askedRow, setAskedRow] = useState<AppRequirementRow>(initialAskedRow);
  const [aiRow, setAiRow] = useState<AppRequirementRow>(initialAiDraftRow);
  const [openRow, setOpenRow] = useState<AppRequirementRow>(initialOpenRow);
  const [finding, setFinding] = useState<FindingItem>(initialFinding);

  const selectedRule = ruleTab as AiRule;
  const activeRow =
    rowTab === "Question"
      ? askedRow
      : rowTab === "AI draft"
        ? aiRow
        : rowTab === "To do"
          ? openRow
          : rowTab === "Confirmed"
            ? initialConfirmedRow
            : initialNotNeededRow;

  return (
    <section className="gm-panel gm-stack ds-kit" data-theme={theme}>
      <h2>{theme === "light" ? "Light" : "Dark"}</h2>

      <h3>Buttons and Dialog</h3>
      <div className="gm-row gm-wrap-row">
        <Button kind="primary" onClick={() => setDialogOpen(true)}>
          <Send size={15} aria-hidden />
          Primary dialog
        </Button>
        <Button kind="secondary">Secondary</Button>
        <Button kind="quiet">Quiet</Button>
        <Button kind="danger">Danger</Button>
        <Button disabled>Disabled</Button>
      </div>

      <h3>Panel and ConfirmationMarker</h3>
      <div className="gm-stack-sm">
        <Panel className="gm-stack-sm">
          <div className="gm-between">
            <strong>Confirmed panel</strong>
            <ConfirmationMarker
              confirmed
              confirmedBy="Tomasz Kowalski"
              confirmedDate="13 Dec 2026"
              maker="PERSON"
            />
          </div>
          <p className="gm-note">
            Solid border on the default surface means a person confirmed it.
          </p>
        </Panel>
        <Panel unconfirmed className="gm-stack-sm">
          <div className="gm-between">
            <strong>Unconfirmed panel</strong>
            <ConfirmationMarker
              confirmed={false}
              maker="MODEL"
              editedBy="Marta Silva"
              editedDate="16 Dec 2026"
            />
          </div>
          <p className="gm-note">
            Dashed warm frame marks unconfirmed items. AI text stays marked as
            AI after a person edits it.
          </p>
        </Panel>
      </div>

      <h3>SourceCitation</h3>
      <SourceCitation citation={sampleCitation} />

      <h3>DeadlineDisplay</h3>
      <div className="gm-stack-sm">
        <DeadlineDisplay
          deadline={{
            kind: "dated",
            funderTime: "18 Jan 2027, 17:00 CET (Brussels)",
            ourTime: "18 Jan 2027, 16:00 WET (Lisbon)",
            daysLeft: 32,
          }}
        />
        <DeadlineDisplay
          deadline={{
            kind: "no_time",
            dateOnly: "05 Jan 2027",
            funderZone: "EET (Helsinki)",
            ourZone: "WET (Lisbon)",
            daysLeft: 10,
          }}
        />
        <DeadlineDisplay
          deadline={{
            kind: "dated",
            funderTime: "14 Dec 2026, 17:00 CET (Brussels)",
            ourTime: "14 Dec 2026, 16:00 WET (Lisbon)",
            daysLeft: -3,
          }}
          compact
        />
        <DeadlineDisplay deadline={{ kind: "no_deadline" }} />
      </div>

      <h3>StageTracker</h3>
      <StageTracker
        current="SUBMITTED"
        role="PARTNER"
        steps={[
          { stage: "CONSIDERING", date: "20 Nov 2026" },
          { stage: "PREPARING", date: "25 Nov 2026" },
          { stage: "SUBMITTED", date: "11 Dec 2026" },
          { stage: "ANSWERING" },
          { stage: "DECIDED" },
        ]}
      />

      <h3>AiRuleBanner and Segment</h3>
      <Segment
        label={theme + " AI rule selector"}
        items={["BANNED", "DISCLOSE", "ALLOWED", "NOT_STATED"]}
        value={ruleTab}
        change={setRuleTab}
      />
      <AiRuleBanner
        rule={selectedRule}
        citation={selectedRule === "NOT_STATED" ? undefined : sampleCitation}
      />

      <h3>ConditionRow</h3>
      <ConditionRow
        item={condition}
        onJudge={(outcome) =>
          setCondition((prev) => ({
            ...prev,
            outcome,
            confirmed: true,
            confirmedBy: "Tomasz Kowalski",
            confirmedDate: "17 Dec 2026",
            maker: "PERSON",
          }))
        }
      />

      <h3>ApplicationRowCard</h3>
      <Segment
        label={theme + " row state selector"}
        items={["Question", "AI draft", "To do", "Confirmed", "Not needed"]}
        value={rowTab}
        change={setRowTab}
      />
      <ApplicationRowCard
        row={activeRow}
        aiRule={selectedRule}
        onAnswer={
          rowTab === "Question"
            ? (answer) =>
                setAskedRow((prev) => ({
                  ...prev,
                  state: "DRAFTED",
                  maker: "PERSON",
                  content: answer,
                  question: undefined,
                }))
            : undefined
        }
        onEdit={
          rowTab === "AI draft"
            ? (next) =>
                setAiRow((prev) => ({
                  ...prev,
                  content: next,
                  state: "DRAFTED",
                  maker: "MODEL",
                  editedBy: "Marta Silva",
                  editedDate: "17 Dec 2026",
                }))
            : rowTab === "To do"
              ? (next) =>
                  setOpenRow((prev) => ({
                    ...prev,
                    content: next,
                    state: "DRAFTED",
                    maker: "PERSON",
                  }))
              : undefined
        }
        onDraftAi={
          rowTab === "To do"
            ? () =>
                setOpenRow((prev) => ({
                  ...prev,
                  state: "DRAFTED",
                  maker: "MODEL",
                  content:
                    "Unconfirmed draft created from company records. Confirm before packaging.",
                }))
            : undefined
        }
        onConfirm={
          rowTab === "AI draft"
            ? () =>
                setAiRow((prev) => ({
                  ...prev,
                  state: "CONFIRMED",
                  confirmedBy: "Tomasz Kowalski",
                  confirmedDate: "17 Dec 2026",
                }))
            : rowTab === "To do"
              ? () =>
                  setOpenRow((prev) => ({
                    ...prev,
                    state: "CONFIRMED",
                    confirmedBy: "Tomasz Kowalski",
                    confirmedDate: "17 Dec 2026",
                  }))
              : undefined
        }
      />

      <h3>FindingCard</h3>
      <FindingCard
        finding={finding}
        onFix={() => setFinding((prev) => ({ ...prev, state: "FIXED" }))}
        onDismiss={(reason) =>
          setFinding((prev) => ({
            ...prev,
            state: "DISMISSED",
            dismissReason: reason,
          }))
        }
      />
      {finding.state !== "OPEN" && (
        <div>
          <Button kind="quiet" onClick={() => setFinding(initialFinding)}>
            Restore open finding
          </Button>
        </div>
      )}

      <h3>Callout</h3>
      <div className="gm-stack-sm">
        <Callout tone="slate" icon={<LockKeyhole size={16} aria-hidden />}>
          Confidential files never leave the drive for an AI model.
        </Callout>
        <Callout tone="blue" icon={<CheckCircle2 size={16} aria-hidden />}>
          Notice: confirmed reading for Coastal Microgrid Resilience Pilot.
        </Callout>
        <Callout tone="purple" icon={<ShieldAlert size={16} aria-hidden />}>
          Change undone outside Grant Management. Review and confirm again.
        </Callout>
        <Callout tone="green" icon={<CheckCircle2 size={16} aria-hidden />}>
          All blocking findings are cleared. Package can be built now.
        </Callout>
        <Callout tone="amber" icon={<TriangleAlert size={16} aria-hidden />}>
          Monthly AI spending limit reached. Manual work stays open.
        </Callout>
        <Callout tone="red" icon={<CircleAlert size={16} aria-hidden />}>
          AI banned by funder. Do not paste AI text into any field.
        </Callout>
      </div>

      <h3>Badges and vocabulary</h3>
      <div className="gm-stack-sm ds-badges">
        <div>
          <span className="gm-note">Badge</span>
          <div className="gm-row gm-wrap-row">
            <Badge entry={findingBlocking} />
            <Badge entry={findingBlocking} labelOverride="Unconfirmed rule" />
          </div>
        </div>
        <div>
          <span className="gm-note">StageBadge</span>
          <div className="gm-row gm-wrap-row">
            {(Object.keys(applicationStages) as ApplicationStage[]).map((k) => (
              <StageBadge key={k} value={k} />
            ))}
            <StageBadge value="SUBMITTED" role="PARTNER" />
            <StageBadge value="DECIDED" decision="funded" />
            <StageBadge value="DECIDED" decision="not_funded" />
          </div>
        </div>
        <div>
          <span className="gm-note">RowStateBadge</span>
          <div className="gm-row gm-wrap-row">
            {(Object.keys(rowStates) as RowState[]).map((k) => (
              <RowStateBadge key={k} value={k} />
            ))}
          </div>
        </div>
        <div>
          <span className="gm-note">ConditionOutcomeBadge</span>
          <div className="gm-row gm-wrap-row">
            {(Object.keys(conditionOutcomes) as ConditionOutcome[]).map((k) => (
              <ConditionOutcomeBadge key={k} value={k} />
            ))}
          </div>
        </div>
        <div>
          <span className="gm-note">MakerBadge</span>
          <div className="gm-row gm-wrap-row">
            {(Object.keys(makers) as Maker[]).map((k) => (
              <MakerBadge key={k} value={k} />
            ))}
          </div>
        </div>
        <div>
          <span className="gm-note">AiRuleBadge</span>
          <div className="gm-row gm-wrap-row">
            {(Object.keys(aiRules) as AiRule[]).map((k) => (
              <AiRuleBadge key={k} value={k} />
            ))}
          </div>
        </div>
        <div>
          <span className="gm-note">FindingStateBadge</span>
          <div className="gm-row gm-wrap-row">
            {(Object.keys(findingStates) as FindingState[]).map((k) => (
              <FindingStateBadge key={k} value={k} />
            ))}
          </div>
        </div>
        <div>
          <span className="gm-note">CallStatusBadge</span>
          <div className="gm-row gm-wrap-row">
            {(Object.keys(callStatuses) as CallStatus[]).map((k) => (
              <CallStatusBadge key={k} value={k} />
            ))}
          </div>
        </div>
        <div>
          <span className="gm-note">SourceProblemBadge</span>
          <div className="gm-row gm-wrap-row">
            {(Object.keys(sourceProblems) as SourceProblem[]).map((k) => (
              <SourceProblemBadge key={k} value={k} />
            ))}
          </div>
        </div>
        <div>
          <span className="gm-note">RoleBadge</span>
          <div className="gm-row gm-wrap-row">
            {(Object.keys(roles) as Role[]).map((k) => (
              <RoleBadge key={k} value={k} />
            ))}
          </div>
        </div>
        <div>
          <span className="gm-note">RequirementKindBadge</span>
          <div className="gm-row gm-wrap-row">
            {(Object.keys(requirementKinds) as RequirementKind[]).map((k) => (
              <RequirementKindBadge key={k} value={k} />
            ))}
          </div>
        </div>
        <div>
          <span className="gm-note">CompanySizeBadge</span>
          <div className="gm-row gm-wrap-row">
            {(Object.keys(companySizes) as CompanySize[]).map((k) => (
              <CompanySizeBadge key={k} value={k} />
            ))}
          </div>
        </div>
        <div>
          <span className="gm-note">EvidenceKindBadge</span>
          <div className="gm-row gm-wrap-row">
            {(Object.keys(evidenceKinds) as EvidenceKind[]).map((k) => (
              <EvidenceKindBadge key={k} value={k} />
            ))}
          </div>
        </div>
      </div>

      <h3>Lucide icons · 18 px</h3>
      <div className="ds-icons">
        {[
          Zap,
          Compass,
          FolderKanban,
          Building2,
          Settings,
          FileText,
          LockKeyhole,
          ShieldOff,
          Bot,
          UserCheck,
          Clock3,
          WifiOff,
        ].map((Icon, i) => (
          <Icon key={i} aria-hidden />
        ))}
      </div>

      {dialogOpen && (
        <Dialog
          title="Permanent record check"
          close={() => setDialogOpen(false)}
        >
          <div className="gm-stack">
            <p>
              Decisions and confirmations are written as signed records. There
              is no undo button.
            </p>
            <div className="gm-actions">
              <Button kind="primary" onClick={() => setDialogOpen(false)}>
                Close example
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </section>
  );
}

const guidanceRules = [
  [
    "01",
    "Put one thing first",
    "Now pins an overdue Go or No-go decision at the top until a decider records it. Funder requests, questions, expiring files, suggestions (at most five) and failed sources follow in clear order.",
  ],
  [
    "02",
    "Separate confirmed from unconfirmed",
    "Unconfirmed readings, proposed facts, AI drafts and unconfirmed results sit on a yellow surface. Only a person's confirmation clears it.",
  ],
  [
    "03",
    "Respect AI rules and keep AI marks",
    "When a funder bans AI, drafting and review controls disappear and a reminder stays beside every text field. When AI writes a statement, it stays marked Written by AI even after a person edits it.",
  ],
  [
    "04",
    "Show both time zones and exact quotes",
    "Every deadline shows the funder's time and our time, or says time not given or no deadline. Every condition and finding cites the exact words and page from the call guide.",
  ],
  [
    "05",
    "Never show scores or hide failures",
    "No fit score or chance of winning ever appears on screen. Failed or empty sources stay visible with when they last worked, never disguised as no new calls.",
  ],
  [
    "06",
    "No undo controls",
    "Every decision and confirmation is a permanent signed record. If a change is undone outside the app in revision history, Now flags it for review.",
  ],
] as const;

function Guidance() {
  return (
    <div className="ds-doc gm-stack">
      <h1>Interaction guidance</h1>
      <p>
        Grant Management serves one person preparing applications beside another
        job and the deciders who sign off on a phone or laptop. Keep the next
        action plain and every claim tied to a source.
      </p>
      <div className="ds-two">
        {guidanceRules.map(([n, title, copy]) => (
          <article className="gm-panel gm-stack-sm" key={n}>
            <code>{n}</code>
            <h2>{title}</h2>
            <p>{copy}</p>
          </article>
        ))}
      </div>
      <div className="gm-panel gm-stack-sm">
        <h2>{strings.showcase.tryFlow}</h2>
        <p>
          Start on <strong>Now</strong> as Tomasz Kowalski. Open the suggestion{" "}
          <strong>Green Workshop Equipment Grant</strong>. Confirm the reading,
          enter a reason and select{" "}
          <strong>Decide Go &mdash; start application</strong>. Open the new
          application, answer the question, confirm both items, build the
          package, record submission and record the funder&rsquo;s result.
        </p>
        <a href="#screens" className="gm-row">
          Open screens <ArrowRight size={16} aria-hidden />
        </a>
      </div>
      <div className="gm-panel gm-stack-sm">
        <h2>Project notes</h2>
        <p>
          All records in this browser are fictional. Switching between Tomasz
          Kowalski, Nadia Okafor and Marta Silva is a preview control only; the
          live app checks signatures inside the document reducers.
        </p>
        <div className="gm-row gm-wrap-row">
          <a href="README.md">Design system guide</a>
          <a href="COGNITIVE-AUDIT.md">Six Minds audit</a>
          <a href="../docs/architecture.md">Architecture</a>
          <a href="../CONTEXT.md">Vocabulary</a>
        </div>
      </div>
    </div>
  );
}

function currentPage(): ShowcasePage {
  const hash = location.hash.slice(1).toLowerCase();
  return pages.find((p) => p.toLowerCase() === hash) ?? "Screens";
}

function initialMode(): ThemeMode {
  const param = new URLSearchParams(location.search).get("mode")?.toLowerCase();
  return modes.find(([m]) => m.toLowerCase() === param)?.[0] ?? "System";
}

const systemDark = matchMedia("(prefers-color-scheme: dark)");

function App() {
  const [page, setPage] = useState<ShowcasePage>(currentPage);
  const [mode, setMode] = useState<ThemeMode>(initialMode);
  const [dark, setDark] = useState(systemDark.matches);
  const [expanded, setExpanded] = useState(
    () => new URLSearchParams(location.search).get("view") === "app",
  );
  const [state, setState] = useState(createInitialState);
  const [resetCount, setResetCount] = useState(0);

  useEffect(() => {
    const onHash = () => {
      setPage(currentPage());
      window.scrollTo(0, 0);
    };
    const onScheme = () => setDark(systemDark.matches);
    window.addEventListener("hashchange", onHash);
    systemDark.addEventListener("change", onScheme);
    return () => {
      window.removeEventListener("hashchange", onHash);
      systemDark.removeEventListener("change", onScheme);
    };
  }, []);

  const resolvedTheme =
    mode === "System" ? (dark ? "dark" : "light") : mode.toLowerCase();

  return (
    <div
      className={
        "grant-management ds-page" +
        (expanded && page === "Screens" ? " ds-wide" : "")
      }
      data-theme={resolvedTheme}
    >
      <a
        className="ds-skip"
        href="#content"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("content")?.focus();
        }}
      >
        {strings.showcase.skip}
      </a>

      <header className="ds-header">
        <div className="ds-wrap">
          <div className="ds-brand">
            <img src="app-icon.svg" alt="" width="34" height="34" />
            {strings.appName}
            <span>{strings.designSystemTag}</span>
          </div>
          <nav aria-label={strings.designSystemTag}>
            {pages.map((name) => (
              <a
                key={name}
                href={"#" + name.toLowerCase()}
                aria-current={page === name ? "page" : undefined}
              >
                {name}
              </a>
            ))}
          </nav>
          <div className="gm-segment" aria-label="Theme" role="group">
            {modes.map(([name, Icon]) => (
              <button
                type="button"
                key={name}
                title={name + " theme"}
                aria-label={name + " theme"}
                aria-pressed={mode === name}
                onClick={() => setMode(name)}
              >
                <Icon />
              </button>
            ))}
          </div>
        </div>
      </header>

      <main id="content" tabIndex={-1} className="ds-wrap">
        {page === "Screens" ? (
          <>
            <div className="ds-preview gm-between">
              <div
                className="gm-segment"
                role="group"
                aria-label="Preview person"
              >
                {state.people.map((person) => (
                  <button
                    type="button"
                    key={person.id}
                    aria-pressed={state.activeActorId === person.id}
                    onClick={() =>
                      setState((prev) => ({
                        ...prev,
                        activeActorId: person.id,
                      }))
                    }
                  >
                    {person.mayDecide ? <UserCheck /> : <UserRound />}
                    <span>
                      {person.name.split(" ")[0]}
                      <small className="ds-role-tag">
                        {" "}
                        · {person.mayDecide ? "Decider" : "Prepares"}
                      </small>
                    </span>
                  </button>
                ))}
              </div>
              <div className="gm-row">
                <Button
                  kind="quiet"
                  title={strings.showcase.reset}
                  aria-label={strings.showcase.reset}
                  onClick={() => {
                    setState(createInitialState());
                    setResetCount((n) => n + 1);
                  }}
                >
                  <RotateCcw />
                  <span>{strings.showcase.reset}</span>
                </Button>
              </div>
            </div>

            <Screens
              key={resetCount}
              state={state}
              setState={setState}
              preview={{
                expanded,
                expand: setExpanded,
                mode,
                theme: (value) =>
                  setMode(
                    modes.find(([name]) => name === value)?.[0] ?? "System",
                  ),
              }}
            />

            <div className="ds-caption gm-between">
              <p>{strings.showcase.caption}</p>
              <a href="#guidance">{strings.showcase.tryFlow}</a>
            </div>
          </>
        ) : page === "Foundations" ? (
          <Foundations />
        ) : page === "Components" ? (
          <div className="ds-doc gm-stack">
            <h1>Components</h1>
            <p>
              Every exported component in <code>components.tsx</code>, shown in
              both themes. Try judging a condition, answering a question,
              editing an AI draft and fixing or dismissing a finding.
            </p>
            <div className="ds-two">
              <Kit theme="light" />
              <Kit theme="dark" />
            </div>
          </div>
        ) : (
          <Guidance />
        )}
      </main>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
