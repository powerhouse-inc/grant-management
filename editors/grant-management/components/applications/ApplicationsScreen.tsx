import { useMemo, useState } from "react";
import type { DocumentOf } from "document-model";
import type { GrantApplication } from "document-models/grant-application";
import { GrantCall } from "document-models/grant-call";
import { ChevronRight, Clock3, ListChecks, Sparkles } from "lucide-react";
import {
  groupByStage,
  nextNeed,
  type Need,
} from "../../lib/calls/applications.js";
import { deadlineInfo } from "../../lib/calls/deadline-info.js";
import type { DriveCompanyEntry } from "../../lib/companies.js";
import { formatDay, todayHere } from "../../lib/dates.js";
import {
  GRANTS_CALLS_QUERY,
  type GrantsCallsData,
} from "../../lib/grants-types.js";
import { daysText } from "../../lib/now/wording.js";
import { routeOfApplication, type Route } from "../../lib/routes.js";
import { useGrantsQuery } from "../../lib/use-grants.js";
import {
  GATHER_LIST_MS,
  useReloadOnChange,
} from "../../lib/use-reload-on-change.js";
import { useRecordsProgress } from "../data/driveData.js";
import { daysBetween } from "../../kit/rules/zones.js";
import { Panel, RoleBadge, StageBadge } from "../../ui/components.js";
import { ListDeadlineDisplay } from "../calls/ListDeadlineDisplay.js";
import { VaultLink } from "../vault/VaultLink.js";
import { strings } from "../../ui/strings.js";
import { applicationStages } from "../../ui/vocabulary.js";

type ApplicationDocument = DocumentOf<typeof GrantApplication>;

type ApplicationsScreenProps = {
  driveId: string;
  applications: readonly ApplicationDocument[];
  companies: readonly DriveCompanyEntry[];
  go: (route: Route) => void;
};

/** The words for what an application needs next. */
function needText(need: Need): string {
  const known = strings.applications.needs[need.code];
  if (typeof known === "string") return known;
  return need.count === 1
    ? known.one
    : known.many.replace("{count}", String(need.count ?? 0));
}

/**
 * Applications: every application of the drive, by stage, each with the next
 * thing it needs. An application opens on the Call screen while we consider
 * it, and on the Application screen from preparing on.
 */
export function ApplicationsScreen({
  driveId,
  applications,
  companies,
  go,
}: ApplicationsScreenProps) {
  const text = strings.applications;
  const [now] = useState(() => new Date());
  const nowIso = now.toISOString();
  const today = todayHere(now);

  // Only for the calls' titles. The applications come from the open drive, so the list shows when the subgraph can't answer.
  const calls = useGrantsQuery<GrantsCallsData>(GRANTS_CALLS_QUERY, {
    driveId,
    limit: 200,
  });
  const progress = useRecordsProgress(GrantCall.documentModel.global.id);
  useReloadOnChange(progress, calls.reload, GATHER_LIST_MS);
  const titles = useMemo(
    () =>
      new Map(
        (calls.data?.grantsCalls ?? []).map((row) => [row.id, row.title]),
      ),
    [calls.data],
  );

  const groups = useMemo(
    () =>
      groupByStage(
        applications.map((each) => ({
          ...each.state.global,
          id: each.header.id,
          name: each.header.name,
        })),
      ),
    [applications],
  );

  return (
    <div className="gm-stack gm-applications">
      <div className="ds-title">
        <h1 tabIndex={-1}>{text.title}</h1>
        <p className="gm-note">{text.subtitle}</p>
      </div>

      {groups.length === 0 && (
        <Panel>
          <p className="gm-note">{text.empty}</p>
        </Panel>
      )}

      {groups.map((group) => (
        <section key={group.stage} className="gm-records">
          <h2 className="gm-row gm-stage-heading">
            {applicationStages[group.stage][0]}{" "}
            <span className="gm-note">{group.applications.length}</span>
          </h2>
          {group.applications.map((application) => {
            const route = routeOfApplication(application);
            const title =
              (application.callId && titles.get(application.callId)) ||
              application.name.trim() ||
              text.untitled;
            const company =
              companies.find(
                (entry) => entry.company.header.id === application.companyId,
              )?.displayName ?? text.noCompany;
            const need = nextNeed(application);
            const request =
              application.stage === "ANSWERING"
                ? application.requests
                    .filter((each) => each.answeredAt == null)
                    .sort((a, b) => a.dueAt.localeCompare(b.dueAt))
                    .at(0)
                : undefined;
            const cutOff = request
              ? {
                  at: request.dueAt,
                  timeKnown: true,
                  timeZone: request.timeZone,
                }
              : application.stage === "PREPARING"
                ? (application.cutOff ?? null)
                : null;
            const due = cutOff ? deadlineInfo(cutOff, { now: nowIso }) : null;
            const decideBy =
              application.stage === "CONSIDERING" ? application.decideBy : null;
            const decideIn = decideBy
              ? daysBetween(today, decideBy.slice(0, 10))
              : null;
            // Reopening a missed application empties its decision, so considering means undecided.
            const suggestion =
              application.stage === "CONSIDERING"
                ? (application.suggestion ?? null)
                : null;
            const showStageDetail =
              (application.stage === "SUBMITTED" &&
                application.role === "PARTNER") ||
              (application.stage === "DECIDED" && application.result != null);
            return (
              <article
                key={application.id}
                className="gm-record gm-application-row"
              >
                <div className="gm-record-main">
                  <h3>
                    <button
                      type="button"
                      className="gm-record-open"
                      onClick={() => go(route)}
                    >
                      <span className="sr-only">
                        {route.screen === "call"
                          ? text.openCall
                          : text.openApplication}{" "}
                      </span>
                      {title}
                      <ChevronRight size={16} aria-hidden />
                    </button>
                  </h3>
                  <div className="gm-row gm-wrap-row">
                    <span className="gm-note">{company}</span>
                    {showStageDetail && (
                      <StageBadge
                        value={application.stage}
                        role={application.role}
                        decision={
                          application.result == null
                            ? undefined
                            : application.result.funded
                              ? "funded"
                              : "not_funded"
                        }
                      />
                    )}
                    {application.role !== "ALONE" && (
                      <RoleBadge value={application.role} />
                    )}
                    {application.writeBack?.sentAt != null &&
                      application.writeBack.sourceId != null && (
                        <VaultLink
                          documentId={application.writeBack.sourceId}
                          label={strings.vault.inVaultOf.replace(
                            "{title}",
                            title,
                          )}
                        >
                          {strings.vault.inVault}
                        </VaultLink>
                      )}
                    {suggestion !== null && (
                      <span className="gm-badge" data-tone="purple">
                        <Sparkles size={14} aria-hidden />
                        {text.suggested}
                      </span>
                    )}
                  </div>
                  {suggestion !== null && (
                    <p className="gm-note">
                      {text.suggestedBecause.replace(
                        "{because}",
                        suggestion.because,
                      )}
                    </p>
                  )}
                  {application.stage === "NO_GO" && application.decision && (
                    <p className="gm-note">
                      {text.noGoReason.replace(
                        "{reason}",
                        application.decision.reason,
                      )}
                    </p>
                  )}
                  {application.stage === "MISSED" && application.missedWhy && (
                    <p className="gm-note">
                      {text.missedWhy.replace("{why}", application.missedWhy)}
                    </p>
                  )}
                </div>
                {need.code !== "NOTHING" ? (
                  <p className="gm-row gm-record-next">
                    <ListChecks size={16} aria-hidden />
                    <span>
                      <span className="gm-note">{text.nextLabel}: </span>
                      <strong>{needText(need)}</strong>
                    </span>
                  </p>
                ) : null}
                {(due || decideBy) && (
                  <div className="gm-record-side">
                    {due && <ListDeadlineDisplay deadline={due} />}
                    {decideBy && (
                      <>
                        <span
                          className="gm-badge"
                          data-tone={
                            decideIn !== null && decideIn < 0 ? "red" : "amber"
                          }
                        >
                          <Clock3 size={14} aria-hidden />
                          {daysText(decideIn)}
                        </span>
                        <span className="gm-note">
                          {text.decisionDue.replace(
                            "{day}",
                            formatDay(decideBy),
                          )}
                        </span>
                      </>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </section>
      ))}
    </div>
  );
}
