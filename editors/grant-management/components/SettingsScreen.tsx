import { useMemo, useState } from "react";
import type { FormEvent } from "react";
import {
  useDrives,
  usePHToast,
  useRenownAuth,
} from "@powerhousedao/reactor-browser";
import { generateId } from "document-model";
import type { ActionOf, DocumentOf, GlobalStateOf } from "document-model";
import { GrantApplication } from "document-models/grant-application";
import { GrantSettings } from "document-models/grant-settings";
import {
  CircleCheck,
  CircleMinus,
  LockKeyhole,
  Pencil,
  Plus,
  Shield,
  ShieldAlert,
  Sparkles,
  Trash2,
  TriangleAlert,
  User,
  UserCheck,
} from "lucide-react";
import { fill } from "../lib/call/text.js";
import { currentMonthUtc, formatDay, formatDayHere } from "../lib/dates.js";
import { formatDispatchErrors } from "../lib/errors.js";
import {
  canRemovePerson,
  canSavePerson,
  displayActor,
  isValidEmail,
  isValidEthereumAddress,
  nextMonthStart,
  planPeopleChange,
  shortAddress,
  spendingState,
} from "../lib/settings.js";
import type { PeopleChange, PeoplePlan } from "../lib/settings.js";
import {
  VAULT_APP_ID,
  vaultChoice,
  type DriveLike,
} from "../lib/vault/choice.js";
import { useServerVaults } from "../lib/vault/use-vault.js";
import { Button, Callout, Dialog, Panel } from "../ui/components.js";
import { strings } from "../ui/strings.js";
import { euros } from "../ui/vocabulary.js";
import { useDriveDocuments, useDriveWrite, useEditorRecord } from "./data/driveData.js";
import { AccessPanel } from "./settings/AccessPanel.js";
import { PowerBdPanel } from "./settings/PowerBdPanel.js";
import { SourcesPanel } from "./settings/SourcesPanel.js";
import { VaultTopicsPanel } from "./settings/VaultTopicsPanel.js";

type SettingsDocument = DocumentOf<typeof GrantSettings>;
type SettingsAction = ActionOf<typeof GrantSettings>;
type SettingsState = GlobalStateOf<typeof GrantSettings>;
type Person = SettingsState["people"][number];
type KeptItem = SettingsState["keptFromModels"][number];

/** An application that did not take the new people list, and why. */
type PeopleRefusal = { id: string; name: string; message: string };

type SettingsScreenProps = {
  driveId: string;
  settingsDoc: SettingsDocument;
};

export function SettingsScreen({ driveId, settingsDoc }: SettingsScreenProps) {
  const [liveDoc, dispatch] = useEditorRecord<SettingsDocument, SettingsAction>(settingsDoc);
  const write = useDriveWrite();
  const auth = useRenownAuth();
  const toast = usePHToast();
  const signedIn = Boolean(auth.address);

  const state = liveDoc.state.global;
  const driveDocuments = useDriveDocuments();
  // Every application keeps its own copy of the people list.
  const applications = useMemo(
    () =>
      (driveDocuments ?? [])
        .filter(GrantApplication.utils.isDocumentOfType)
        .map((doc) => ({
          id: doc.header.id,
          name: doc.header.name.trim() || strings.company.untitledApplication,
          people: doc.state.global.people,
        })),
    [driveDocuments],
  );

  // The jobs count spending by the UTC month, so this screen does too.
  const currentMonth = currentMonthUtc();
  const spending = spendingState(
    state.spending,
    state.monthlyLimitEur,
    currentMonth,
  );
  const spentThisMonth = spending.spent;
  const limitReached = spending.reached;
  const spendFillWidth =
    state.monthlyLimitEur <= 0
      ? 100
      : Math.min(
          100,
          Math.round((spentThisMonth / state.monthlyLimitEur) * 100),
        );

  const [error, setError] = useState<string>();

  const drives = useDrives();
  const serverVaults = useServerVaults();
  const vault = useMemo(() => {
    const found = new Map<string, DriveLike>();
    for (const drive of drives ?? []) found.set(drive.header.id, drive);
    for (const each of serverVaults.vaults ?? []) {
      found.set(each.id, {
        header: { id: each.id, meta: { preferredEditor: VAULT_APP_ID } },
        state: { global: { name: each.name } },
      });
    }
    return vaultChoice([...found.values()], driveId, state.vaultDriveId);
  }, [drives, serverVaults.vaults, driveId, state.vaultDriveId]);
  const vaultLoading = serverVaults.loading && serverVaults.vaults === undefined;

  // Draft values override the document state while the person is editing

  const [limitDraft, setLimitDraft] = useState<string | null>(null);
  const limitInput = limitDraft ?? String(state.monthlyLimitEur);

  // Dialogs: person add/edit, person remove, keep from models, allow again
  const [personDialog, setPersonDialog] = useState<
    { mode: "add" } | { mode: "edit"; person: Person } | null
  >(null);
  const [personName, setPersonName] = useState("");
  const [personAddress, setPersonAddress] = useState("");
  const [personEmail, setPersonEmail] = useState("");
  const [personMayDecide, setPersonMayDecide] = useState(false);
  const [personFormError, setPersonFormError] = useState<string>();

  const [removingPerson, setRemovingPerson] = useState<Person | null>(null);
  const [peopleBusy, setPeopleBusy] = useState(false);
  const [peopleRefusal, setPeopleRefusal] = useState<{
    change: PeopleChange;
    refused: PeopleRefusal[];
    settingsChanged: boolean;
  } | null>(null);

  const [keepDialogOpen, setKeepDialogOpen] = useState(false);
  const [keepDocId, setKeepDocId] = useState("");
  const [keepText, setKeepText] = useState("");
  const [keepFormError, setKeepFormError] = useState<string>();

  const [allowingItem, setAllowingItem] = useState<KeptItem | null>(null);

  function runAction(
    action: SettingsAction,
    onApplied?: () => void,
    onRejected?: (message: string) => void,
  ) {
    setError(undefined);
    dispatch(
      action,
      (errors) => {
        const message = formatDispatchErrors(errors, { signedIn });
        setError(message);
        onRejected?.(message);
        toast?.(message, { type: "error" });
      },
      (_nextDoc, { rejected }) => {
        if (rejected.length === 0) {
          toast?.(strings.settings.savedToast, { type: "success" });
          onApplied?.();
        }
      },
    );
  }

  function settingsActionFor(change: PeopleChange): SettingsAction {
    if (change.kind === "REMOVE") {
      return GrantSettings.actions.removePerson({ id: change.personId });
    }
    const { person } = change;
    return GrantSettings.actions.setPerson({
      id: person.id,
      name: person.name,
      address: person.address ?? undefined,
      email: person.email ?? undefined,
      mayDecide: person.mayDecide,
    });
  }

  /** Sends the new list to each application in turn, and gives back the ones that refused it. */
  async function sendPeople(plan: PeoplePlan): Promise<PeopleRefusal[]> {
    const refused: PeopleRefusal[] = [];
    for (const application of plan.applications) {
      const outcome: { message?: string } = {};
      try {
        await write.dispatchTo(
          GrantApplication.actions.setPeople({ people: plan.allowed }),
          application.id,
          (errors) => {
            outcome.message = formatDispatchErrors(errors, { signedIn });
          },
        );
      } catch (err) {
        outcome.message = formatDispatchErrors(
          [err instanceof Error ? err : new Error(String(err))],
          { signedIn },
        );
      }
      if (outcome.message !== undefined) {
        refused.push({ ...application, message: outcome.message });
      }
    }
    return refused;
  }

  /**
   * Changes the people list here and on every application. When someone
   * loses a right, the applications go first and the settings change only
   * once all of them took the new list: otherwise a closed application could
   * keep listing someone the settings no longer do. When rights are only
   * added, the settings go first, so a refusal here leaves nothing changed.
   */
  async function applyPeopleChange(
    change: PeopleChange,
    onApplied?: () => void,
    onRejected?: (message: string) => void,
  ) {
    // Every step below needs a decider's signature, so an unsigned try stops here with one message.
    if (!signedIn) {
      setError(strings.errors.signInRequired);
      onRejected?.(strings.errors.signInRequired);
      return;
    }
    const plan = planPeopleChange(state.people, change, applications);
    if (plan.nobodyMayDecide) {
      setError(strings.settings.lastDeciderNote);
      onRejected?.(strings.settings.lastDeciderNote);
      return;
    }
    if (!plan.takesAway) {
      runAction(
        settingsActionFor(change),
        () => {
          onApplied?.();
          if (plan.applications.length === 0) return;
          setPeopleBusy(true);
          void sendPeople(plan).then((refused) => {
            setPeopleBusy(false);
            if (refused.length > 0) {
              setPeopleRefusal({ change, refused, settingsChanged: true });
            }
          });
        },
        onRejected,
      );
      return;
    }
    setError(undefined);
    setPeopleBusy(true);
    const refused = await sendPeople(plan);
    setPeopleBusy(false);
    if (refused.length > 0) {
      onApplied?.();
      setPeopleRefusal({ change, refused, settingsChanged: false });
      return;
    }
    runAction(settingsActionFor(change), onApplied, onRejected);
  }

  function openAddPerson() {
    setPersonName("");
    setPersonAddress("");
    setPersonEmail("");
    setPersonMayDecide(false);
    setPersonFormError(undefined);
    setPersonDialog({ mode: "add" });
  }

  function openEditPerson(person: Person) {
    setPersonName(person.name);
    setPersonAddress(person.address ?? "");
    setPersonEmail(person.email ?? "");
    setPersonMayDecide(person.mayDecide);
    setPersonFormError(undefined);
    setPersonDialog({ mode: "edit", person });
  }

  function handleSavePerson(e: FormEvent) {
    e.preventDefault();
    if (!personDialog) return;
    setPersonFormError(undefined);

    const trimmedName = personName.trim();
    const trimmedAddress = personAddress.trim();
    const trimmedEmail = personEmail.trim();

    if (!trimmedName) {
      setPersonFormError(strings.firstRun.nameRequired);
      return;
    }
    if (trimmedAddress && !isValidEthereumAddress(trimmedAddress)) {
      setPersonFormError(strings.firstRun.invalidAddress);
      return;
    }
    if (trimmedEmail && !isValidEmail(trimmedEmail)) {
      setPersonFormError(strings.firstRun.invalidEmail);
      return;
    }

    const id =
      personDialog.mode === "edit" ? personDialog.person.id : generateId();
    const candidate = {
      id,
      name: trimmedName,
      address: trimmedAddress || null,
      email: trimmedEmail || null,
      mayDecide: personMayDecide,
    };

    if (!canSavePerson(state.people, candidate)) {
      setPersonFormError(strings.settings.lastDeciderNote);
      return;
    }

    void applyPeopleChange(
      { kind: "SAVE", person: candidate },
      () => setPersonDialog(null),
      (message) => setPersonFormError(message),
    );
  }

  function handleToggleMayDecide(person: Person, nextMayDecide: boolean) {
    if (
      !canSavePerson(state.people, {
        ...person,
        mayDecide: nextMayDecide,
      })
    ) {
      setError(strings.settings.lastDeciderNote);
      return;
    }
    void applyPeopleChange({
      kind: "SAVE",
      person: { ...person, mayDecide: nextMayDecide },
    });
  }

  function handleConfirmRemovePerson() {
    if (!removingPerson) return;
    void applyPeopleChange(
      { kind: "REMOVE", personId: removingPerson.id },
      () => setRemovingPerson(null),
    );
  }

  function handleKeepFromModels(e: FormEvent) {
    e.preventDefault();
    setKeepFormError(undefined);
    const trimmedDoc = keepDocId.trim();
    const trimmedText = keepText.trim();
    if (!trimmedDoc && !trimmedText) {
      setKeepFormError(strings.settings.keptNeedOne);
      return;
    }
    runAction(
      GrantSettings.actions.keepFromModels({
        id: generateId(),
        documentId: trimmedDoc || undefined,
        text: trimmedText || undefined,
        at: new Date().toISOString(),
      }),
      () => {
        setKeepDocId("");
        setKeepText("");
        setKeepDialogOpen(false);
      },
      (message) => setKeepFormError(message),
    );
  }

  function handleConfirmAllowAgain() {
    if (!allowingItem) return;
    runAction(
      GrantSettings.actions.allowToModels({ id: allowingItem.id }),
      () => setAllowingItem(null),
    );
  }

  function handleSaveLimit(e: FormEvent) {
    e.preventDefault();
    const parsed = Number(limitInput);
    if (!limitInput.trim() || !Number.isFinite(parsed) || parsed < 0) {
      setError(strings.settings.aiLimitInvalid);
      return;
    }
    runAction(GrantSettings.actions.setMonthlyLimit({ eur: parsed }), () => {
      setLimitDraft(null);
    });
  }

  return (
    <div className="gm-stack gm-settings-page">
      <div className="ds-title">
        <h1 tabIndex={-1}>{strings.settings.title}</h1>
      </div>

      {!signedIn && (
        <Callout tone="amber" icon={<TriangleAlert size={18} aria-hidden />}>
          {strings.common.signInNotice}
        </Callout>
      )}

      {error && (
        <Callout
          tone="red"
          role="alert"
          icon={<ShieldAlert size={18} aria-hidden />}
        >
          {error}
        </Callout>
      )}

      {/* People and who may decide */}
      <Panel className="gm-stack">
        <div className="gm-between">
          <div>
            <h2>{strings.settings.peopleHeading}</h2>
            <p className="gm-note">{strings.settings.peopleNote}</p>
            <p className="gm-note">{strings.settings.peopleSyncNote}</p>
          </div>
          <Button kind="primary" disabled={peopleBusy} onClick={openAddPerson}>
            <Plus size={16} aria-hidden />
            {strings.settings.addPerson}
          </Button>
        </div>

        {peopleBusy && (
          <p className="gm-note" role="status">
            {strings.settings.peopleSending}
          </p>
        )}

        <div className="gm-stack-sm">
          {state.people.map((person) => {
            const removable = canRemovePerson(state.people, person.id);
            const canDemote = canSavePerson(state.people, {
              ...person,
              mayDecide: false,
            });
            const isLastDecider = person.mayDecide && !canDemote;

            return (
              <article key={person.id} className="gm-list-item gm-stack-sm">
                <div className="gm-between">
                  <div className="gm-stack-sm" style={{ gap: "2px" }}>
                    <div className="gm-row gm-wrap-row">
                      <strong>{person.name}</strong>
                      <span
                        className="gm-badge"
                        data-tone={person.mayDecide ? "green" : "slate"}
                      >
                        {person.mayDecide ? (
                          <UserCheck size={14} aria-hidden />
                        ) : (
                          <User size={14} aria-hidden />
                        )}
                        {person.mayDecide
                          ? strings.settings.mayDecide
                          : strings.settings.preparesOnly}
                      </span>
                    </div>
                    <p className="gm-note">
                      <span className="gm-mono">
                        {person.address
                          ? shortAddress(person.address)
                          : strings.settings.noAddress}
                      </span>
                      {person.email ? ` · ${person.email}` : ""}
                    </p>
                  </div>

                  <div className="gm-row gm-wrap-row">
                    <label className="gm-check">
                      <input
                        type="checkbox"
                        checked={person.mayDecide}
                        disabled={isLastDecider || peopleBusy}
                        onChange={(e) =>
                          handleToggleMayDecide(person, e.target.checked)
                        }
                      />
                      {strings.settings.personMayDecideLabel}
                    </label>
                    <Button
                      disabled={peopleBusy}
                      onClick={() => openEditPerson(person)}
                    >
                      <Pencil size={15} aria-hidden />
                      {strings.common.edit}
                    </Button>
                    <Button
                      kind="danger"
                      disabled={!removable || peopleBusy}
                      onClick={() => setRemovingPerson(person)}
                    >
                      <Trash2 size={15} aria-hidden />
                      {strings.common.remove}
                    </Button>
                  </div>
                </div>
                {isLastDecider && (
                  <p className="gm-note">{strings.settings.lastDeciderNote}</p>
                )}
              </article>
            );
          })}
        </div>
      </Panel>

      <AccessPanel driveId={driveId} people={state.people} />

      <PowerBdPanel />

      {/* Knowledge vault */}
      <Panel className="gm-stack">
        <div>
          <h2>{strings.settings.vaultDriveHeading}</h2>
          <p className="gm-note">{strings.settings.vaultDriveNote}</p>
        </div>

        <label>
          {strings.settings.vaultFieldLabel}
          <select
            value={vault.value}
            disabled={vault.disabled || vaultLoading}
            onChange={(e) => {
              const next = e.target.value.trim();
              if (next === vault.value) return;
              runAction(
                GrantSettings.actions.setVaultDrive({
                  vaultDriveId: next || null,
                }),
              );
            }}
          >
            {vault.placeholder !== null && (
              <option value="">
                {vaultLoading ? strings.settings.vaultDriveSearching : vault.placeholder}
              </option>
            )}
            {vault.options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <span className="gm-note">
            {vaultLoading
              ? strings.settings.vaultDriveSearchingHelp
              : serverVaults.problem && !vault.value
                ? serverVaults.problem.message
                : vault.help}
          </span>
        </label>

        {state.vaultDriveId && (
          <div className="gm-row gm-wrap-row">
            <Button
              onClick={() =>
                runAction(
                  GrantSettings.actions.setVaultDrive({ vaultDriveId: null }),
                )
              }
            >
              {strings.settings.clearVaultDrive}
            </Button>
          </div>
        )}

        <p className="gm-note gm-row">
          <Shield size={15} aria-hidden />
          <span>{strings.settings.vaultReassure}</span>
        </p>
      </Panel>

      {/* Approved knowledge-vault topics, and what each other topic would open */}
      <VaultTopicsPanel
        vaultDriveId={state.vaultDriveId}
        approvedTopics={state.approvedTopics}
        keptFromModels={state.keptFromModels}
        onApprove={(topic, done) =>
          runAction(GrantSettings.actions.approveTopic({ topic }), done)
        }
        onWithdraw={(topic) =>
          runAction(GrantSettings.actions.withdrawTopic({ topic }))
        }
      />

      {/* What is kept from AI models */}
      <Panel className="gm-stack">
        <div className="gm-between">
          <div>
            <h2>{strings.settings.keptFromAiHeading}</h2>
            <p className="gm-note">{strings.settings.keptFromAiNote}</p>
          </div>
          <Button
            kind="primary"
            onClick={() => {
              setKeepDocId("");
              setKeepText("");
              setKeepFormError(undefined);
              setKeepDialogOpen(true);
            }}
          >
            <Plus size={16} aria-hidden />
            {strings.settings.keptAddButton}
          </Button>
        </div>

        {state.keptFromModels.length === 0 ? (
          <p className="gm-note">{strings.settings.keptEmpty}</p>
        ) : (
          <div className="gm-stack-sm">
            {state.keptFromModels.map((item) => (
              <article key={item.id} className="gm-between gm-list-item">
                <div className="gm-stack-sm" style={{ gap: "4px" }}>
                  <div className="gm-row gm-wrap-row">
                    <span className="gm-badge" data-tone="blue">
                      <LockKeyhole size={14} aria-hidden />
                      {strings.settings.keptFromAiHeading}
                    </span>
                    {item.documentId && (
                      <span className="gm-mono">
                        {strings.settings.keptDocumentPrefix}: {item.documentId}
                      </span>
                    )}
                  </div>
                  {item.text && <p>{item.text}</p>}
                  <p className="gm-note">
                    {strings.settings.keptAddedBy}{" "}
                    {displayActor(state.people, item.addedBy)} ·{" "}
                    {formatDayHere(item.addedAt)}
                  </p>
                </div>
                <Button onClick={() => setAllowingItem(item)}>
                  {strings.settings.keptAllowAgain}
                </Button>
              </article>
            ))}
          </div>
        )}
      </Panel>

      {!!state.pendingErasures?.length && (
        <Panel className="gm-stack">
          <h2>{strings.settings.erasureHeading}</h2>
          <p>{strings.settings.erasureHelp}</p>
          {state.pendingErasures.map((entry) => (
            <article
              key={entry.documentId}
              className="gm-stack-sm gm-list-item"
            >
              <strong>
                {entry.name} · {formatDayHere(entry.deletedAt)}
              </strong>
              <code style={{ overflowWrap: "anywhere" }}>
                {entry.documentId}
              </code>
              <p>{entry.why}</p>
              {signedIn &&
                state.people.some(
                  (person) =>
                    person.mayDecide &&
                    person.address?.toLowerCase() ===
                      auth.address?.toLowerCase(),
                ) && (
                  <Button
                    onClick={() => {
                      if (window.confirm(strings.settings.erasureConfirm))
                        runAction(
                          GrantSettings.actions.confirmErasure({
                            documentId: entry.documentId,
                          }),
                        );
                    }}
                  >
                    {strings.settings.erasureDone}
                  </Button>
                )}
            </article>
          ))}
        </Panel>
      )}

      {/* Sources we watch, kept on the server */}
      {driveId && <SourcesPanel driveId={driveId} />}

      {/* Suggestions on or off */}
      <Panel className="gm-stack">
        <div className="gm-between">
          <div>
            <h2>{strings.settings.suggestionsHeading}</h2>
            <p className="gm-note">{strings.settings.suggestionsNote}</p>
          </div>
          <span
            className="gm-badge"
            data-tone={state.suggesting ? "green" : "slate"}
          >
            {state.suggesting ? (
              <Sparkles size={14} aria-hidden />
            ) : (
              <CircleMinus size={14} aria-hidden />
            )}
            {state.suggesting
              ? strings.settings.suggestionsOn
              : strings.settings.suggestionsOff}
          </span>
        </div>

        <label className="gm-check gm-list-item">
          <input
            type="checkbox"
            checked={state.suggesting}
            onChange={(e) =>
              runAction(
                GrantSettings.actions.setSuggesting({ on: e.target.checked }),
              )
            }
          />
          <span>{strings.settings.suggestionsToggleLabel}</span>
        </label>
      </Panel>

      {/* Monthly AI spending limit and this month's spending */}
      <Panel className="gm-stack">
        <div className="gm-between">
          <div>
            <h2>{strings.settings.aiSpendHeading}</h2>
            <p className="gm-note">{strings.settings.aiSpendNote}</p>
          </div>
          <span
            className="gm-badge"
            data-tone={limitReached ? "amber" : "green"}
          >
            {limitReached ? (
              <TriangleAlert size={14} aria-hidden />
            ) : (
              <CircleCheck size={14} aria-hidden />
            )}
            {limitReached
              ? strings.settings.aiLimitReachedBadge
              : strings.settings.aiSpendWithinBadge}
          </span>
        </div>

        <div className="gm-between">
          <span>
            {strings.settings.spentThisMonth} ({currentMonth})
          </span>
          <strong className="gm-money">
            {euros(spentThisMonth)} {strings.common.of}{" "}
            {euros(state.monthlyLimitEur)}
          </strong>
        </div>

        {!limitReached && (
          <p className="gm-note">
            {fill(strings.settings.aiLeft, { left: euros(spending.left) })}
          </p>
        )}

        <div
          className="gm-meter"
          role="meter"
          aria-label={strings.settings.aiSpendHeading}
          aria-valuemin={0}
          aria-valuemax={state.monthlyLimitEur}
          aria-valuenow={spentThisMonth}
        >
          <div
            className="gm-meter-fill"
            data-limit={limitReached ? "reached" : "ok"}
            style={{ width: `${spendFillWidth}%` }}
          />
        </div>

        {limitReached && (
          <Callout
            tone="amber"
            role="status"
            icon={<TriangleAlert size={18} aria-hidden />}
            title={fill(strings.settings.aiLimitReachedTitle, {
              day: formatDay(nextMonthStart(currentMonth)),
            })}
          >
            <p>{strings.settings.aiLimitReachedBody}</p>
            <ul className="gm-plain-list">
              <li>{strings.settings.aiStopsSuggestions}</li>
              <li>{strings.settings.aiStopsDrafting}</li>
              <li>{strings.settings.aiStopsReview}</li>
            </ul>
            <p>{strings.settings.aiGoesOn}</p>
          </Callout>
        )}

        <form className="gm-inline-form" onSubmit={handleSaveLimit}>
          <label>
            {strings.settings.monthlyLimitLabel}
            <input
              type="number"
              min={0}
              step="any"
              inputMode="decimal"
              value={limitInput}
              onChange={(e) => setLimitDraft(e.target.value)}
            />
          </label>
          <Button type="submit" kind="primary">
            {strings.settings.saveLimit}
          </Button>
        </form>
      </Panel>

      {/* Dialog: Add or edit person */}
      {personDialog && (
        <Dialog
          title={
            personDialog.mode === "edit"
              ? strings.settings.editPersonTitle
              : strings.settings.addPersonTitle
          }
          close={() => setPersonDialog(null)}
        >
          <form className="gm-stack" onSubmit={handleSavePerson}>
            {personFormError && (
              <Callout
                tone="red"
                role="alert"
                icon={<ShieldAlert size={18} aria-hidden />}
              >
                {personFormError}
              </Callout>
            )}
            <label>
              {strings.settings.personNameLabel}
              <input
                type="text"
                required
                value={personName}
                placeholder={strings.firstRun.namePlaceholder}
                onChange={(e) => setPersonName(e.target.value)}
              />
            </label>
            <label>
              {strings.settings.personAddressLabel}
              <input
                type="text"
                className="gm-mono"
                value={personAddress}
                placeholder={strings.firstRun.addressPlaceholder}
                onChange={(e) => setPersonAddress(e.target.value)}
              />
              <span className="gm-note">{strings.firstRun.addressHint}</span>
            </label>
            <label>
              {strings.settings.personEmailLabel}
              <input
                type="email"
                value={personEmail}
                placeholder={strings.firstRun.emailPlaceholder}
                onChange={(e) => setPersonEmail(e.target.value)}
              />
            </label>
            <label className="gm-check">
              <input
                type="checkbox"
                checked={personMayDecide}
                onChange={(e) => setPersonMayDecide(e.target.checked)}
              />
              {strings.settings.personMayDecideLabel}
            </label>
            <div className="gm-actions">
              <Button onClick={() => setPersonDialog(null)}>
                {strings.common.cancel}
              </Button>
              <Button type="submit" kind="primary">
                {strings.common.save}
              </Button>
            </div>
          </form>
        </Dialog>
      )}

      {/* Dialog: Remove person */}
      {removingPerson && (
        <Dialog
          title={strings.settings.removePersonTitle}
          close={() => setRemovingPerson(null)}
        >
          <div className="gm-stack">
            <p>
              <strong>{removingPerson.name}</strong>
            </p>
            <p className="gm-note">{strings.settings.removePersonConfirm}</p>
            <p className="gm-note">{strings.settings.removePersonSteps}</p>
            <div className="gm-actions">
              <Button
                disabled={peopleBusy}
                onClick={() => setRemovingPerson(null)}
              >
                {strings.common.cancel}
              </Button>
              <Button
                kind="danger"
                disabled={peopleBusy}
                onClick={handleConfirmRemovePerson}
              >
                {peopleBusy ? strings.common.saving : strings.common.remove}
              </Button>
            </div>
          </div>
        </Dialog>
      )}

      {/* Dialog: applications that refused the new people list */}
      {peopleRefusal && (
        <Dialog
          title={strings.settings.peopleRefusedTitle}
          close={() => setPeopleRefusal(null)}
        >
          <div className="gm-stack">
            <Callout
              tone="red"
              role="alert"
              icon={<ShieldAlert size={18} aria-hidden />}
            >
              {peopleRefusal.settingsChanged
                ? strings.settings.peopleRefusedAfter
                : strings.settings.peopleRefusedBefore}
            </Callout>
            <ul className="gm-plain-list">
              {peopleRefusal.refused.map((refusal) => (
                <li key={refusal.id}>
                  <strong>{refusal.name}</strong>: {refusal.message}
                </li>
              ))}
            </ul>
            <p className="gm-note">{strings.settings.peopleRefusedWhy}</p>

            <div className="gm-actions">
              <Button onClick={() => setPeopleRefusal(null)}>
                {strings.common.close}
              </Button>

              <Button
                kind="primary"
                onClick={() => {
                  const { change, settingsChanged } = peopleRefusal;
                  setPeopleRefusal(null);
                  // The settings already hold the change: only the applications are sent to again.
                  if (settingsChanged) {
                    const plan = planPeopleChange(
                      state.people,
                      change,
                      applications,
                    );
                    setPeopleBusy(true);
                    void sendPeople(plan).then((refused) => {
                      setPeopleBusy(false);
                      if (refused.length > 0) {
                        setPeopleRefusal({ change, refused, settingsChanged });
                      }
                    });
                    return;
                  }
                  void applyPeopleChange(change);
                }}
              >
                {strings.common.tryAgain}
              </Button>
            </div>
          </div>
        </Dialog>
      )}

      {/* Dialog: Keep from AI models */}
      {keepDialogOpen && (
        <Dialog
          title={strings.settings.keptDialogTitle}
          close={() => setKeepDialogOpen(false)}
        >
          <form className="gm-stack" onSubmit={handleKeepFromModels}>
            {keepFormError && (
              <Callout
                tone="red"
                role="alert"
                icon={<ShieldAlert size={18} aria-hidden />}
              >
                {keepFormError}
              </Callout>
            )}
            <label>
              {strings.settings.keptDocumentIdLabel}
              <input
                type="text"
                className="gm-mono"
                value={keepDocId}
                placeholder={strings.settings.keptDocumentIdPlaceholder}
                onChange={(e) => setKeepDocId(e.target.value)}
              />
            </label>
            <label>
              {strings.settings.keptTextLabel}
              <textarea
                rows={3}
                value={keepText}
                placeholder={strings.settings.keptTextPlaceholder}
                onChange={(e) => setKeepText(e.target.value)}
              />
            </label>
            <div className="gm-actions">
              <Button onClick={() => setKeepDialogOpen(false)}>
                {strings.common.cancel}
              </Button>
              <Button type="submit" kind="primary">
                {strings.settings.keptAddButton}
              </Button>
            </div>
          </form>
        </Dialog>
      )}

      {/* Dialog: Allow kept item again */}
      {allowingItem && (
        <Dialog
          title={strings.settings.keptAllowConfirmTitle}
          close={() => setAllowingItem(null)}
        >
          <div className="gm-stack">
            <p className="gm-note">{strings.settings.keptAllowConfirmBody}</p>
            {allowingItem.documentId && (
              <p className="gm-mono">
                {strings.settings.keptDocumentPrefix}: {allowingItem.documentId}
              </p>
            )}
            {allowingItem.text && <p>{allowingItem.text}</p>}
            <div className="gm-actions">
              <Button onClick={() => setAllowingItem(null)}>
                {strings.common.cancel}
              </Button>
              <Button kind="primary" onClick={handleConfirmAllowAgain}>
                {strings.settings.keptAllowAgain}
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}
