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
import { GrantCall } from "document-models/grant-call";
import { GrantCompany } from "document-models/grant-company";
import { GrantEvidence } from "document-models/grant-evidence";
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
import { readNumber } from "../lib/numbers.js";
import {
  addressTaken,
  canRemovePerson,
  canSavePerson,
  displayActor,
  earlierSpending,
  erasureReason,
  isValidEmail,
  isValidEthereumAddress,
  monthLabel,
  nextMonthStart,
  planPeopleChange,
  rightSentence,
  settingsRight,
  shortAddress,
  spendingState,
  takesRightsAway,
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
import {
  useDriveDocuments,
  useDriveWrite,
  useEditorRecord,
} from "./data/driveData.js";
import { AccessPanel } from "./settings/AccessPanel.js";
import { PowerBdPanel } from "./settings/PowerBdPanel.js";
import type { SettingsSection } from "../lib/routes.js";
import { SettingsSections } from "./settings/SettingsSections.js";
import { VaultTopicsPanel } from "./settings/VaultTopicsPanel.js";
import { ServerIdentityWarning } from "./ServerIdentityWarning.js";

type SettingsDocument = DocumentOf<typeof GrantSettings>;
type SettingsAction = ActionOf<typeof GrantSettings>;
type SettingsState = GlobalStateOf<typeof GrantSettings>;
type Person = SettingsState["people"][number];
type KeptItem = SettingsState["keptFromModels"][number];

/** An application that did not take the new people list, and why. */
type PeopleRefusal = { id: string; name: string; message: string };

/** What sending the new list to the applications came to. */
type PeopleSent = {
  refused: PeopleRefusal[];
  took: { id: string; name: string }[];
};

/** A drive document that may be kept from models, by kind and name. */
type KeepChoice = { id: string; label: string };

type SettingsScreenProps = {
  driveId: string;
  settingsDoc: SettingsDocument;
  /** Opens a call already in the drive, such as one a Power BD lead became. */
  onOpenCall: (callId: string) => void;
  /** The Switchboard's own address, or null when not known. */
  switchboardAddress?: string | null;
  /** The part to open on. People when absent. */
  section?: SettingsSection;
};

export function SettingsScreen({
  driveId,
  settingsDoc,
  onOpenCall,
  switchboardAddress = null,
  section,
}: SettingsScreenProps) {
  const [liveDoc, dispatch] = useEditorRecord<SettingsDocument, SettingsAction>(
    settingsDoc,
  );
  const write = useDriveWrite();
  const auth = useRenownAuth();
  const toast = usePHToast();
  const signedIn = Boolean(auth.address);

  const state = liveDoc.state.global;
  // Who may change what: the reducers check the signer, so the screen asks
  // the same of the person signed in, and says why a control is closed.
  const decideBlocked = rightSentence(
    settingsRight(state.people, auth.address, "DECIDER"),
  );
  const peopleBlocked = rightSentence(
    settingsRight(state.people, auth.address, "DECIDER", {
      peopleChange: true,
    }),
  );
  const personBlocked = rightSentence(
    settingsRight(state.people, auth.address, "PERSON"),
  );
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

  // The documents a person may keep from models, by kind and name.
  const keepChoices = useMemo((): KeepChoice[] => {
    const text = strings.settings;
    const kindOf = (doc: NonNullable<typeof driveDocuments>[number]) =>
      GrantCompany.utils.isDocumentOfType(doc)
        ? text.keptKindCompany
        : GrantEvidence.utils.isDocumentOfType(doc)
          ? text.keptKindEvidence
          : GrantApplication.utils.isDocumentOfType(doc)
            ? text.keptKindApplication
            : GrantCall.utils.isDocumentOfType(doc)
              ? text.keptKindCall
              : null;
    return (driveDocuments ?? [])
      .flatMap((doc) => {
        const kind = kindOf(doc);
        if (kind === null) return [];
        const name = doc.header.name.trim() || doc.header.id;
        return [{ id: doc.header.id, label: `${kind} · ${name}` }];
      })
      .toSorted((a, b) => a.label.localeCompare(b.label));
  }, [driveDocuments]);
  const keptName = (documentId: string) =>
    keepChoices.find((choice) => choice.id === documentId)?.label ??
    strings.settings.keptDocumentGone;

  // The jobs count spending by the UTC month, so this screen does too.
  const currentMonth = currentMonthUtc();
  const spending = spendingState(
    state.spending,
    state.monthlyLimitEur,
    currentMonth,
  );
  const spentThisMonth = spending.spent;
  const earlier = earlierSpending(state.spending, currentMonth);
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
  const vaultLoading =
    serverVaults.loading && serverVaults.vaults === undefined;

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
  const [demotingPerson, setDemotingPerson] = useState<Person | null>(null);
  const [peopleBusy, setPeopleBusy] = useState(false);
  const [peopleRefusal, setPeopleRefusal] = useState<
    | (PeopleSent & {
        change: PeopleChange;
        settingsChanged: boolean;
      })
    | null
  >(null);
  // A vault change waiting for the choice of what happens to the approved topics.
  const [vaultChange, setVaultChange] = useState<{
    next: string | null;
  } | null>(null);
  const [erasing, setErasing] = useState<string | null>(null);

  const [keepDialogOpen, setKeepDialogOpen] = useState(false);
  const [keepDocId, setKeepDocId] = useState("");
  const [keepText, setKeepText] = useState("");
  const [keepFormError, setKeepFormError] = useState<string>();

  const [allowingItem, setAllowingItem] = useState<KeptItem | null>(null);

  function runAction(
    action: SettingsAction | SettingsAction[],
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

  /** Sends the new list to each application in turn: the ones that took it and the ones that refused it. */
  async function sendPeople(plan: PeoplePlan): Promise<PeopleSent> {
    const refused: PeopleRefusal[] = [];
    const took: PeopleSent["took"] = [];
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
      } else {
        took.push(application);
      }
    }
    return { refused, took };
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
    // Every step below needs a decider's signature: someone who can't sign
    // as one stops here, before any application is written to.
    if (peopleBlocked !== undefined) {
      setError(peopleBlocked);
      onRejected?.(peopleBlocked);
      return;
    }
    // The model checks the settings action as it is built. Built first, a
    // value it refuses stops everything before any application changes.
    let settingsAction: SettingsAction;
    try {
      settingsAction = settingsActionFor(change);
    } catch {
      setError(strings.firstRun.personInvalid);
      onRejected?.(strings.firstRun.personInvalid);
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
        settingsAction,
        () => {
          onApplied?.();
          if (plan.applications.length === 0) return;
          setPeopleBusy(true);
          void sendPeople(plan).then((sent) => {
            setPeopleBusy(false);
            if (sent.refused.length > 0) {
              setPeopleRefusal({ change, ...sent, settingsChanged: true });
            }
          });
        },
        onRejected,
      );
      return;
    }
    setError(undefined);
    setPeopleBusy(true);
    const sent = await sendPeople(plan);
    setPeopleBusy(false);
    if (sent.refused.length > 0) {
      onApplied?.();
      setPeopleRefusal({ change, ...sent, settingsChanged: false });
      return;
    }
    runAction(settingsAction, onApplied, onRejected);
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
    const editingId =
      personDialog.mode === "edit" ? personDialog.person.id : undefined;
    // Who signed is found by address, so two people can't share one.
    if (addressTaken(state.people, trimmedAddress, editingId)) {
      setPersonFormError(strings.settings.addressTaken);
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
    const change: PeopleChange = {
      kind: "SAVE",
      person: { ...person, mayDecide: nextMayDecide },
    };
    // Taking the right to decide away reaches every application: asked first.
    if (takesRightsAway(state.people, change)) {
      setDemotingPerson(person);
      return;
    }
    void applyPeopleChange(change);
  }

  function handleConfirmDemote() {
    if (!demotingPerson) return;
    void applyPeopleChange(
      { kind: "SAVE", person: { ...demotingPerson, mayDecide: false } },
      () => setDemotingPerson(null),
      () => setDemotingPerson(null),
    );
  }

  /** Changes the vault; with approved topics, asks first what happens to them. */
  function chooseVault(next: string | null) {
    if (state.approvedTopics.length > 0 && state.vaultDriveId) {
      setVaultChange({ next });
      return;
    }
    runAction(GrantSettings.actions.setVaultDrive({ vaultDriveId: next }));
  }

  function handleVaultChange(withdraw: boolean) {
    if (!vaultChange) return;
    const actions: SettingsAction[] = [
      GrantSettings.actions.setVaultDrive({ vaultDriveId: vaultChange.next }),
      ...(withdraw
        ? state.approvedTopics.map((topic) =>
            GrantSettings.actions.withdrawTopic({ topic }),
          )
        : []),
    ];
    runAction(
      actions,
      () => setVaultChange(null),
      () => setVaultChange(null),
    );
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
    // "1,500", "1 500" and "1.500,50" are read as people write them.
    const read = readNumber(limitInput, "AMOUNT");
    if (!read.ok || read.value === null) {
      setError(strings.settings.aiLimitInvalid);
      return;
    }
    runAction(
      GrantSettings.actions.setMonthlyLimit({ eur: read.value }),
      () => {
        setLimitDraft(null);
      },
    );
  }

  const peopleSection = (
    <>
      {/* People and who may decide */}
      <Panel className="gm-stack">
        <div className="gm-between gm-settings-head">
          <div>
            <h2>{strings.settings.peopleHeading}</h2>
            <p className="gm-note">{strings.settings.peopleNote}</p>
          </div>
          <Button
            kind="primary"
            disabled={peopleBusy || peopleBlocked !== undefined}
            title={peopleBlocked}
            onClick={openAddPerson}
          >
            <Plus size={16} aria-hidden />
            {strings.settings.addPerson}
          </Button>
        </div>

        <ServerIdentityWarning
          people={state.people}
          switchboardAddress={switchboardAddress}
        />

        {peopleBlocked !== undefined && (
          <p className="gm-note">{peopleBlocked}</p>
        )}

        {peopleBusy && (
          <p className="gm-note" role="status">
            {strings.settings.peopleSending}
          </p>
        )}

        <div className="gm-settings-rows">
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

                  <div className="gm-row gm-wrap-row gm-settings-actions">
                    <label className="gm-check">
                      <input
                        type="checkbox"
                        aria-label={fill(strings.settings.personAction, {
                          action: strings.settings.personMayDecideLabel,
                          name: person.name,
                        })}
                        checked={person.mayDecide}
                        disabled={
                          isLastDecider ||
                          peopleBusy ||
                          peopleBlocked !== undefined
                        }
                        title={peopleBlocked}
                        onChange={(e) =>
                          handleToggleMayDecide(person, e.target.checked)
                        }
                      />
                      {strings.settings.personMayDecideLabel}
                    </label>
                    <Button
                      disabled={peopleBusy || peopleBlocked !== undefined}
                      title={peopleBlocked}
                      aria-label={fill(strings.settings.personAction, {
                        action: strings.common.edit,
                        name: person.name,
                      })}
                      onClick={() => openEditPerson(person)}
                    >
                      <Pencil size={15} aria-hidden />
                      {strings.common.edit}
                    </Button>
                    <Button
                      kind="danger"
                      disabled={
                        !removable || peopleBusy || peopleBlocked !== undefined
                      }
                      title={peopleBlocked}
                      aria-label={fill(strings.settings.personAction, {
                        action: strings.common.remove,
                        name: person.name,
                      })}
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
                {person.mayDecide && !person.address?.trim() && (
                  <p className="gm-note gm-row">
                    <TriangleAlert size={14} aria-hidden />
                    <span>{strings.settings.deciderNoAddress}</span>
                  </p>
                )}
              </article>
            );
          })}
        </div>
        <p className="gm-note">{strings.settings.peopleSyncNote}</p>
      </Panel>

      <AccessPanel driveId={driveId} people={state.people} />
    </>
  );

  const aiSection = (
    <>
      {/* Monthly AI spending limit and this month's spending */}
      <Panel className="gm-stack">
        <div className="gm-between gm-settings-head">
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
            {fill(strings.settings.spentInMonth, {
              month: monthLabel(currentMonth),
            })}
          </span>
          <strong className="gm-money">
            {euros(spentThisMonth)} {strings.common.of}{" "}
            {euros(state.monthlyLimitEur)}
          </strong>
        </div>

        {!limitReached && (
          <p className="gm-note">
            {fill(strings.settings.aiLeft, {
              left: euros(spending.left),
            })}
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
            title={
              state.monthlyLimitEur <= 0
                ? strings.settings.aiOffTitle
                : fill(strings.settings.aiLimitReachedTitle, {
                    day: formatDay(nextMonthStart(currentMonth)),
                  })
            }
          >
            <p>
              {state.monthlyLimitEur <= 0
                ? strings.settings.aiOffBody
                : strings.settings.aiLimitReachedBody}
            </p>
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
              disabled={decideBlocked !== undefined}
              onChange={(e) => setLimitDraft(e.target.value)}
            />
          </label>
          <Button
            type="submit"
            kind="primary"
            disabled={decideBlocked !== undefined}
            title={decideBlocked}
          >
            {strings.settings.saveLimit}
          </Button>
        </form>
        {decideBlocked !== undefined && (
          <p className="gm-note">{decideBlocked}</p>
        )}

        {earlier.length > 0 && (
          <div className="gm-stack-sm">
            <h3>{strings.settings.spendingEarlierHeading}</h3>
            <div className="gm-app-table-wrap">
              <table className="gm-app-table">
                <thead>
                  <tr>
                    <th scope="col">{strings.settings.spendingMonth}</th>
                    <th scope="col" className="gm-app-num">
                      {strings.settings.spendingSpent}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {earlier.map((entry) => (
                    <tr key={entry.month}>
                      <td>{monthLabel(entry.month)}</td>
                      <td className="gm-money gm-app-num">
                        {euros(entry.eur)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Panel>

      {/* Suggestions on or off */}
      <Panel className="gm-stack">
        <div className="gm-between gm-settings-head">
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
            disabled={decideBlocked !== undefined}
            title={decideBlocked}
            onChange={(e) =>
              runAction(
                GrantSettings.actions.setSuggesting({
                  on: e.target.checked,
                }),
              )
            }
          />
          <span>{strings.settings.suggestionsToggleLabel}</span>
        </label>
        {decideBlocked !== undefined && (
          <p className="gm-note">{decideBlocked}</p>
        )}
      </Panel>
    </>
  );

  const privacySection = (
    <>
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
              <p>{erasureReason(entry.why)}</p>
              <div className="gm-row gm-wrap-row">
                <Button
                  disabled={decideBlocked !== undefined}
                  title={decideBlocked}
                  onClick={() => setErasing(entry.documentId)}
                >
                  {strings.settings.erasureDone}
                </Button>
              </div>
            </article>
          ))}
          {decideBlocked !== undefined && (
            <p className="gm-note">{decideBlocked}</p>
          )}
        </Panel>
      )}

      {/* What is kept from AI models */}
      <Panel className="gm-stack">
        <div className="gm-between gm-settings-head">
          <div>
            <h2>{strings.settings.keptFromAiHeading}</h2>
            <p className="gm-note">{strings.settings.keptFromAiNote}</p>
          </div>
          <Button
            kind="primary"
            disabled={personBlocked !== undefined}
            title={personBlocked}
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
          <div className="gm-settings-rows">
            {state.keptFromModels.map((item) => (
              <article key={item.id} className="gm-between gm-list-item">
                <div className="gm-stack-sm" style={{ gap: "4px" }}>
                  <div className="gm-row gm-wrap-row">
                    <span className="gm-badge" data-tone="blue">
                      <LockKeyhole size={14} aria-hidden />
                      {strings.settings.keptFromAiHeading}
                    </span>
                    {item.documentId && (
                      <span>
                        {strings.settings.keptDocumentPrefix}:{" "}
                        {keptName(item.documentId)}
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
                <Button
                  disabled={decideBlocked !== undefined}
                  title={decideBlocked}
                  onClick={() => setAllowingItem(item)}
                >
                  {strings.settings.keptAllowAgain}
                </Button>
              </article>
            ))}
          </div>
        )}
      </Panel>
    </>
  );

  const vaultSection = (
    <>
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
            disabled={
              vault.disabled || vaultLoading || decideBlocked !== undefined
            }
            title={decideBlocked}
            onChange={(e) => {
              const next = e.target.value.trim();
              if (next === vault.value) return;
              chooseVault(next || null);
            }}
          >
            {vault.placeholder !== null && (
              <option value="">
                {vaultLoading
                  ? strings.settings.vaultDriveSearching
                  : vault.placeholder}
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
              disabled={decideBlocked !== undefined}
              title={decideBlocked}
              onClick={() => chooseVault(null)}
            >
              {strings.settings.clearVaultDrive}
            </Button>
          </div>
        )}
        {decideBlocked !== undefined && (
          <p className="gm-note">{decideBlocked}</p>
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
        approveBlocked={decideBlocked}
        withdrawBlocked={personBlocked}
      />
    </>
  );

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

      <SettingsSections
        // A link to another part opens on it, even when Settings is open.
        key={section ?? "people"}
        initial={section}
        driveId={driveId}
        limitReached={limitReached}
        awaitingErasure={!!state.pendingErasures?.length}
        panels={{
          people: peopleSection,
          ai: aiSection,
          privacy: privacySection,
          vault: vaultSection,
          powerBd: <PowerBdPanel onOpenCall={onOpenCall} />,
        }}
      />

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
            {personMayDecide && !personAddress.trim() && (
              <p className="gm-note">{strings.settings.deciderNeedsAddress}</p>
            )}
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
            <p>{strings.settings.peopleRefusedList}</p>
            <ul className="gm-plain-list">
              {peopleRefusal.refused.map((refusal) => (
                <li key={refusal.id}>
                  <strong>{refusal.name}</strong>: {refusal.message}
                </li>
              ))}
            </ul>
            {peopleRefusal.took.length > 0 && (
              <>
                <p>{strings.settings.peopleTookList}</p>
                <ul className="gm-plain-list">
                  {peopleRefusal.took.map((application) => (
                    <li key={application.id}>
                      <strong>{application.name}</strong>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <p className="gm-note">{strings.settings.peopleRefusedWhy}</p>
            <p className="gm-note">
              {peopleRefusal.settingsChanged
                ? strings.settings.peopleRefusedAfterNext
                : strings.settings.peopleRefusedBeforeNext}
            </p>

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
                    void sendPeople(plan).then((sent) => {
                      setPeopleBusy(false);
                      if (sent.refused.length > 0) {
                        setPeopleRefusal({ change, ...sent, settingsChanged });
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
              {strings.settings.keptDocumentLabel}
              <select
                value={keepDocId}
                onChange={(e) => setKeepDocId(e.target.value)}
              >
                <option value="">{strings.settings.keptDocumentNone}</option>
                {keepChoices.map((choice) => (
                  <option key={choice.id} value={choice.id}>
                    {choice.label}
                  </option>
                ))}
              </select>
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

      {/* Dialog: Stop a person deciding */}
      {demotingPerson && (
        <Dialog
          title={strings.settings.demoteTitle}
          close={() => setDemotingPerson(null)}
        >
          <div className="gm-stack">
            <p>
              {fill(strings.settings.demoteBody, { name: demotingPerson.name })}
            </p>
            <div className="gm-actions">
              <Button
                disabled={peopleBusy}
                onClick={() => setDemotingPerson(null)}
              >
                {strings.common.cancel}
              </Button>
              <Button
                kind="danger"
                disabled={peopleBusy}
                onClick={handleConfirmDemote}
              >
                {peopleBusy
                  ? strings.common.saving
                  : strings.settings.demoteConfirm}
              </Button>
            </div>
          </div>
        </Dialog>
      )}

      {/* Dialog: Change or clear the vault, and what happens to its approved topics */}
      {vaultChange && (
        <Dialog
          title={
            vaultChange.next === null
              ? strings.settings.vaultClearTitle
              : strings.settings.vaultChangeTitle
          }
          close={() => setVaultChange(null)}
        >
          <div className="gm-stack">
            <p>{strings.settings.vaultChangeBody}</p>
            <ul className="gm-plain-list">
              {state.approvedTopics.map((topic) => (
                <li key={topic}>{topic}</li>
              ))}
            </ul>
            <div className="gm-actions">
              <Button onClick={() => setVaultChange(null)}>
                {strings.common.cancel}
              </Button>
              <Button onClick={() => handleVaultChange(true)}>
                {strings.settings.vaultWithdrawTopics}
              </Button>
              <Button kind="primary" onClick={() => handleVaultChange(false)}>
                {strings.settings.vaultKeepTopics}
              </Button>
            </div>
          </div>
        </Dialog>
      )}

      {/* Dialog: Confirm an erasure */}
      {erasing !== null && (
        <Dialog
          title={strings.settings.erasureConfirmTitle}
          close={() => setErasing(null)}
        >
          <div className="gm-stack">
            <p>{strings.settings.erasureConfirmBody}</p>
            <code style={{ overflowWrap: "anywhere" }}>{erasing}</code>
            <div className="gm-actions">
              <Button onClick={() => setErasing(null)}>
                {strings.common.cancel}
              </Button>
              <Button
                kind="primary"
                onClick={() =>
                  runAction(
                    GrantSettings.actions.confirmErasure({
                      documentId: erasing,
                    }),
                    () => setErasing(null),
                  )
                }
              >
                {strings.settings.erasureDone}
              </Button>
            </div>
          </div>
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
              <p>
                {strings.settings.keptDocumentPrefix}:{" "}
                {keptName(allowingItem.documentId)}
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
