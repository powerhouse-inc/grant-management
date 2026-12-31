import { usePHToast, useRenownAuth } from "@powerhousedao/reactor-browser";
import { Plus, ShieldAlert, Trash2, UserRound } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  LEVELS,
  lockOf,
  peopleWithoutEdit,
  readAddress,
  rosterRows,
  type Answer,
  type Grant,
  type Level,
  type RosterRow,
} from "../../kit/access/access.js";
import { fill } from "../../lib/call/text.js";
import { formatDayHere } from "../../lib/dates.js";
import type { SettingsPerson } from "../../lib/settings.js";
import { Button, Callout, Dialog, Panel } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import { plainError } from "../../kit/plain-words/plain-error.js";
import { askGrants, grantAccess, revokeAccess } from "../access/accessApi.js";
import { useDriveBackend } from "../data/driveData.js";

const text = strings.settings;

type LoadState = "loading" | "ready" | "forbidden" | "error";

/** A person's name when the settings list knows their address. */
function nameOf(row: RosterRow, people: readonly SettingsPerson[]): string {
  return (
    people.find(
      (person) => person.address?.toLowerCase() === row.address.toLowerCase(),
    )?.name ?? row.short
  );
}

/** The words for a row the screen won't let you change or remove. */
function lockedBecause(
  row: RosterRow,
  rows: readonly RosterRow[],
): string | undefined {
  const lock = lockOf(row, rows);
  if (lock === "OWN") return text.accessOwnLocked;
  if (lock === "LAST_ADMIN") return text.accessLastAdminLocked;
  return undefined;
}

/**
 * Who may open and change this drive. The server answers only an admin of the
 * drive, so a view-only or edit member sees why the list is closed to them.
 */
export function AccessPanel({
  driveId,
  people,
}: {
  driveId: string;
  people: readonly SettingsPerson[];
}) {
  const backend = useDriveBackend();
  const auth = useRenownAuth();
  const toast = usePHToast();

  const [state, setState] = useState<LoadState>("loading");
  const [grants, setGrants] = useState<Grant[]>([]);
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);

  const [adding, setAdding] = useState(false);
  const [addressInput, setAddressInput] = useState("");
  const [levelInput, setLevelInput] = useState<Level>("WRITE");
  const [formError, setFormError] = useState<string>();

  const [removing, setRemoving] = useState<RosterRow | null>(null);
  const [removeError, setRemoveError] = useState<string>();

  const base = backend?.base;
  const applyAnswer = useCallback(
    (answer: Answer<{ documentAccess: { permissions: Grant[] } }>) => {
      if (answer.error !== undefined) {
        setProblem(
          answer.forbidden
            ? undefined
            : plainError(answer.error, "load who has access to this drive"),
        );
        setState(answer.forbidden ? "forbidden" : "error");
        return;
      }
      setProblem(undefined);
      setGrants(answer.data?.documentAccess.permissions ?? []);
      setState("ready");
    },
    [],
  );

  const reload = useCallback(async () => {
    if (!backend || !base || backend.driveId !== driveId) return;
    applyAnswer(await askGrants(base, driveId));
  }, [applyAnswer, backend, base, driveId]);

  useEffect(() => {
    if (!backend || !base || backend.driveId !== driveId) return;
    let live = true;
    void askGrants(base, driveId).then((answer) => {
      if (live) applyAnswer(answer);
    });
    return () => {
      live = false;
    };
  }, [applyAnswer, auth.address, backend, base, driveId]);

  const rows = rosterRows(grants, auth.address);
  // Everyone on the people list needs Edit here to work on grants.
  const withoutEdit =
    state === "ready" ? peopleWithoutEdit(people, grants) : [];

  async function giveEdit(address: string) {
    if (!base || busy) return;
    setProblem(undefined);
    setBusy(true);
    const answer = await grantAccess(base, driveId, address, "WRITE");
    setBusy(false);
    if (answer.error !== undefined) {
      const why = plainError(answer.error, "change who has access");
      setProblem(why);
      toast?.(why, { type: "error" });
      return;
    }
    toast?.(text.accessSaved, { type: "success" });
    await reload();
  }

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    if (!base) return;
    setFormError(undefined);
    const parsed = readAddress(addressInput);
    if ("problem" in parsed) {
      setFormError(parsed.problem);
      return;
    }
    setBusy(true);
    const answer = await grantAccess(base, driveId, parsed.address, levelInput);
    setBusy(false);
    if (answer.error !== undefined) {
      setFormError(plainError(answer.error, "change who has access"));
      return;
    }
    setAdding(false);
    setAddressInput("");
    toast?.(text.accessSaved, { type: "success" });
    await reload();
  }

  async function handleLevel(row: RosterRow, next: Level) {
    if (!base || busy || row.level === next || lockedBecause(row, rows)) return;
    setProblem(undefined);
    setBusy(true);
    const answer = await grantAccess(base, driveId, row.address, next);
    setBusy(false);
    if (answer.error !== undefined) {
      const why = plainError(answer.error, "change who has access");
      setProblem(why);
      toast?.(why, { type: "error" });
      return;
    }
    toast?.(text.accessSaved, { type: "success" });
    await reload();
  }

  async function handleRemove() {
    if (!base || !removing || lockedBecause(removing, rows)) return;
    setRemoveError(undefined);
    setBusy(true);
    const answer = await revokeAccess(base, driveId, removing.address);
    setBusy(false);
    if (answer.error !== undefined) {
      setRemoveError(plainError(answer.error, "change who has access"));
      return;
    }
    setRemoving(null);
    toast?.(text.accessRemoved, { type: "success" });
    await reload();
  }

  return (
    <Panel className="gm-stack">
      <div className="gm-between gm-settings-head">
        <div>
          <h2>{text.accessHeading}</h2>
          <p className="gm-note">{text.accessNote}</p>
        </div>
        {state === "ready" && (
          <Button
            kind="primary"
            disabled={busy}
            onClick={() => {
              setAddressInput("");
              setLevelInput("WRITE");
              setFormError(undefined);
              setAdding(true);
            }}
          >
            <Plus size={16} aria-hidden />
            {text.accessAdd}
          </Button>
        )}
      </div>

      {problem !== undefined && (
        <Callout
          tone="red"
          role="alert"
          icon={<ShieldAlert size={18} aria-hidden />}
        >
          {problem}
        </Callout>
      )}

      {state === "loading" && (
        <p className="gm-note" role="status">
          {text.accessLoading}
        </p>
      )}
      {state === "forbidden" && (
        <>
          <p className="gm-note">{text.accessAdminOnly}</p>
          <p className="gm-note">{text.accessPeopleNeedEdit}</p>
        </>
      )}
      {withoutEdit.length > 0 && (
        <Callout
          tone="amber"
          role="status"
          icon={<ShieldAlert size={18} aria-hidden />}
          title={text.accessPeopleWithoutEditTitle}
        >
          <ul className="gm-plain-list">
            {withoutEdit.map((person) => (
              <li key={person.address} className="gm-between">
                <span>
                  <strong>{person.name}</strong>{" "}
                  <span className="gm-note">
                    {person.level === null
                      ? text.accessNoGrant
                      : fill(text.accessOnlyLevel, {
                          level: strings.access.levels[person.level],
                        })}
                  </span>
                </span>
                <Button
                  disabled={busy}
                  onClick={() => void giveEdit(person.address)}
                >
                  {fill(text.accessGiveEdit, { who: person.name })}
                </Button>
              </li>
            ))}
          </ul>
        </Callout>
      )}
      {state === "error" && problem === undefined && (
        <Callout
          tone="red"
          role="alert"
          icon={<ShieldAlert size={18} aria-hidden />}
        >
          {text.accessUnavailable}
        </Callout>
      )}
      {state === "ready" && rows.length === 0 && (
        <p className="gm-note">{text.accessEmpty}</p>
      )}

      {state === "ready" && rows.length > 0 && (
        <div className="gm-settings-rows">
          {rows.map((row) => {
            const name = nameOf(row, people);
            const locked = lockedBecause(row, rows);
            return (
              <article key={row.address} className="gm-list-item gm-stack-sm">
                <div className="gm-between">
                  <div className="gm-stack-sm" style={{ gap: "2px" }}>
                    <div className="gm-row gm-wrap-row">
                      <UserRound size={15} aria-hidden />
                      <strong>{name}</strong>
                      {name !== row.short && (
                        <span className="gm-mono gm-note">{row.short}</span>
                      )}
                      {row.isYou && (
                        <span className="gm-badge" data-tone="slate">
                          {strings.access.you}
                        </span>
                      )}
                    </div>
                    <p className="gm-note">
                      {fill(text.accessAdded, {
                        day: formatDayHere(row.grantedAt),
                        by: row.grantedBy,
                      })}
                    </p>
                    {locked !== undefined && (
                      <p className="gm-note">{locked}</p>
                    )}
                  </div>
                  <div className="gm-row gm-wrap-row gm-settings-actions">
                    <select
                      aria-label={fill(text.accessLevelFor, {
                        who: name,
                      })}
                      disabled={busy || locked !== undefined}
                      value={row.level}
                      onChange={(e) =>
                        void handleLevel(row, e.target.value as Level)
                      }
                    >
                      {LEVELS.map((level) => (
                        <option key={level} value={level}>
                          {strings.access.levels[level]}
                        </option>
                      ))}
                    </select>
                    <Button
                      kind="danger"
                      disabled={busy || locked !== undefined}
                      onClick={() => {
                        setRemoveError(undefined);
                        setRemoving(row);
                      }}
                    >
                      <Trash2 size={15} aria-hidden />
                      {text.accessRemove}
                    </Button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {adding && (
        <Dialog title={text.accessAddTitle} close={() => setAdding(false)}>
          <form className="gm-stack" onSubmit={(e) => void handleAdd(e)}>
            {formError !== undefined && (
              <Callout
                tone="red"
                role="alert"
                icon={<ShieldAlert size={18} aria-hidden />}
              >
                {formError}
              </Callout>
            )}
            <label>
              {text.accessAddressLabel}
              <input
                type="text"
                required
                className="gm-mono"
                value={addressInput}
                placeholder={text.accessAddressPlaceholder}
                onChange={(e) => setAddressInput(e.target.value)}
              />
            </label>
            <label>
              {text.accessLevelLabel}
              <select
                value={levelInput}
                onChange={(e) => setLevelInput(e.target.value as Level)}
              >
                {LEVELS.map((level) => (
                  <option key={level} value={level}>
                    {strings.access.levels[level]}
                  </option>
                ))}
              </select>
              <span className="gm-note">{text.accessLevelHint}</span>
            </label>
            <div className="gm-actions">
              <Button disabled={busy} onClick={() => setAdding(false)}>
                {strings.common.cancel}
              </Button>
              <Button type="submit" kind="primary" disabled={busy}>
                {busy ? strings.common.saving : text.accessAdd}
              </Button>
            </div>
          </form>
        </Dialog>
      )}

      {removing !== null && (
        <Dialog title={text.accessRemoveTitle} close={() => setRemoving(null)}>
          <div className="gm-stack">
            {removeError !== undefined && (
              <Callout
                tone="red"
                role="alert"
                icon={<ShieldAlert size={18} aria-hidden />}
              >
                {removeError}
              </Callout>
            )}
            <p>
              {fill(text.accessRemoveBody, {
                who: nameOf(removing, people),
              })}
            </p>
            <div className="gm-actions">
              <Button disabled={busy} onClick={() => setRemoving(null)}>
                {strings.common.cancel}
              </Button>
              <Button
                kind="danger"
                disabled={busy}
                onClick={() => void handleRemove()}
              >
                <Trash2 size={15} aria-hidden />
                {text.accessRemove}
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </Panel>
  );
}
