import { useState } from "react";
import { generateId } from "document-model";
import {
  CircleCheck,
  Clock3,
  Info,
  Pencil,
  Plus,
  RefreshCw,
} from "lucide-react";
import { fill } from "../../lib/call/text.js";
import {
  PROFILE_KINDS,
  draftOf,
  linesOf,
  ownLine,
} from "../../lib/company-profile.js";
import type { DraftLine, ProfileLine } from "../../lib/company-profile.js";
import type { CompanyState } from "../../lib/companies.js";
import { formatDayTime, requestState } from "../../lib/dates.js";
import { vaultNoteLabel } from "../../lib/vault-notes.js";
import { Badge, Button, Callout, Panel } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import { profileChanges } from "../../ui/vocabulary.js";
import { VaultCitationName } from "../vault/VaultLink.js";
import { useVaultNotes } from "../data/useVaultNotes.js";

const text = strings.company.profile;

type ProfilePanelProps = {
  state: Pick<
    CompanyState,
    | "profile"
    | "proposedProfile"
    | "profileAskedAt"
    | "profileOutcome"
    | "profileLeftOut"
  >;
  /** The heading's id, so the section links can move to it. */
  headingId: string;
  nowMs: number;
  /** Only a person who may decide confirms what suggestions are based on. */
  mayDecide: boolean;
  hasVault: boolean;
  confirmedByName: string | null;
  onAsk: () => void;
  onConfirm: (lines: ProfileLine[]) => void;
  onDismiss: () => void;
  onLeaveOut: (noteId: string, leftOut: boolean) => void;
};

/**
 * What the company builds, has done and plans. The confirmed profile reads as
 * short lists, each line with its notes behind it. A proposal, or a person's
 * own correction, turns the same lists into a form in place, so nobody has to
 * hold one against the other from memory.
 */
export function ProfilePanel({
  state,
  headingId,
  nowMs,
  mayDecide,
  hasVault,
  confirmedByName,
  onAsk,
  onConfirm,
  onDismiss,
  onLeaveOut,
}: ProfilePanelProps) {
  const [editing, setEditing] = useState(false);
  const { profile, proposedProfile: proposed } = state;
  const lines = profile?.lines ?? [];
  const asked = requestState(state.profileAskedAt, nowMs);
  const outcome =
    asked === "NONE" && proposed == null ? outcomeText(state) : null;
  const leftOut = state.profileLeftOut ?? [];
  const names = useVaultNotes(leftOut);

  return (
    <section className="gm-co-section" aria-labelledby={headingId}>
      <div className="gm-between">
        <h2 id={headingId} tabIndex={-1}>
          {text.heading}
        </h2>
        {proposed == null && !editing ? (
          <div className="gm-row gm-wrap-row">
            {mayDecide ? (
              <Button onClick={() => setEditing(true)}>
                <Pencil size={15} aria-hidden />
                {lines.length === 0 ? text.write : text.edit}
              </Button>
            ) : null}
            {hasVault ? (
              <Button disabled={asked === "WAITING"} onClick={onAsk}>
                <RefreshCw size={15} aria-hidden />
                {lines.length === 0 ? text.read : text.readAgain}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>

      {asked === "WAITING" ? (
        <p className="gm-note" role="status">
          {fill(text.looking, { when: formatDayTime(state.profileAskedAt) })}
        </p>
      ) : null}
      {asked === "LATE" ? (
        <Callout
          tone="amber"
          role="status"
          icon={<Clock3 size={17} aria-hidden />}
        >
          {fill(text.didNotFinish, {
            when: formatDayTime(state.profileAskedAt),
          })}
        </Callout>
      ) : null}
      {outcome !== null ? (
        <Callout
          tone={outcome.tone}
          role="status"
          icon={<Info size={17} aria-hidden />}
        >
          {outcome.text}
        </Callout>
      ) : null}

      <Panel className="gm-stack gm-co-profile">
        {proposed != null || editing ? (
          <ProfileForm
            // A new proposal, or a note left out of it, starts the form afresh.
            key={
              proposed == null
                ? "edit"
                : `${proposed.at} ${proposed.lines.map((line) => line.id).join()}`
            }
            confirmed={lines}
            proposed={proposed?.lines ?? null}
            mayDecide={mayDecide}
            onConfirm={(kept) => {
              onConfirm(kept);
              setEditing(false);
            }}
            onCancel={() => {
              if (proposed != null) onDismiss();
              setEditing(false);
            }}
            onLeaveOut={(id) => onLeaveOut(id, true)}
          />
        ) : lines.length === 0 ? (
          <p className="gm-note">{hasVault ? text.empty : text.noVault}</p>
        ) : (
          <>
            {PROFILE_KINDS.map((kind) => {
              const ofKind = lines.filter((line) => line.kind === kind);
              return ofKind.length === 0 ? null : (
                <section className="gm-stack-sm" key={kind}>
                  <h3>{text.kinds[kind]}</h3>
                  <ul className="gm-points">
                    {ofKind.map((line) => (
                      <li key={line.id}>
                        <details>
                          <summary>{line.text}</summary>
                          <Notes
                            line={line}
                            onLeaveOut={
                              mayDecide ? (id) => onLeaveOut(id, true) : null
                            }
                          />
                        </details>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
            <p className="gm-note">
              {fill(text.confirmed, {
                who: confirmedByName ?? strings.company.aPerson,
                when: formatDayTime(profile?.confirmedAt),
              })}
            </p>
          </>
        )}

        {leftOut.length > 0 ? (
          <details>
            <summary>
              {leftOut.length === 1
                ? text.leftOutOne
                : fill(text.leftOutMany, { n: leftOut.length })}
            </summary>
            <ul className="gm-co-mini-list">
              {leftOut.map((id) => {
                const note = names.get(id);
                return (
                  <li key={id} className="gm-co-mini">
                    <span>
                      {note
                        ? vaultNoteLabel(note, strings.common.vaultFrom)
                        : text.unnamedNote}
                    </span>
                    {mayDecide ? (
                      <Button
                        kind="quiet"
                        onClick={() => onLeaveOut(id, false)}
                      >
                        {text.letIn}
                      </Button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </details>
        ) : null}
      </Panel>
    </section>
  );
}

function outcomeText(
  state: ProfilePanelProps["state"],
): { tone: "amber" | "blue"; text: string } | null {
  const outcome = state.profileOutcome;
  if (outcome == null) return null;
  const when = formatDayTime(outcome.at);
  if (outcome.outcome === "NOTHING_TO_READ") {
    return { tone: "amber", text: fill(text.nothingToRead, { when }) };
  }
  if (outcome.outcome === "STOPPED") {
    const reasons: Record<string, string> = strings.company.factsStopReasons;
    const why =
      outcome.reason != null && Object.hasOwn(reasons, outcome.reason)
        ? reasons[outcome.reason]
        : strings.company.factsStopUnknown;
    return { tone: "amber", text: fill(text.stopped, { when, why }) };
  }
  return {
    tone: "blue",
    text: fill(state.profile == null ? text.nothingFound : text.nothingNew, {
      when,
    }),
  };
}

/** The notes a line rests on, each with its words and a way to leave it out. */
function Notes({
  line,
  onLeaveOut,
}: {
  line: ProfileLine;
  onLeaveOut: ((noteId: string) => void) | null;
}) {
  const names = useVaultNotes(line.sources.map((source) => source.documentId));
  return (
    <ul className="gm-co-notes">
      {line.sources.map((source, index) => {
        const id = source.kind === "VAULT" ? source.documentId : null;
        const note = id == null ? undefined : names.get(id);
        const name =
          note === undefined
            ? id == null
              ? text.ownWords
              : text.unnamedNote
            : vaultNoteLabel(note, strings.common.vaultFrom);
        return (
          <li key={`${id ?? "own"}-${index}`} className="gm-co-source">
            <p className="gm-note">
              {id != null && note !== undefined ? (
                <VaultCitationName documentId={id} note={note} />
              ) : (
                name
              )}
              {id != null && onLeaveOut !== null ? (
                <>
                  {" "}
                  <button
                    type="button"
                    className="gm-co-link"
                    aria-label={fill(text.leaveOutNamed, { note: name })}
                    onClick={() => onLeaveOut(id)}
                  >
                    {text.leaveOut}
                  </button>
                </>
              ) : null}
            </p>
            {source.quote ? (
              <blockquote className="gm-co-quote">“{source.quote}”</blockquote>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function ProfileForm({
  confirmed,
  proposed,
  mayDecide,
  onConfirm,
  onCancel,
  onLeaveOut,
}: {
  confirmed: readonly ProfileLine[];
  /** Null when a person corrects the profile on their own. */
  proposed: readonly ProfileLine[] | null;
  mayDecide: boolean;
  onConfirm: (lines: ProfileLine[]) => void;
  onCancel: () => void;
  onLeaveOut: (noteId: string) => void;
}) {
  const [drafts, setDrafts] = useState<DraftLine[]>(() =>
    draftOf(confirmed, proposed ?? confirmed),
  );
  const kept = linesOf(drafts);
  const change = (id: string, next: Partial<DraftLine>) =>
    setDrafts((all) =>
      all.map((each) => (each.line.id === id ? { ...each, ...next } : each)),
    );

  return (
    <form
      className="gm-stack"
      onSubmit={(event) => {
        event.preventDefault();
        onConfirm(kept);
      }}
    >
      {proposed !== null ? (
        <div className="gm-stack-sm">
          <h3>
            {confirmed.length === 0 ? text.proposalFirst : text.proposalChange}
          </h3>
          <p className="gm-note">
            {mayDecide ? text.proposalNote : text.onlyDecider}
          </p>
        </div>
      ) : (
        <p className="gm-note">{text.editNote}</p>
      )}

      {PROFILE_KINDS.map((kind) => {
        const ofKind = drafts.filter((each) => each.line.kind === kind);
        return ofKind.length === 0 && !mayDecide ? null : (
          <fieldset className="gm-co-lines" key={kind} disabled={!mayDecide}>
            <legend>{text.kinds[kind]}</legend>
            {ofKind.map((each) => (
              <div
                className="gm-co-line"
                data-keep={each.keep}
                key={each.line.id}
              >
                <label className="gm-check">
                  <input
                    type="checkbox"
                    checked={each.keep}
                    onChange={(event) =>
                      change(each.line.id, { keep: event.target.checked })
                    }
                  />
                  <span className="gm-visually-hidden">{text.keep}</span>
                </label>
                <div className="gm-stack-sm">
                  {each.change === "SAME" || confirmed.length === 0 ? null : (
                    <Badge entry={profileChanges[each.change]} />
                  )}
                  <textarea
                    aria-label={fill(text.lineLabel, {
                      kind: text.kinds[kind],
                    })}
                    // The browser grows the box to its words; the rows are for one that can't.
                    rows={Math.ceil((each.text.length + 1) / 100)}
                    value={each.text}
                    disabled={!each.keep}
                    onChange={(event) =>
                      change(each.line.id, { text: event.target.value })
                    }
                  />
                  {each.before !== null ? (
                    <p className="gm-note">
                      {fill(text.before, { text: each.before })}
                    </p>
                  ) : null}
                  {each.line.sources.some((source) => source.quote) ? (
                    <details>
                      <summary>{text.why}</summary>
                      <Notes
                        line={each.line}
                        onLeaveOut={mayDecide ? onLeaveOut : null}
                      />
                    </details>
                  ) : null}
                </div>
              </div>
            ))}
            {mayDecide ? (
              <Button
                kind="quiet"
                className="gm-co-add"
                aria-label={fill(text.addLineTo, { kind: text.kinds[kind] })}
                onClick={() =>
                  setDrafts((all) => [
                    ...all,
                    ownLine(generateId(), kind, new Date().toISOString()),
                  ])
                }
              >
                <Plus size={15} aria-hidden />
                {text.addLine}
              </Button>
            ) : null}
          </fieldset>
        );
      })}

      {mayDecide ? (
        <>
          <div className="gm-actions">
            <Button onClick={onCancel}>
              {proposed === null ? strings.common.cancel : text.notNow}
            </Button>
            <Button kind="primary" type="submit" disabled={kept.length === 0}>
              <CircleCheck size={16} aria-hidden />
              {text.confirm}
            </Button>
          </div>
        </>
      ) : null}
    </form>
  );
}
