import { useMemo, useState } from "react";
import type { FormEvent } from "react";
import {
  BookOpen,
  CircleCheck,
  CircleMinus,
  Info,
  Plus,
  RefreshCw,
  TriangleAlert,
} from "lucide-react";
import { fill } from "../../lib/call/text.js";
import { useVaultQuery } from "../../lib/vault/use-vault.js";
import {
  VAULT_TOPICS_QUERY,
  vaultNodes,
  vaultTopicNames,
  vaultTrouble,
} from "../../lib/vault/query.js";
import type { VaultTopicsData, VaultTrouble } from "../../lib/vault/query.js";
import { filterTopics, topicReport } from "../../lib/vault/topics.js";
import type { UnapprovedTopic } from "../../lib/vault/topics.js";
import { Button, Callout, Panel } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";

const text = strings.settings;

/** How many unapproved topics show before "Show all". */
const FIRST_TOPICS = 12;

type VaultTopicsPanelProps = {
  vaultDriveId: string | null | undefined;
  approvedTopics: readonly string[];
  keptFromModels: readonly {
    documentId?: string | null;
    text?: string | null;
  }[];
  /** Approves a topic. `done` runs once the settings took it. */
  onApprove: (topic: string, done?: () => void) => void;
  onWithdraw: (topic: string) => void;
  /** Why approving is closed to the person signed in now; undefined when they may. */
  approveBlocked?: string;
  /** Why withdrawing is closed to the person signed in now; undefined when they may. */
  withdrawBlocked?: string;
};

function wouldOpenText(topic: UnapprovedTopic): string {
  if (topic.wouldOpen === 0) return text.topicWouldOpenNone;
  return topic.wouldOpen === 1
    ? text.topicWouldOpenOne
    : fill(text.topicWouldOpen, { n: topic.wouldOpen });
}

/**
 * The approved topics, and what approving each other topic would open. The
 * vault is only read here, and only ids, titles and topics are asked for.
 */
export function VaultTopicsPanel({
  vaultDriveId,
  approvedTopics,
  keptFromModels,
  onApprove,
  onWithdraw,
  approveBlocked,
  withdrawBlocked,
}: VaultTopicsPanelProps) {
  const driveId = vaultDriveId?.trim() ?? "";
  const vault = useVaultQuery<VaultTopicsData>(driveId, VAULT_TOPICS_QUERY, {
    skip: driveId === "",
  });

  const [topicInput, setTopicInput] = useState("");
  const [filter, setFilter] = useState("");
  const [showAll, setShowAll] = useState(false);

  const nodes = vault.problem ? null : vaultNodes(vault.data);
  const report = useMemo(
    () =>
      nodes === null
        ? null
        : topicReport(nodes, {
            approvedTopics: [...approvedTopics],
            keptFromModels: [...keptFromModels],
          }),
    [nodes, approvedTopics, keptFromModels],
  );
  const names = useMemo(
    () => vaultTopicNames(vault.problem ? undefined : vault.data),
    [vault.data, vault.problem],
  );

  // Exactly why there is no count, when there is none.
  const trouble: VaultTrouble | null =
    driveId === ""
      ? "NO_DRIVE_ID"
      : vault.problem
        ? vaultTrouble(vault.problem)
        : vault.data !== undefined && nodes === null
          ? "NO_VAULT_HERE"
          : null;

  const troubleText: Record<VaultTrouble, string> = {
    NO_DRIVE_ID: text.vaultNoDriveId,
    NOT_SIGNED_IN: text.vaultNotSignedIn,
    MAY_NOT_READ: text.vaultMayNotRead,
    NO_VAULT_HERE: text.vaultNoVaultHere,
    DRIVE_NOT_FOUND: text.vaultDriveNotFound,
    OFFLINE: vault.problem?.message ?? strings.server.offline,
    OTHER: `${text.vaultNoAnswerPrefix}${vault.problem?.message ?? strings.server.other}`,
  };

  const matching = report ? filterTopics(report.unapproved, filter) : [];
  const shown = showAll ? matching : matching.slice(0, FIRST_TOPICS);

  function handleApproveByName(e: FormEvent) {
    e.preventDefault();
    const trimmed = topicInput.trim();
    if (!trimmed) return;
    onApprove(trimmed, () => setTopicInput(""));
  }

  return (
    <Panel className="gm-stack">
      <div>
        <h2>{text.vaultHeading}</h2>
        <p className="gm-note">{text.vaultNote}</p>
      </div>

      {trouble && (
        <Callout
          tone={trouble === "NO_DRIVE_ID" ? "slate" : "amber"}
          role="status"
          icon={
            trouble === "NO_DRIVE_ID" ? (
              <Info size={17} aria-hidden />
            ) : (
              <TriangleAlert size={17} aria-hidden />
            )
          }
          action={
            trouble === "NO_DRIVE_ID" ? undefined : (
              <Button onClick={vault.reload}>
                <RefreshCw size={15} aria-hidden />
                {strings.common.tryAgain}
              </Button>
            )
          }
        >
          {troubleText[trouble]}
        </Callout>
      )}

      {!trouble && vault.loading && report === null && (
        <p className="gm-note" role="status">
          {text.vaultCounting}
        </p>
      )}

      {report && (
        <div className="gm-list-item gm-stack-sm" role="status">
          <strong>
            {report.notes === 0
              ? text.vaultEmpty
              : fill(text.vaultOpenNow, {
                  open: report.open,
                  notes: report.notes,
                })}
          </strong>
          {report.withoutTopics > 0 && (
            <p className="gm-note">
              {fill(text.vaultWithoutTopics, { n: report.withoutTopics })}
            </p>
          )}
          {report.kept > 0 && (
            <p className="gm-note">
              {fill(text.vaultKept, { n: report.kept })}
            </p>
          )}
        </div>
      )}

      {approvedTopics.length === 0 ? (
        <p className="gm-note">{text.approvedTopicsEmpty}</p>
      ) : (
        <div className="gm-stack-sm">
          {approvedTopics.map((topic) => {
            const counted = report?.approved.find(
              (each) => each.topic === topic,
            );
            return (
              <div key={topic} className="gm-between gm-list-item">
                <div className="gm-stack-sm gm-topic">
                  <div className="gm-row gm-wrap-row">
                    <strong>{topic}</strong>
                    <span className="gm-badge" data-tone="green">
                      <BookOpen size={14} aria-hidden />
                      {text.topicApprovedBadge}
                    </span>
                  </div>
                  {counted &&
                    (counted.notes === 0 ? (
                      <p className="gm-note gm-row">
                        <TriangleAlert size={14} aria-hidden />
                        <span>{text.topicNoNotes}</span>
                      </p>
                    ) : (
                      <p className="gm-note">
                        {fill(text.topicNotes, {
                          open: counted.open,
                          notes: counted.notes,
                        })}
                      </p>
                    ))}
                </div>
                <Button
                  disabled={withdrawBlocked !== undefined}
                  title={withdrawBlocked}
                  onClick={() => onWithdraw(topic)}
                >
                  {text.withdrawTopic}
                </Button>
              </div>
            );
          })}
        </div>
      )}

      {report && report.notes > 0 && (
        <section className="gm-stack-sm" aria-label={text.unapprovedHeading}>
          <div>
            <h3>{text.unapprovedHeading}</h3>
            <p className="gm-note">{text.unapprovedNote}</p>
          </div>

          {report.unapproved.length === 0 ? (
            <p className="gm-note">{text.unapprovedEmpty}</p>
          ) : (
            <>
              {report.unapproved.length > FIRST_TOPICS && (
                <label>
                  {text.topicFilterLabel}
                  <input
                    type="search"
                    value={filter}
                    placeholder={text.topicFilterPlaceholder}
                    onChange={(e) => setFilter(e.target.value)}
                  />
                </label>
              )}

              {shown.map((topic) => (
                <article key={topic.topic} className="gm-list-item gm-stack-sm">
                  <div className="gm-between">
                    <div className="gm-row gm-wrap-row">
                      <strong>{topic.topic}</strong>
                      <span
                        className="gm-badge"
                        data-tone={topic.wouldOpen > 0 ? "blue" : "slate"}
                      >
                        {topic.wouldOpen > 0 ? (
                          <CircleCheck size={14} aria-hidden />
                        ) : (
                          <CircleMinus size={14} aria-hidden />
                        )}
                        {wouldOpenText(topic)}
                      </span>
                    </div>
                    <Button
                      aria-label={`${text.approveTopic}: ${topic.topic}`}
                      disabled={approveBlocked !== undefined}
                      title={approveBlocked}
                      onClick={() => onApprove(topic.topic)}
                    >
                      <Plus size={15} aria-hidden />
                      {text.approveTopic}
                    </Button>
                  </div>
                  {topic.stillClosed > 0 && (
                    <p className="gm-note">
                      {fill(text.topicStillClosed, {
                        n: topic.stillClosed,
                        topics: topic.blockedBy
                          .map((other) =>
                            fill(text.topicBlocker, {
                              topic: other.topic,
                              n: other.notes,
                            }),
                          )
                          .join(", "),
                      })}
                    </p>
                  )}
                  {topic.examples.length > 0 && (
                    <details className="gm-topic-examples">
                      <summary>{text.topicExamples}</summary>
                      <ul>
                        {topic.examples.map((title, at) => (
                          <li key={`${at}:${title}`}>{title}</li>
                        ))}
                      </ul>
                    </details>
                  )}
                </article>
              ))}

              {matching.length > FIRST_TOPICS && (
                <div className="gm-actions">
                  <Button onClick={() => setShowAll((all) => !all)}>
                    {showAll
                      ? strings.common.showFewer
                      : fill(strings.common.showAll, { n: matching.length })}
                  </Button>
                </div>
              )}
            </>
          )}
        </section>
      )}

      <form className="gm-inline-form" onSubmit={handleApproveByName}>
        <label>
          {report ? text.topicByNameHeading : text.topicLabel}
          <input
            type="text"
            list="gm-vault-topic-names"
            value={topicInput}
            placeholder={text.topicPlaceholder}
            onChange={(e) => setTopicInput(e.target.value)}
          />
        </label>
        <datalist id="gm-vault-topic-names">
          {names.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
        <Button
          type="submit"
          kind="primary"
          disabled={!topicInput.trim() || approveBlocked !== undefined}
          title={approveBlocked}
        >
          <Plus size={16} aria-hidden />
          {text.approveTopic}
        </Button>
      </form>
      {approveBlocked !== undefined && (
        <p className="gm-note">{approveBlocked}</p>
      )}
    </Panel>
  );
}
