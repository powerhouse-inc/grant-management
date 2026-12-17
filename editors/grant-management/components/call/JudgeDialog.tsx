import { useState } from "react";
import type { FormEvent } from "react";
import { judgementInput, needsSource } from "../../lib/call/judgements.js";
import type {
  JudgeForm,
  JudgeProblem,
  JudgeSourceKind,
  JudgementInput,
  PageRef,
} from "../../lib/call/judgements.js";
import { fill } from "../../lib/call/text.js";
import type { CallFile, Condition, Outcome } from "../../lib/call/types.js";
import { Button, Dialog } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import { conditionOutcomes } from "../../ui/vocabulary.js";
import { QuoteBlock, Refused } from "./shared.js";

const text = strings.call;

const OUTCOMES = Object.keys(conditionOutcomes) as Outcome[];

const SOURCE_KINDS: readonly [JudgeSourceKind, string][] = [
  ["EVIDENCE", text.sourceEvidence],
  ["WEB", text.sourceWeb],
  ["PERSON", text.sourcePerson],
  ["NONE", text.sourceNone],
];

const PROBLEMS: Record<JudgeProblem, string> = {
  NO_OUTCOME: text.judgeNoOutcome,
  NO_REASON: text.judgeNoReason,
  NO_SOURCE: text.judgeNoSource,
  NO_EVIDENCE: text.judgeNoEvidence,
  BAD_LINK: text.formLinkNeeded,
  BAD_PAGE: text.formPageNeeded,
};

export type EvidenceChoice = { id: string; name: string };

/**
 * One condition, one question: does the company meet it? "Met" and "not
 * met" need a source, because the reducer refuses them without one.
 */
export function JudgeDialog({
  condition,
  startOutcome,
  companyName,
  evidence,
  files,
  callId,
  busy,
  refusal,
  newId,
  onJudge,
  onOpenPage,
  onClose,
}: {
  condition: Condition;
  startOutcome: Outcome | "";
  companyName: string;
  evidence: readonly EvidenceChoice[];
  files: readonly CallFile[];
  callId: string;
  busy: boolean;
  refusal: string | undefined;
  newId: () => string;
  onJudge: (input: JudgementInput) => Promise<boolean>;
  onOpenPage: (page: PageRef, words: string) => void;
  onClose: () => void;
}) {
  const [form, setForm] = useState<JudgeForm>({
    outcome: startOutcome,
    why: "",
    sourceKind: evidence.length > 0 ? "EVIDENCE" : "PERSON",
    evidenceId: evidence.at(0)?.id ?? "",
    url: "",
    page: "",
    quote: "",
  });
  const [problem, setProblem] = useState<string>();

  function set<Field extends keyof JudgeForm>(
    field: Field,
    value: JudgeForm[Field],
  ) {
    setForm((before) => ({ ...before, [field]: value }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setProblem(undefined);
    const input = judgementInput(condition.id, form, {
      id: newId(),
      now: new Date().toISOString(),
    });
    if (!input.ok) {
      setProblem(PROBLEMS[input.problem]);
      return;
    }
    if (await onJudge(input.value)) onClose();
  }

  const sourceNeeded = form.outcome !== "" && needsSource(form.outcome);

  return (
    <Dialog
      title={fill(text.judgeTitle, { number: condition.number })}
      close={onClose}
    >
      <form className="gm-stack" onSubmit={(event) => void submit(event)}>
        <Refused message={problem ?? refusal} />
        <p className="gm-call-question">
          {fill(text.judgeQuestion, { company: companyName })}
        </p>
        <p>{condition.text}</p>
        <QuoteBlock
          quote={condition.source}
          files={files}
          callId={callId}
          onOpenPage={onOpenPage}
        />

        <fieldset className="gm-call-fieldset">
          <legend>{text.judgeOutcome}</legend>
          <div className="gm-call-choices">
            {OUTCOMES.map((outcome) => {
              const [label, , Icon] = conditionOutcomes[outcome];
              return (
                <label key={outcome} className="gm-call-choice">
                  <input
                    type="radio"
                    name="gm-call-outcome"
                    checked={form.outcome === outcome}
                    onChange={() => set("outcome", outcome)}
                  />
                  <Icon size={16} aria-hidden />
                  {label}
                </label>
              );
            })}
          </div>
        </fieldset>

        <label>
          {text.judgeWhy}
          <textarea
            rows={2}
            required
            value={form.why}
            placeholder={text.judgeWhyHint}
            onChange={(e) => set("why", e.target.value)}
          />
        </label>

        <fieldset className="gm-call-fieldset">
          <legend>{text.judgeSource}</legend>
          <p className="gm-note">
            {sourceNeeded ? text.judgeSourceNeeded : text.judgeSourceOptional}
          </p>
          <label>
            {text.judgeSourceKind}
            <select
              value={form.sourceKind}
              onChange={(e) =>
                set("sourceKind", e.target.value as JudgeSourceKind)
              }
            >
              {SOURCE_KINDS.map(([kind, label]) => (
                <option key={kind} value={kind}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {form.sourceKind === "EVIDENCE" && (
            <div className="gm-call-grid">
              <label>
                {text.judgeEvidence}
                <select
                  value={form.evidenceId}
                  onChange={(e) => set("evidenceId", e.target.value)}
                >
                  {evidence.length === 0 && (
                    <option value="">{text.judgeNoEvidenceFiles}</option>
                  )}
                  {evidence.map((file) => (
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
                  value={form.page}
                  onChange={(e) => set("page", e.target.value)}
                />
              </label>
            </div>
          )}
          {form.sourceKind === "WEB" && (
            <label>
              {text.fieldLink}
              <input
                type="url"
                inputMode="url"
                value={form.url}
                onChange={(e) => set("url", e.target.value)}
              />
            </label>
          )}
          {form.sourceKind !== "NONE" && (
            <label>
              {form.sourceKind === "PERSON"
                ? text.judgePersonNote
                : text.judgeSourceWords}
              <textarea
                rows={2}
                value={form.quote}
                onChange={(e) => set("quote", e.target.value)}
              />
            </label>
          )}
        </fieldset>

        <p className="gm-note">{text.judgeSignedNote}</p>
        <div className="gm-actions">
          <Button onClick={onClose} disabled={busy}>
            {strings.common.cancel}
          </Button>
          <Button type="submit" kind="primary" disabled={busy}>
            {busy ? strings.common.saving : text.judgeSave}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
