import { useState } from "react";
import type { FormEvent } from "react";
import { GrantApplication } from "document-models/grant-application";
import {
  Ban,
  CircleCheck,
  CircleX,
  Download,
  PackageCheck,
  Send,
  TriangleAlert,
} from "lucide-react";
import { OUR_ZONE } from "../../kit/rules/index.js";
import { inZone } from "../../kit/rules/zones.js";
import { blockers } from "../../lib/application/findings.js";
import {
  canBuild,
  packagePreconditions,
} from "../../lib/application/package.js";
import type { Precondition } from "../../lib/application/package.js";
import { fill, momentInZone } from "../../lib/application/text.js";
import type { Package, PackagePurpose } from "../../lib/application/types.js";
import { formatDayTime, todayAsDay } from "../../lib/dates.js";
import { Button, Callout, Dialog, Panel } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import type { ScreenContext } from "./context.js";
import { signerName } from "./labels.js";
import { LaptopOnly, Problem, WhyOff, offText } from "./parts.js";
import type { Packages } from "./use-packages.js";

const t = strings.application;

function preconditionText(purpose: PackagePurpose, each: Precondition): string {
  switch (each.key) {
    case "STAGE":
      return purpose === "ANSWER" ? t.pre.stageAnswer : t.pre.stageSubmit;
    case "CALL":
      return each.met ? t.pre.callLoaded : t.pre.callMissing;
    case "BLOCKERS":
      return each.met
        ? t.pre.noBlockers
        : fill(t.pre.blockers, { count: each.count });
    case "ROWS":
      if (purpose === "ANSWER") {
        return each.met
          ? t.pre.rowsAnswer
          : fill(t.pre.rowsAnswerWaiting, { count: each.count });
      }
      return each.met
        ? t.pre.rowsSubmit
        : fill(t.pre.rowsSubmitWaiting, { count: each.count });
  }
}

function BuildOption({
  ctx,
  packages,
  purpose,
}: {
  ctx: ScreenContext;
  packages: Packages;
  purpose: PackagePurpose;
}) {
  const live = ctx.liveFindings;
  const preconditions = packagePreconditions(ctx.state, purpose, {
    callLoaded: ctx.call !== null,
    blockers: live === null ? 0 : blockers(live).length,
  });
  const ready = canBuild(preconditions);
  return (
    <li className="gm-list-item gm-stack-sm gm-app-build">
      <div className="gm-between">
        <strong>{t.packagePurpose[purpose]}</strong>
        <LaptopOnly note={t.useLaptopPackage}>
          <Button
            kind={purpose === "REVIEW" ? "secondary" : "primary"}
            disabled={
              !ready ||
              !packages.canStore ||
              packages.working !== null ||
              ctx.busy ||
              ctx.allowed.person !== null
            }
            onClick={() => void packages.build(purpose)}
          >
            <PackageCheck size={16} aria-hidden />
            {packages.working === "BUILD" ? t.packageBuilding : t.buildPackage}
          </Button>
        </LaptopOnly>
      </div>
      <p className="gm-note">{t.packageAbout[purpose]}</p>
      <WhyOff text={offText(ctx.allowed.person, "row", ctx.state.people)} />
      {preconditions.length > 0 && (
        <ul className="gm-app-pre">
          {preconditions.map((each) => (
            <li key={each.key} data-met={each.met ? "true" : "false"}>
              {each.met ? (
                <CircleCheck size={15} aria-hidden />
              ) : (
                <CircleX size={15} aria-hidden />
              )}
              <span className="gm-app-sr">
                {each.met ? t.pre.met : t.pre.notMet}
              </span>
              {preconditionText(purpose, each)}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

export function PackagePanel({
  ctx,
  packages,
}: {
  ctx: ScreenContext;
  packages: Packages;
}) {
  const { state, allowed, run } = ctx;
  const [recording, setRecording] = useState(false);
  const [confirming, setConfirming] = useState<"TAKE_BACK" | "WITHDRAW" | null>(
    null,
  );
  const [problem, setProblem] = useState<string | null>(null);

  const partner = state.role === "PARTNER";
  // A review package can be built at any time, as the reducer allows.
  const purposes: PackagePurpose[] = ["REVIEW"];
  if (state.stage === "PREPARING" || state.stage === "MISSED") {
    purposes.push("SUBMIT");
  }
  if (state.stage === "ANSWERING") purposes.push("ANSWER");

  const newestFirst = [...state.packages].sort((a, b) =>
    b.builtAt.localeCompare(a.builtAt),
  );
  const submitOff = offText(
    allowed.markSubmitted,
    "markSubmitted",
    state.people,
  );
  const takeBackOff = offText(
    allowed.undoSubmission,
    "undoSubmission",
    state.people,
  );
  const withdrawOff = offText(allowed.withdraw, "withdraw", state.people);
  const outcome =
    packages.outcome !== null && packages.outcome.about !== "CHECKS"
      ? packages.outcome
      : null;

  async function confirmed() {
    setProblem(null);
    const result = await run(
      confirming === "WITHDRAW"
        ? GrantApplication.actions.withdraw({
            at: new Date().toISOString(),
            closedOn: todayAsDay(),
          })
        : GrantApplication.actions.undoSubmission({}),
    );
    if (result.ok) setConfirming(null);
    else setProblem(result.message);
  }

  return (
    <Panel className="gm-stack gm-app-section">
      <h2 id="gm-app-package" tabIndex={-1}>
        {t.packageHeading}
      </h2>
      <p className="gm-note">{t.packagePersonalNote}</p>
      {!packages.canStore && (
        <Callout tone="amber" icon={<TriangleAlert size={18} aria-hidden />}>
          {t.packageNoStorage}
        </Callout>
      )}

      {purposes.length > 0 && (
        <ul className="gm-app-plain gm-stack-sm">
          {purposes.map((purpose) => (
            <BuildOption
              key={purpose}
              ctx={ctx}
              packages={packages}
              purpose={purpose}
            />
          ))}
        </ul>
      )}
      {outcome !== null && packages.working === null && (
        <Callout
          tone={outcome.ok ? "green" : "red"}
          role={outcome.ok ? "status" : "alert"}
        >
          {outcome.message}
        </Callout>
      )}

      <h3>{t.packagesBuilt}</h3>
      {newestFirst.length === 0 ? (
        <p className="gm-note">{t.packagesNone}</p>
      ) : (
        <ul className="gm-app-plain gm-stack-sm">
          {newestFirst.map((each) => (
            <PackageLine
              key={each.id}
              ctx={ctx}
              packages={packages}
              stored={each}
            />
          ))}
        </ul>
      )}

      <h3>{partner ? t.handOverHeading : t.submissionHeading}</h3>
      {state.submission != null ? (
        <Callout
          tone="green"
          icon={<Send size={18} aria-hidden />}
          title={fill(partner ? t.handedOverOn : t.submittedOn, {
            at: formatDayTime(state.submission.at),
            by: signerName(state.people, state.submission.by),
          })}
        >
          {state.submission.reference
            ? fill(t.submissionReference, {
                reference: state.submission.reference,
              })
            : t.submissionNoReference}
        </Callout>
      ) : (
        <p className="gm-note">{partner ? t.handOverNote : t.submissionNote}</p>
      )}

      <div className="gm-actions">
        {allowed.markSubmitted !== "STAGE" && (
          <LaptopOnly note={t.useLaptopSubmit}>
            <Button
              kind="primary"
              disabled={submitOff !== "" || ctx.busy}
              onClick={() => setRecording(true)}
            >
              <Send size={16} aria-hidden />
              {partner ? t.recordHandedToLead : t.recordSubmission}
            </Button>
          </LaptopOnly>
        )}
        {state.submission != null && allowed.undoSubmission !== "STAGE" && (
          <Button
            disabled={takeBackOff !== "" || ctx.busy}
            onClick={() => setConfirming("TAKE_BACK")}
          >
            {t.submissionTakeBack}
          </Button>
        )}
        {allowed.withdraw !== "STAGE" && (
          <Button
            kind="danger"
            disabled={withdrawOff !== "" || ctx.busy}
            onClick={() => setConfirming("WITHDRAW")}
          >
            <Ban size={16} aria-hidden />
            {t.withdraw}
          </Button>
        )}
      </div>
      {allowed.markSubmitted !== "STAGE" && <WhyOff text={submitOff} />}
      {state.submission != null && allowed.undoSubmission !== "STAGE" && (
        <WhyOff text={takeBackOff} />
      )}
      {allowed.withdraw !== "STAGE" &&
        withdrawOff !== submitOff &&
        withdrawOff !== takeBackOff && <WhyOff text={withdrawOff} />}
      {confirming === null && <Problem message={problem} />}

      {recording && (
        <SubmitDialog ctx={ctx} close={() => setRecording(false)} />
      )}
      {confirming !== null && (
        <Dialog
          title={
            confirming === "WITHDRAW" ? t.withdrawTitle : t.submissionTakeBack
          }
          close={() => setConfirming(null)}
        >
          <div className="gm-stack">
            <p>
              {confirming === "WITHDRAW"
                ? t.withdrawBody
                : t.submissionTakeBackBody}
            </p>
            {confirming === "TAKE_BACK" && ctx.aiRule === "BANNED" && (
              <p className="gm-note">{t.takeBackBanNote}</p>
            )}
            <Problem message={problem} />
            <div className="gm-actions">
              <Button onClick={() => setConfirming(null)}>
                {strings.common.cancel}
              </Button>
              <Button
                kind={confirming === "WITHDRAW" ? "danger" : "primary"}
                disabled={ctx.busy}
                onClick={() => void confirmed()}
              >
                {confirming === "WITHDRAW" ? t.withdraw : t.submissionTakeBack}
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </Panel>
  );
}

function PackageLine({
  ctx,
  packages,
  stored,
}: {
  ctx: ScreenContext;
  packages: Packages;
  stored: Package;
}) {
  const submitted = ctx.state.submission?.packageId === stored.id;
  const answered = ctx.state.requests.some(
    (each) => each.packageId === stored.id,
  );
  return (
    <li className="gm-list-item gm-stack-sm">
      <div className="gm-between">
        <div className="gm-row gm-wrap-row">
          <strong>{t.packagePurpose[stored.purpose]}</strong>
          {submitted && (
            <span className="gm-badge" data-tone="green">
              <Send size={14} aria-hidden />
              {t.packageSent}
            </span>
          )}
          {answered && (
            <span className="gm-badge" data-tone="green">
              <Send size={14} aria-hidden />
              {t.packageAnswered}
            </span>
          )}
          {stored.outdated ? (
            <span className="gm-badge gm-badge-dashed" data-tone="amber">
              <TriangleAlert size={14} aria-hidden />
              {t.packageOutdated}
            </span>
          ) : (
            <span className="gm-badge" data-tone="slate">
              <CircleCheck size={14} aria-hidden />
              {t.packageCurrent}
            </span>
          )}
        </div>
        <Button
          disabled={!packages.canStore || packages.working !== null}
          onClick={() => void packages.download(stored)}
        >
          <Download size={15} aria-hidden />
          {packages.working === "DOWNLOAD"
            ? t.packageDownloading
            : t.packageDownload}
        </Button>
      </div>
      <p className="gm-note">
        {fill(t.packageBuiltAt, {
          at: formatDayTime(stored.builtAt),
          file: stored.file.name,
        })}{" "}
        {fill(t.packageCallVersion, { version: stored.callVersion })}
        {stored.personalFileIds.length > 0
          ? ` ${fill(t.packagePersonalListed, {
              count: stored.personalFileIds.length,
            })}`
          : ""}
      </p>
    </li>
  );
}

function SubmitDialog({
  ctx,
  close,
}: {
  ctx: ScreenContext;
  close: () => void;
}) {
  const { state } = ctx;
  const partner = state.role === "PARTNER";
  const candidates = state.packages
    .filter((each) => each.purpose === "SUBMIT")
    .sort((a, b) => b.builtAt.localeCompare(a.builtAt));
  const here = inZone(ctx.now, OUR_ZONE);
  const [packageId, setPackageId] = useState(candidates.at(0)?.id ?? "");
  const [day, setDay] = useState(here.day);
  const [time, setTime] = useState(here.time);
  const [reference, setReference] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const chosen = candidates.find((each) => each.id === packageId);

  async function save(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    const at = momentInZone(day, time, OUR_ZONE);
    if (at === null) {
      setProblem(t.dayTimeInvalid);
      return;
    }
    if (chosen === undefined) {
      setProblem(t.why.noSubmitPackage);
      return;
    }
    const result = await ctx.run(
      GrantApplication.actions.markSubmitted({
        packageId: chosen.id,
        at,
        ...(reference.trim() === "" ? {} : { reference: reference.trim() }),
      }),
    );
    if (result.ok) close();
    else setProblem(result.message);
  }

  return (
    <Dialog
      title={partner ? t.recordHandedToLead : t.recordSubmission}
      close={close}
    >
      <form className="gm-stack" onSubmit={(event) => void save(event)}>
        <p className="gm-note">
          {partner ? t.recordHandOverNote : t.recordSubmissionNote}
        </p>
        <label>
          {t.submissionPackage}
          <select
            value={packageId}
            onChange={(event) => setPackageId(event.target.value)}
          >
            {candidates.map((each) => (
              <option key={each.id} value={each.id}>
                {fill(t.packageBuiltAt, {
                  at: formatDayTime(each.builtAt),
                  file: each.file.name,
                })}
                {each.outdated ? ` (${t.packageOutdated})` : ""}
              </option>
            ))}
          </select>
        </label>
        {chosen?.outdated === true && (
          <Callout
            tone="amber"
            icon={<TriangleAlert size={18} aria-hidden />}
            title={t.packageOutdated}
          >
            {t.submissionOutdatedWarning}
          </Callout>
        )}
        <div className="gm-grid-two">
          <label>
            {t.submissionDay}
            <input
              type="date"
              value={day}
              onChange={(event) => setDay(event.target.value)}
            />
          </label>
          <label>
            {fill(t.submissionTime, { zone: OUR_ZONE })}
            <input
              type="time"
              value={time}
              onChange={(event) => setTime(event.target.value)}
            />
          </label>
        </div>
        <label>
          {t.submissionReferenceLabel}
          <input
            type="text"
            value={reference}
            onChange={(event) => setReference(event.target.value)}
          />
        </label>
        <Problem message={problem} />
        <div className="gm-actions">
          <Button onClick={close}>{strings.common.cancel}</Button>
          <Button type="submit" kind="primary" disabled={ctx.busy}>
            {ctx.busy
              ? strings.common.saving
              : partner
                ? t.recordHandedToLead
                : t.recordSubmission}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
