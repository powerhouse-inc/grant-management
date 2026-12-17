import { Ban, Building2 } from "lucide-react";
import type { ShownExclusion } from "../../lib/call/exclusions.js";
import type { Allowed } from "../../lib/call/stage-actions.js";
import { fill } from "../../lib/call/text.js";
import type { Role } from "../../lib/call/types.js";
import {
  Button,
  Callout,
  Panel,
  RoleBadge,
  StageBadge,
} from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import { roles } from "../../ui/vocabulary.js";
import { Locked, Refused } from "./shared.js";
import type { Run } from "./shared.js";

const text = strings.call;
const ROLES = Object.keys(roles) as Role[];

export type CompanyChoice = { id: string; name: string };

export type ApplicationChoice = {
  id: string;
  companyName: string;
  stage: React.ComponentProps<typeof StageBadge>["value"];
};

export type Applicant = {
  companyId: string;
  role: Role;
  leadName: string;
};

/**
 * Who we would apply as, and in which role. With no application yet for
 * the call and the company, saving here creates one.
 */
export function ApplicantPanel({
  companies,
  others,
  shownApplicationId,
  current,
  applicationOfCompany,
  exclusions,
  maySetApplicant,
  signedIn,
  run,
  onStart,
  onSetApplicant,
  onShowApplication,
  value,
  onChange,
}: {
  companies: readonly CompanyChoice[];
  /** Every application the drive has for this call. */
  others: readonly ApplicationChoice[];
  shownApplicationId: string | null;
  /** The applicant of the application on the screen, or null without one. */
  current: Applicant | null;
  /** The application a company already has for this call, if any. */
  applicationOfCompany: (companyId: string) => string | null;
  exclusions: readonly ShownExclusion[];
  maySetApplicant: Allowed | null;
  signedIn: boolean;
  run: Run;
  onStart: (applicant: Applicant) => void;
  onSetApplicant: (applicant: Applicant) => void;
  onShowApplication: (applicationId: string) => void;
  /** The company and role in the form. The exclusions shown here follow it. */
  value: Applicant;
  onChange: (applicant: Applicant) => void;
}) {
  const { companyId, role, leadName } = value;
  const setCompanyId = (next: string) =>
    onChange({ ...value, companyId: next });
  const setRole = (next: Role) => onChange({ ...value, role: next });
  const setLeadName = (next: string) => onChange({ ...value, leadName: next });

  const applicant: Applicant = { companyId, role, leadName: leadName.trim() };
  const existingId = companyId === "" ? null : applicationOfCompany(companyId);
  const switchTo =
    existingId !== null && existingId !== shownApplicationId
      ? existingId
      : null;
  const unchanged =
    current !== null &&
    current.companyId === companyId &&
    current.role === role &&
    current.leadName === applicant.leadName;
  const leadMissing = role === "PARTNER" && applicant.leadName === "";

  return (
    <Panel className="gm-stack">
      <div className="gm-between">
        <h2 id="gm-call-applicant" tabIndex={-1} className="gm-row">
          <Building2 size={18} aria-hidden />
          {text.applicantHeading}
        </h2>
        {current && <RoleBadge value={current.role} />}
      </div>

      {companies.length === 0 ? (
        <Callout tone="amber">{text.noCompanies}</Callout>
      ) : (
        <div className="gm-call-grid">
          <label>
            {text.companyLabel}
            <select
              value={companyId}
              onChange={(e) => setCompanyId(e.target.value)}
            >
              {companies.map((company) => (
                <option key={company.id} value={company.id}>
                  {company.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {text.roleLabel}
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as Role)}
            >
              {ROLES.map((each) => (
                <option key={each} value={each}>
                  {roles[each][0]}
                </option>
              ))}
            </select>
          </label>
          {role === "PARTNER" && (
            <label>
              {text.leadNameLabel}
              <input
                type="text"
                value={leadName}
                onChange={(e) => setLeadName(e.target.value)}
              />
            </label>
          )}
        </div>
      )}

      {exclusions.length > 0 && (
        <Callout
          tone="red"
          role="status"
          icon={<Ban size={18} aria-hidden />}
          title={text.excludedTitle}
        >
          <ul className="gm-call-plain">
            {exclusions.map((exclusion) => (
              <li key={exclusion.key}>
                {exclusion.text}{" "}
                {exclusion.applicationId && (
                  <Button
                    kind="quiet"
                    onClick={() =>
                      onShowApplication(exclusion.applicationId as string)
                    }
                  >
                    {text.openOtherApplication}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Callout>
      )}

      <Refused message={run.error} />
      {!signedIn && <p className="gm-note">{strings.errors.signInRequired}</p>}
      {current !== null && maySetApplicant && (
        <Locked allowed={maySetApplicant} />
      )}

      {companies.length > 0 && (
        <div className="gm-actions">
          {switchTo !== null ? (
            <>
              <span className="gm-note">{text.companyHasApplication}</span>
              <Button
                kind="primary"
                onClick={() => onShowApplication(switchTo)}
              >
                {text.showThatApplication}
              </Button>
            </>
          ) : current === null ? (
            <Button
              kind="primary"
              disabled={run.busy || !signedIn || leadMissing}
              onClick={() => onStart(applicant)}
            >
              {run.busy ? strings.common.saving : text.startConsidering}
            </Button>
          ) : (
            <Button
              kind="primary"
              disabled={
                run.busy ||
                unchanged ||
                leadMissing ||
                maySetApplicant?.ok !== true
              }
              onClick={() => onSetApplicant(applicant)}
            >
              {run.busy ? strings.common.saving : text.saveApplicant}
            </Button>
          )}
        </div>
      )}
      {current !== null && !unchanged && switchTo === null && (
        <p className="gm-note">{text.applicantChangeNote}</p>
      )}

      {others.length > 1 && (
        <div className="gm-stack-sm">
          <span className="gm-note">
            {fill(text.otherApplications, { count: others.length })}
          </span>
          <ul className="gm-call-list">
            {others.map((other) => (
              <li key={other.id} className="gm-between">
                <span className="gm-row gm-wrap-row">
                  <strong>{other.companyName}</strong>
                  <StageBadge value={other.stage} />
                </span>
                {other.id === shownApplicationId ? (
                  <span className="gm-note">{text.onScreenNow}</span>
                ) : (
                  <Button
                    kind="quiet"
                    onClick={() => onShowApplication(other.id)}
                  >
                    {text.show}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Panel>
  );
}
