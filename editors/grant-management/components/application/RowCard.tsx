import { vaultNoteLabel } from "../../lib/vault-notes.js";
import { VaultCitationName } from "../vault/VaultLink.js";
import { useVaultNotes } from "../data/useVaultNotes.js";
import { DraftContext, draftKey, type Edit } from "./RowDrafts.js";
import { rowSnapshot } from "../../../../document-models/grant-application/v1/rules.js";
import { classifyEvidenceExpiry } from "../../lib/evidence.js";
import { todayHere } from "../../lib/dates.js";
import { useContext, useState } from "react";
import { generateId } from "document-model";
import { GrantApplication } from "document-models/grant-application";
import {
  CircleCheck,
  CircleMinus,
  ExternalLink,
  FilePenLine,
  FileText,
  GraduationCap,
  LockKeyhole,
  Paperclip,
  Plus,
  Quote,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { lessonsForKind } from "../../lib/application/after.js";
import type { AskedItem } from "../../lib/application/call.js";
import { fileName } from "../../lib/application/call.js";
import type { ChangeMark } from "../../lib/application/call-changes.js";
import { writeInHint } from "../../lib/application/language.js";
import {
  answerLength,
  draftAfterAnswer,
  questionsLeft,
  rowNeed,
} from "../../lib/application/rows.js";
import { citationOf } from "../../lib/application/sources.js";
import type { StatementDraft } from "../../lib/application/rows.js";
import { sameAnswer, toWriteInput } from "../../lib/application/rows.js";
import { rowCanChange } from "../../lib/application/stages.js";
import { fill } from "../../lib/application/text.js";
import type { Finding, Statement } from "../../lib/application/types.js";
import { formatDay, formatDayHere } from "../../lib/dates.js";
import {
  Button,
  ChangedBadge,
  EvidenceKindBadge,
  MakerBadge,
  RequirementKindBadge,
  RowStateBadge,
} from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import { isEvidenceKind, sourceKinds } from "../../ui/vocabulary.js";
import type { ScreenContext } from "./context.js";
import { FindingLine } from "./FindingLine.js";
import { evidenceTitle, itemLabel, itemText } from "./labels.js";
import {
  CallWords,
  LaptopOnly,
  PasteReminder,
  Problem,
  WhyOff,
} from "./parts.js";

const t = strings.application;

function limitsLine(item: AskedItem): string {
  const parts: string[] = [];
  if (item.limit !== null && item.limitUnit !== null) {
    parts.push(
      fill(t.rowLimit, {
        limit: item.limit,
        unit: t.units[item.limitUnit],
      }),
    );
  }
  if (item.copies !== null) {
    parts.push(fill(t.rowCopies, { copies: item.copies }));
  }
  if (item.maxAgeDays !== null) {
    parts.push(fill(t.rowMaxAge, { days: item.maxAgeDays }));
  }
  if (item.formats.length > 0) {
    parts.push(fill(t.rowFormats, { formats: item.formats.join(", ") }));
  }
  if (item.dueAt !== null) {
    parts.push(fill(t.rowDue, { day: formatDayHere(item.dueAt) }));
  }
  return parts.join(" · ");
}

/** The funder's form an item belongs in, when the call names one. */
function formLine(item: AskedItem, call: ScreenContext["call"]): string | null {
  if (item.formFileId === null) return null;
  const file = call?.files.find((each) => each.id === item.formFileId);
  return fill(t.rowForm, { form: file?.name ?? t.rowFormUnknown });
}

/** Where a statement comes from: each source with its file, page, words, link and the day it was seen. */
function StatementSources({
  ctx,
  statement,
}: {
  ctx: ScreenContext;
  statement: Statement;
}) {
  const vaultNotes = useVaultNotes(
    statement.sources.map((source) =>
      source.kind === "VAULT" ? source.documentId : null,
    ),
  );
  const citations = statement.sources.map((source) =>
    citationOf(source, {
      vaultNoteName: (id) => {
        const note = vaultNotes.get(id);
        return note ? vaultNoteLabel(note, strings.common.vaultFrom) : null;
      },
      evidenceName: (id) => {
        const entry = ctx.evidence.find((each) => each.id === id);
        return entry === undefined ? null : evidenceTitle(entry);
      },
      callFileName: (id) => fileName(ctx.call, id),
    }),
  );
  return (
    <details className="gm-app-details">
      <summary>
        {t.statementSource}{" "}
        {citations
          .map((each) => each.name ?? sourceKinds[each.kind])
          .join(" · ")}
      </summary>
      <div className="gm-stack-sm">
        {citations.map((each, index) => {
          const vaultId = statement.sources[index]?.documentId;
          const note =
            each.kind === "VAULT" && vaultId
              ? vaultNotes.get(vaultId)
              : undefined;
          return (
            <figure key={index} className="gm-citation">
              <figcaption className="gm-between gm-citation-head">
                <span className="gm-row gm-wrap-row">
                  <Quote size={14} aria-hidden />
                  <strong>{sourceKinds[each.kind]}</strong>
                  {note !== undefined && vaultId ? (
                    <VaultCitationName documentId={vaultId} note={note} />
                  ) : (
                    each.name !== null && <span>{each.name}</span>
                  )}
                  {each.page !== null && (
                    <span className="gm-note">
                      {strings.common.pageLabel} {each.page}
                    </span>
                  )}
                </span>
                <span className="gm-row gm-wrap-row gm-citation-meta">
                  <span className="gm-note">
                    {strings.common.seenOn} {formatDayHere(each.seenAt)}
                  </span>
                  {each.url !== null && (
                    <a
                      href={each.url}
                      target="_blank"
                      rel="noreferrer noopener"
                    >
                      <ExternalLink size={14} aria-hidden />{" "}
                      {t.statementOpenLink}
                    </a>
                  )}
                </span>
              </figcaption>
              {each.quote !== null && <blockquote>“{each.quote}”</blockquote>}
            </figure>
          );
        })}
      </div>
    </details>
  );
}

export function RowCard({
  ctx,
  item,
  findings,
  isTheQuestion,
  change,
  onChangeItem,
}: {
  ctx: ScreenContext;
  item: AskedItem;
  findings: readonly Finding[];
  /** True for the one row whose question is shown now. */
  isTheQuestion: boolean;
  /** Set while a change of the call to this item waits for a person. */
  change: ChangeMark | null;
  /** Opens the dialog that changes or removes an extra item. */
  onChangeItem: (item: AskedItem) => void;
}) {
  const { state, run } = ctx;
  const row = item.row;
  const { drafts, update } = useContext(DraftContext);
  const key = draftKey(ctx.applicationId, row.id);
  const held = drafts.get(key);
  const [opened, setEditing] = useState(false);
  const editing = opened || !!held?.edit;
  const answer = held?.answer?.text ?? "";
  const stale =
    held?.answer && rowSnapshot(held.answer.base) !== rowSnapshot(row);
  const setAnswer = (text: string) =>
    update(key, {
      answer: text ? { text, base: held?.answer?.base ?? row } : undefined,
    });
  const [problem, setProblem] = useState<string | null>(null);
  // The draft this row's answer asked for, said here while it is the one open.
  const [draftAskedAt, setDraftAskedAt] = useState<string | null>(null);
  const draftFromAnswer =
    draftAskedAt !== null &&
    state.draftAskedAt != null &&
    Date.parse(state.draftAskedAt) === Date.parse(draftAskedAt);

  // The row's stage first, then whether this visitor may change anything here.
  const off = rowCanChange(state, row) ?? ctx.allowed.person;
  const need = rowNeed(state, row, { aiOffered: ctx.aiOffered });
  const hasContent = row.statements.length > 0 || row.evidenceIds.length > 0;
  const confirmed = row.state === "CONFIRMED";
  const unconfirmed = row.state === "DRAFTED" || row.state === "ASKED";
  const length = answerLength(row.statements, item.limitUnit);
  const over =
    item.limit !== null && length.used !== null && length.used > item.limit;
  const lessons = lessonsForKind(ctx.lessons, item.kind).filter(
    (each) => each.applicationId !== ctx.applicationId,
  );
  const owner = ctx.people.find((each) => each.id === row.ownerId);
  const limits = limitsLine(item);
  const form = formLine(item, ctx.call);
  // A funder's item that no open request names yet waits for the request to be corrected.
  const funderItemWaits =
    off === "ROW_NOT_IN_REQUEST" &&
    item.asker === "FUNDER" &&
    !state.requests.some((request) => request.rowIds.includes(row.id));
  const whyLocked = funderItemWaits
    ? t.why.funderItemWaits
    : off === "ROW_NOT_IN_REQUEST"
      ? t.why.rowNotInRequest
      : off === "STAGE"
        ? t.whyStage.row
        : off === "SIGN_IN"
          ? t.why.signIn
          : off === "NOT_LISTED"
            ? t.why.notListed
            : "";

  async function send(
    action: Parameters<typeof run>[0],
    after?: () => void,
  ): Promise<void> {
    setProblem(null);
    const result = await run(action);
    if (result.ok) after?.();
    else setProblem(result.message);
  }

  /** Saves the answer, then asks for the draft that cites it once no question is left. */
  async function saveAnswer() {
    setProblem(null);
    const answered = await run(
      GrantApplication.actions.answerQuestion({
        rowId: row.id,
        expectedRow: rowSnapshot(row),
        answer: answer.trim(),
      }),
    );
    if (!answered.ok) {
      setProblem(answered.message);
      return;
    }
    setAnswer("");
    const ask = draftAfterAnswer(state, row.id, {
      aiOffered: ctx.aiOffered,
      draftOff: ctx.allowed.requestDraft,
      nowMs: Date.now(),
    });
    if (!ask) return;
    const at = new Date().toISOString();
    const asked = await run(GrantApplication.actions.requestDraft({ at }));
    if (asked.ok) setDraftAskedAt(at);
    else {
      setProblem(
        fill(t.draftAfterAnswersRefused, {
          why: asked.message ?? strings.errors.notSaved,
        }),
      );
    }
  }

  return (
    <article
      id={`gm-app-row-${row.id}`}
      tabIndex={-1}
      className={
        "gm-req-row gm-app-row" + (unconfirmed ? " gm-unconfirmed" : "")
      }
      data-confirmed={confirmed ? "true" : "false"}
      data-state={row.state}
    >
      <div className="gm-between gm-app-row-head">
        <div className="gm-row gm-wrap-row">
          {item.kind !== null && <RequirementKindBadge value={item.kind} />}
          {item.number !== null ? (
            <span className="gm-num" aria-label={itemLabel(item)}>
              {item.number}
            </span>
          ) : (
            <strong>{itemLabel(item)}</strong>
          )}
          <span className="gm-note">
            {row.mandatory ? t.rowMandatory : t.rowOptional}
          </span>
          {change !== null && <ChangedBadge version={change.version} />}
        </div>
        <RowStateBadge value={row.state} />
      </div>
      <h3>{itemText(item)}</h3>
      {item.gone && <p className="gm-note">{t.rowGone}</p>}
      {change !== null && (
        <p className="gm-note">
          {change.matched ? t.rowChanged : t.rowChangedUnmatched}
        </p>
      )}
      {limits !== "" && <p className="gm-note">{limits}</p>}
      {form !== null && (
        <p className="gm-note gm-row">
          <FileText size={14} aria-hidden />
          {form}
        </p>
      )}

      {item.source !== null && (
        <details className="gm-app-details">
          <summary>{t.rowFunderWords}</summary>
          <CallWords call={ctx.call} quote={item.source} />
        </details>
      )}

      {lessons.length > 0 && need !== "NOTHING" && (
        <details className="gm-app-details">
          <summary>
            <GraduationCap size={14} aria-hidden />{" "}
            {fill(t.rowLessons, { count: lessons.length })}
          </summary>
          <ul className="gm-app-list">
            {lessons.map((lesson) => (
              <li key={lesson.id}>{lesson.text}</li>
            ))}
          </ul>
        </details>
      )}

      {(row.state === "ASKED" && row.question != null) || held?.answer ? (
        isTheQuestion || held?.answer ? (
          <div className="gm-question-box">
            <div className="gm-between">
              <strong>{t.questionHeading}</strong>
              <MakerBadge value="MODEL" />
            </div>
            <p className="gm-question-prompt">{row.question}</p>
            {ctx.aiRule === "BANNED" && <PasteReminder />}
            <label>
              {t.answerLabel}
              <textarea
                rows={3}
                disabled={ctx.busy}
                value={answer}
                placeholder={t.answerPlaceholder}
                onChange={(event) => setAnswer(event.target.value)}
              />
            </label>
            {stale && <Latest item={item} />}
            <div className="gm-actions">
              {held?.answer && (
                <Button disabled={ctx.busy} onClick={() => setAnswer("")}>
                  {stale ? t.useSaved : strings.common.cancel}
                </Button>
              )}
              <Button
                kind="primary"
                disabled={
                  !row.question ||
                  answer.trim() === "" ||
                  ctx.busy ||
                  off !== null
                }
                onClick={() => void saveAnswer()}
              >
                {stale ? t.replaceRow : t.saveAnswer}
              </Button>
            </div>
          </div>
        ) : off === null ? (
          <p className="gm-note">{t.questionWaits}</p>
        ) : (
          <div className="gm-question-box">
            <div className="gm-between">
              <strong>{t.questionHeading}</strong>
              <MakerBadge value="MODEL" />
            </div>
            <p className="gm-question-prompt">{row.question}</p>
          </div>
        )
      ) : (
        row.question != null &&
        row.answer != null && (
          <dl className="gm-app-qa">
            <dt className="gm-row gm-wrap-row">
              {t.questionAsked}
              <MakerBadge value="MODEL" />
            </dt>
            <dd>{row.question}</dd>
            <dt>{t.questionAnswered}</dt>
            <dd>{row.answer}</dd>
          </dl>
        )
      )}
      {draftFromAnswer && (
        <p className="gm-note" role="status">
          {t.draftAfterAnswers}
        </p>
      )}

      {editing ? (
        <RowEditor
          ctx={ctx}
          item={item}
          close={() => {
            update(key, { edit: undefined });
            setEditing(false);
          }}
        />
      ) : (
        <>
          {row.statements.length > 0 && (
            <ol className="gm-app-statements">
              {row.statements.map((statement) => (
                <li key={statement.id} data-maker={statement.madeBy}>
                  <p className="gm-req-content">{statement.text}</p>
                  <div className="gm-row gm-wrap-row">
                    {statement.madeBy === "MODEL" && (
                      <>
                        <MakerBadge value="MODEL" />
                        {statement.edited && (
                          <span className="gm-note">{t.statementEdited}</span>
                        )}
                      </>
                    )}
                    {statement.sources.length > 0 && (
                      <StatementSources ctx={ctx} statement={statement} />
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}
          {row.statements.length > 0 && (
            <p
              className={"gm-note" + (over ? " gm-app-over" : "")}
              role={over ? "alert" : undefined}
            >
              {fill(t.rowLength, {
                characters: length.characters,
                words: length.words,
              })}
              {over && item.limit !== null && item.limitUnit !== null
                ? ` ${fill(t.rowOverLimit, {
                    limit: item.limit,
                    unit: t.units[item.limitUnit],
                  })}`
                : ""}
            </p>
          )}
          {row.evidenceIds.length > 0 && (
            <ul className="gm-app-files">
              {row.evidenceIds.map((evidenceId) => {
                const entry = ctx.evidence.find(
                  (each) => each.id === evidenceId,
                );
                const kind = entry?.state.kind;
                return (
                  <li key={evidenceId} className="gm-row gm-wrap-row">
                    <Paperclip size={14} aria-hidden />
                    <span>{evidenceTitle(entry)}</span>
                    {kind != null && isEvidenceKind(kind) && (
                      <EvidenceKindBadge value={kind} />
                    )}
                    {entry?.state.personal === true && (
                      <span className="gm-badge" data-tone="slate">
                        <LockKeyhole size={14} aria-hidden />
                        {t.evidencePersonal}
                      </span>
                    )}
                    {entry?.state.validUntil != null && (
                      <span className="gm-note">
                        {fill(t.evidenceExpires, {
                          day: formatDay(entry.state.validUntil),
                        })}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {!hasContent && row.state === "OPEN" && !draftFromAnswer && (
            <p className="gm-note">
              {need !== "DRAFT_AGAIN"
                ? t.rowEmpty
                : questionsLeft(state) && ctx.allowed.requestDraft === null
                  ? t.rowAnsweredDraftWaits
                  : t.rowAnsweredNoDraft}
            </p>
          )}
        </>
      )}

      {findings.length > 0 && (
        <div className="gm-stack-sm">
          {findings.map((finding) => (
            <FindingLine key={finding.id} ctx={ctx} finding={finding} />
          ))}
        </div>
      )}

      <Problem message={problem} />

      {!editing && (
        <div className="gm-actions gm-app-row-actions">
          {off === null && row.state !== "NOT_NEEDED" && (
            <LaptopOnly note={t.useLaptopWrite}>
              <Button disabled={ctx.busy} onClick={() => setEditing(true)}>
                <FilePenLine size={15} aria-hidden />
                {hasContent ? t.editItem : t.rowWrite}
              </Button>
            </LaptopOnly>
          )}
          {off === null && !row.mandatory && row.state !== "NOT_NEEDED" && (
            <Button
              disabled={ctx.busy}
              onClick={() =>
                void send(GrantApplication.actions.skipRow({ rowId: row.id }))
              }
            >
              <CircleMinus size={15} aria-hidden />
              {t.rowSkip}
            </Button>
          )}
          {off === null && (confirmed || row.state === "NOT_NEEDED") && (
            <Button
              disabled={ctx.busy}
              onClick={() =>
                void send(GrantApplication.actions.reopenRow({ rowId: row.id }))
              }
            >
              <RotateCcw size={15} aria-hidden />
              {t.rowReopen}
            </Button>
          )}
          {item.extraItem !== null && (
            <Button disabled={ctx.busy} onClick={() => onChangeItem(item)}>
              {t.extraChange}
            </Button>
          )}
          {off === null && need === "CONFIRM" && (
            <Button
              kind="primary"
              disabled={ctx.busy}
              onClick={() =>
                void send(
                  GrantApplication.actions.confirmRow({ rowId: row.id }),
                )
              }
            >
              <CircleCheck size={15} aria-hidden />
              {t.confirmRow}
            </Button>
          )}
        </div>
      )}
      {!confirmed && row.state !== "NOT_NEEDED" && <WhyOff text={whyLocked} />}

      <label className="gm-app-owner">
        <span className="gm-note">{t.rowOwner}</span>
        <select
          value={owner?.id ?? ""}
          disabled={ctx.busy || ctx.allowed.person !== null}
          onChange={(event) => {
            if (event.target.value === "") return;
            void send(
              GrantApplication.actions.assignRow({
                rowId: row.id,
                ownerId: event.target.value,
              }),
            );
          }}
        >
          <option value="" disabled>
            {t.rowOwnerNobody}
          </option>
          {ctx.people.map((person) => (
            <option key={person.id} value={person.id}>
              {person.name}
            </option>
          ))}
        </select>
      </label>
    </article>
  );
}

function Latest({ item }: { item: AskedItem }) {
  const { row } = item;
  return (
    <div role="alert" className="gm-stack-sm gm-app-newer gm-unconfirmed">
      <strong>{t.newerRow}</strong>
      {row.answer && <p>{row.answer}</p>}
      {row.statements.map((s) => (
        <p key={s.id}>{s.text}</p>
      ))}
      {!row.answer && !row.statements.length && <p>{t.savedEmpty}</p>}
    </div>
  );
}
type Draft = StatementDraft & { key: string };

/** Writing a row: its statements one by one, and the files that prove it. */
function RowEditor({
  ctx,
  item,
  close,
}: {
  ctx: ScreenContext;
  item: AskedItem;
  close: () => void;
}) {
  const writeIn = writeInHint(ctx.call?.languages ?? []);
  const row = item.row;
  const store = useContext(DraftContext);
  const key = draftKey(ctx.applicationId, row.id);
  const [initial] = useState<Edit>(() => ({
    base: row,
    drafts: row.statements.length
      ? row.statements.map(({ id, text }) => ({ key: id, id, text }))
      : [{ key: generateId(), id: null, text: "" }],
    evidenceIds: [...row.evidenceIds],
  }));
  const edit = store.drafts.get(key)?.edit ?? initial;
  const { base, drafts, evidenceIds } = edit;
  const setDrafts = (change: (before: Draft[]) => Draft[]) =>
    store.update(key, { edit: { ...edit, drafts: change(drafts) } });
  const setEvidenceIds = (change: (before: string[]) => string[]) =>
    store.update(key, { edit: { ...edit, evidenceIds: change(evidenceIds) } });
  const stale = rowSnapshot(row) !== rowSnapshot(base);
  const orphan = drafts.some(
    (d) =>
      d.id !== null &&
      d.text.trim() !== "" &&
      row.statements.find((s) => s.id === d.id)?.madeBy !==
        base.statements.find((s) => s.id === d.id)?.madeBy,
  );
  const today = todayHere(new Date(ctx.now));
  const [problem, setProblem] = useState<string | null>(null);

  const offered = [
    ...ctx.companyEvidence,
    // A file attached earlier stays in the list even when it now lives elsewhere, so it can be taken off.
    ...row.evidenceIds
      .filter((id) => !ctx.companyEvidence.some((each) => each.id === id))
      .map(
        (id) =>
          ctx.evidence.find((each) => each.id === id) ?? { id, state: null },
      ),
  ]
    .map((entry) => ({
      ...entry,
      expired:
        classifyEvidenceExpiry(entry.state?.validUntil, today) === "expired",
    }))
    .sort(
      (a, b) => Number(a.expired || !a.state) - Number(b.expired || !b.state),
    );
  const preview = answerLength(drafts, item.limitUnit);
  const over =
    item.limit !== null && preview.used !== null && preview.used > item.limit;

  function toggle(id: string, on: boolean) {
    setEvidenceIds((before) =>
      on ? [...before, id] : before.filter((each) => each !== id),
    );
  }

  async function save() {
    setProblem(null);
    if (orphan) return;
    if (sameAnswer(row, drafts, evidenceIds)) {
      close();
      return;
    }
    const result = await ctx.run(
      GrantApplication.actions.writeRow({
        expectedRow: rowSnapshot(row),
        ...toWriteInput(row, drafts, evidenceIds, {
          now: new Date().toISOString(),
          newId: generateId,
        }),
      }),
    );
    if (result.ok) close();
    else setProblem(result.message);
  }

  return (
    <div className="gm-stack-sm gm-app-editor">
      {ctx.aiRule === "BANNED" && <PasteReminder />}
      {writeIn !== null && <p className="gm-note">{writeIn}</p>}
      {row.state === "CONFIRMED" && (
        <p className="gm-note">{t.rowEditUnconfirms}</p>
      )}
      {drafts.map((draft, index) => {
        const stored = base.statements.find((each) => each.id === draft.id);
        return (
          <div key={draft.key} className="gm-stack-sm">
            <label>
              <span className="gm-row gm-wrap-row">
                {fill(t.statementLabel, { number: index + 1 })}
                {stored?.madeBy === "MODEL" && <MakerBadge value="MODEL" />}
              </span>
              <textarea
                rows={4}
                disabled={ctx.busy}
                value={draft.text}
                onChange={(event) =>
                  setDrafts((before) =>
                    before.map((each) =>
                      each.key === draft.key
                        ? { ...each, text: event.target.value }
                        : each,
                    ),
                  )
                }
              />
            </label>
            {stored?.madeBy === "MODEL" && (
              <p className="gm-note">{t.statementStaysMarked}</p>
            )}
            {drafts.length > 1 && (
              <div className="gm-actions">
                <Button
                  kind="quiet"
                  disabled={ctx.busy}
                  onClick={() =>
                    setDrafts((before) =>
                      before.filter((each) => each.key !== draft.key),
                    )
                  }
                >
                  <Trash2 size={15} aria-hidden />
                  {t.statementRemove}
                </Button>
              </div>
            )}
          </div>
        );
      })}
      <div className="gm-actions">
        <Button
          disabled={ctx.busy}
          onClick={() =>
            setDrafts((before) => [
              ...before,
              { key: generateId(), id: null, text: "" },
            ])
          }
        >
          <Plus size={15} aria-hidden />
          {t.statementAdd}
        </Button>
      </div>
      <p className={"gm-note" + (over ? " gm-app-over" : "")}>
        {fill(t.rowLength, {
          characters: preview.characters,
          words: preview.words,
        })}
        {over && item.limit !== null && item.limitUnit !== null
          ? ` ${fill(t.rowOverLimit, {
              limit: item.limit,
              unit: t.units[item.limitUnit],
            })}`
          : ""}
      </p>

      <fieldset disabled={ctx.busy} className="gm-fieldset">
        <legend>{t.evidenceAttach}</legend>
        {offered.length === 0 && <p className="gm-note">{t.evidenceNone}</p>}
        {offered.map((entry) => (
          <label key={entry.id} className="gm-check">
            <input
              type="checkbox"
              checked={evidenceIds.includes(entry.id)}
              onChange={(event) => toggle(entry.id, event.target.checked)}
            />
            <span>
              {entry.state === null
                ? t.evidenceGone
                : evidenceTitle({ id: entry.id, state: entry.state })}
              {entry.state?.validUntil != null && (
                <span className="gm-note">
                  {" "}
                  {fill(entry.expired ? t.evidenceExpired : t.evidenceExpires, {
                    day: formatDay(entry.state.validUntil),
                  })}
                </span>
              )}
              {entry.state?.personal === true && (
                <span className="gm-note"> · {t.evidencePersonal}</span>
              )}
            </span>
          </label>
        ))}
        <p className="gm-note">{t.evidenceUploadNote}</p>
      </fieldset>

      {stale && <Latest item={item} />}
      <Problem message={orphan ? t.orphanStatement : problem} />
      <div className="gm-actions">
        <Button disabled={ctx.busy} onClick={close}>
          {stale ? t.useSaved : strings.common.cancel}
        </Button>
        <Button
          kind="primary"
          disabled={
            ctx.busy ||
            orphan ||
            ctx.allowed.person !== null ||
            rowCanChange(ctx.state, row) !== null
          }
          onClick={() => void save()}
        >
          {ctx.busy ? strings.common.saving : stale ? t.replaceRow : t.saveEdit}
        </Button>
      </div>
    </div>
  );
}
