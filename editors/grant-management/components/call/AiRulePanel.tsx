import { Bot, ChevronDown, ShieldOff, UserCheck } from "lucide-react";
import { useState } from "react";
import type { FormEvent } from "react";
import { callRuleInput, callRuleSetBy } from "../../lib/call/ai-rule.js";
import type { CallRuleInput, RulingAiRule } from "../../lib/call/ai-rule.js";
import { AI_RULE_ANCHOR } from "../../lib/call/focus.js";
import type { PageRef } from "../../lib/call/judgements.js";
import type { Allowed } from "../../lib/call/stage-actions.js";
import { fill } from "../../lib/call/text.js";
import type {
  AiRuleKind,
  ApplicationState,
  CallState,
} from "../../lib/call/types.js";
import { AiRuleBadge, Button, Callout, Dialog } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import { aiRules } from "../../ui/vocabulary.js";
import { Locked, QuoteBlock, Refused } from "./shared.js";
import type { Run } from "./shared.js";

const text = strings.call;
const ruleNotes = {
  ALLOWED: strings.aiBanner.allowedBody,
  BANNED: strings.aiBanner.bannedBody,
  DISCLOSE: strings.aiBanner.discloseBody,
  NOT_STATED: strings.aiBanner.notStatedBody,
};
const RULES = Object.keys(aiRules) as AiRuleKind[];

export type { CallRuleInput };

/** Sets the funder's rule on the call, with the words it rests on when there are any. */
function CallRuleDialog({
  call,
  busy,
  refusal,
  onSave,
  onClose,
}: {
  call: CallState;
  busy: boolean;
  refusal: string | undefined;
  onSave: (input: CallRuleInput) => Promise<boolean>;
  onClose: () => void;
}) {
  const [rule, setRule] = useState<AiRuleKind>(
    call.aiRule?.rule ?? "NOT_STATED",
  );
  const [fileId, setFileId] = useState(
    call.aiRule?.source?.fileId ?? call.files.at(0)?.id ?? "",
  );
  const [page, setPage] = useState(String(call.aiRule?.source?.page ?? ""));
  const [words, setWords] = useState(call.aiRule?.source?.words ?? "");
  const [problem, setProblem] = useState<string>();

  async function submit(event: FormEvent) {
    event.preventDefault();
    setProblem(undefined);
    const built = callRuleInput(call, { rule, fileId, page, words });
    if (!built.ok) {
      setProblem(
        built.problem === "PAGE" ? text.formPageNeeded : text.aiQuoteNeedsFile,
      );
      return;
    }
    // Saving the rule as it stands would mark it a person's for nothing.
    if (built.value === null) {
      onClose();
      return;
    }
    if (await onSave(built.value)) onClose();
  }

  return (
    <Dialog title={text.aiCallRuleTitle} close={onClose}>
      <form className="gm-stack" onSubmit={(event) => void submit(event)}>
        <Refused message={problem ?? refusal} />
        <p className="gm-note">{text.aiCallRuleNote}</p>
        <label>
          {text.aiFunderRule}
          <select
            value={rule}
            onChange={(e) => setRule(e.target.value as AiRuleKind)}
          >
            {RULES.map((each) => (
              <option key={each} value={each}>
                {aiRules[each][0]}
              </option>
            ))}
          </select>
        </label>
        <fieldset className="gm-call-fieldset">
          <legend>{text.fieldQuoteOptional}</legend>
          {call.files.length === 0 && (
            <p className="gm-note">{text.aiQuoteNeedsFile}</p>
          )}
          <div className="gm-call-grid">
            <label>
              {text.fieldQuoteFile}
              <select
                value={fileId}
                onChange={(e) => setFileId(e.target.value)}
              >
                {call.files.length === 0 && (
                  <option value="">{text.noFiles}</option>
                )}
                {call.files.map((file) => (
                  <option key={file.id} value={file.id}>
                    {file.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {text.fieldQuotePage}
              <input
                type="text"
                inputMode="numeric"
                value={page}
                onChange={(e) => setPage(e.target.value)}
              />
            </label>
          </div>
          <label>
            {text.fieldQuoteWords}
            <textarea
              rows={2}
              value={words}
              onChange={(e) => setWords(e.target.value)}
            />
          </label>
        </fieldset>
        <div className="gm-actions">
          <Button onClick={onClose} disabled={busy}>
            {strings.common.cancel}
          </Button>
          <Button type="submit" kind="primary" disabled={busy}>
            {busy ? strings.common.saving : strings.common.save}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/**
 * The funder's rule on AI and ours, side by side. Our rule holds for the
 * application, as the jobs and the Application screen read it. Only a ban
 * the funder wrote down wins over it.
 */
export function AiRulePanel({
  call,
  callId,
  application,
  ruling,
  mayBan,
  maySetRule,
  callRun,
  applicationRun,
  onSetCallRule,
  onSetApplicationRule,
  onOpenPage,
  writeOff,
}: {
  call: CallState;
  callId: string;
  application: ApplicationState | null;
  ruling: RulingAiRule;
  mayBan: Allowed;
  maySetRule: Allowed;
  callRun: Run;
  applicationRun: Run;
  onSetCallRule: (input: CallRuleInput) => Promise<boolean>;
  onSetApplicationRule: (rule: AiRuleKind) => Promise<boolean>;
  onOpenPage: (page: PageRef, words: string) => void;
  /** Why the call can't be written now, such as being signed out. */
  writeOff: string | undefined;
}) {
  const [editingCallRule, setEditingCallRule] = useState(false);
  const [confirmingBan, setConfirmingBan] = useState(false);
  const [chosen, setChosen] = useState<AiRuleKind>(
    application?.aiRule ?? "NOT_STATED",
  );
  const setBy = callRuleSetBy(call);

  async function saveApplicationRule() {
    if (chosen === "BANNED") {
      setConfirmingBan(true);
      return;
    }
    await onSetApplicationRule(chosen);
  }

  // Ours was never set, and the funder allows AI: adopting its rule is one step.
  const adoptable =
    ruling.application === "NOT_STATED" &&
    (ruling.call === "ALLOWED" || ruling.call === "DISCLOSE");

  return (
    <section className="gm-stack-sm" aria-label={text.aiHeading}>
      {ruling.funderBans && (
        <Callout
          tone="red"
          icon={<ShieldOff size={18} aria-hidden />}
          title={text.aiFunderBanTitle}
        >
          <p>{strings.aiBanner.bannedBody}</p>
          {ruling.banFoundByReading
            ? text.aiFunderBanByReading
            : text.aiFunderBanByPerson}
        </Callout>
      )}
      {ruling.oursLooser && ruling.application !== null && (
        <Callout tone="amber" title={text.aiOursLooserTitle}>
          {fill(text.aiOursLooser, {
            call: aiRules[ruling.call][0],
            ours: aiRules[ruling.application][0],
          })}
        </Callout>
      )}

      {adoptable && (
        <Callout tone="amber" title={text.aiAdoptTitle}>
          <p>{fill(text.aiAdoptBody, { call: aiRules[ruling.call][0] })}</p>
          {maySetRule.ok ? (
            <div className="gm-actions">
              <Button
                kind="primary"
                disabled={applicationRun.busy || writeOff !== undefined}
                title={writeOff}
                onClick={() => void onSetApplicationRule(ruling.call)}
              >
                {text.aiAdopt}
              </Button>
            </div>
          ) : (
            <Locked allowed={maySetRule} />
          )}
        </Callout>
      )}

      {!adoptable &&
        !ruling.funderBans &&
        !ruling.oursLooser &&
        ruling.application !== null &&
        ruling.rule !== ruling.call && (
          <Callout tone="slate" title={text.aiOursHoldsTitle}>
            {fill(text.aiOursHolds, { rule: aiRules[ruling.rule][0] })}
          </Callout>
        )}

      <details className="gm-call-rule" id={AI_RULE_ANCHOR}>
        <summary className="gm-row">
          <strong>{text.aiRuleLabel}</strong>
          <AiRuleBadge value={ruling.rule} />
          {setBy === "READING" && (
            <span
              className="gm-row gm-call-rule-source"
              title={text.aiSetByReading}
            >
              <Bot aria-hidden />
              <span className="gm-call-sr">{text.aiSetByReading}</span>
            </span>
          )}
          <span className="gm-row">
            {text.ruleDetails}
            <ChevronDown aria-hidden />
          </span>
        </summary>
        {!ruling.funderBans && (
          <p className="gm-note">{ruleNotes[ruling.call]}</p>
        )}
        <div className="gm-call-two">
          <div className="gm-stack-sm">
            <div className="gm-between">
              <h2>{text.aiFunderRule}</h2>
              <AiRuleBadge value={ruling.call} />
            </div>
            <p className="gm-note gm-row gm-wrap-row">
              {setBy === "PERSON" && (
                <>
                  <UserCheck size={14} aria-hidden />
                  {text.aiSetByPerson}
                </>
              )}
              {setBy === "READING" && (
                <>
                  <Bot size={14} aria-hidden />
                  {call.readWith
                    ? fill(text.aiSetByReadingWith, { model: call.readWith })
                    : text.aiSetByReading}
                </>
              )}
              {setBy === "NOBODY" && text.aiSetByNobody}
            </p>
            {call.aiRule?.source && (
              <QuoteBlock
                quote={call.aiRule.source}
                files={call.files}
                callId={callId}
                onOpenPage={onOpenPage}
              />
            )}
            <Refused message={callRun.error} />
            <div className="gm-actions">
              <Button
                disabled={callRun.busy || writeOff !== undefined}
                title={writeOff}
                onClick={() => {
                  callRun.setError(undefined);
                  setEditingCallRule(true);
                }}
              >
                {text.aiChangeFunderRule}
              </Button>
            </div>
          </div>

          <div className="gm-stack-sm">
            <div className="gm-between">
              <h2>{text.aiOurRule}</h2>
              {application && <AiRuleBadge value={application.aiRule} />}
            </div>
            {application === null ? (
              <p className="gm-note">{text.aiNoApplication}</p>
            ) : (
              <>
                <p className="gm-note">{text.aiOurRuleNote}</p>
                <Refused message={applicationRun.error} />
                {maySetRule.ok ? (
                  <div className="gm-call-inline">
                    <label>
                      {text.aiOurRuleLabel}
                      <select
                        value={chosen}
                        onChange={(e) =>
                          setChosen(e.target.value as AiRuleKind)
                        }
                      >
                        {RULES.map((each) => (
                          <option key={each} value={each}>
                            {aiRules[each][0]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <Button
                      kind="primary"
                      disabled={
                        applicationRun.busy || chosen === application.aiRule
                      }
                      onClick={() => void saveApplicationRule()}
                    >
                      {text.aiSaveOurRule}
                    </Button>
                  </div>
                ) : (
                  <>
                    <Locked allowed={maySetRule} />
                    <p className="gm-note">{text.aiWhoMayChange}</p>
                    {application.aiRule !== "BANNED" && mayBan.ok && (
                      <div className="gm-actions">
                        <Button
                          kind="danger"
                          disabled={applicationRun.busy}
                          onClick={() => setConfirmingBan(true)}
                        >
                          <ShieldOff size={15} aria-hidden />
                          {text.aiBan}
                        </Button>
                      </div>
                    )}
                  </>
                )}
              </>
            )}
          </div>
        </div>
      </details>

      {editingCallRule && (
        <CallRuleDialog
          call={call}
          busy={callRun.busy}
          refusal={callRun.error}
          onSave={onSetCallRule}
          onClose={() => setEditingCallRule(false)}
        />
      )}

      {confirmingBan && (
        <Dialog title={text.aiBanTitle} close={() => setConfirmingBan(false)}>
          <div className="gm-stack">
            <Refused message={applicationRun.error} />
            <p>{text.aiBanBody}</p>
            <p className="gm-note">{strings.common.noUndoNotice}</p>
            <div className="gm-actions">
              <Button
                disabled={applicationRun.busy}
                onClick={() => setConfirmingBan(false)}
              >
                {strings.common.cancel}
              </Button>
              <Button
                kind="danger"
                disabled={applicationRun.busy}
                onClick={() =>
                  void onSetApplicationRule("BANNED").then((applied) => {
                    if (applied) setConfirmingBan(false);
                  })
                }
              >
                {text.aiBan}
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </section>
  );
}
