import { useState } from "react";
import type { FormEvent } from "react";
import {
  usePHToast,
  useRenownAuth,
  RenownAuthButton,
} from "@powerhousedao/reactor-browser";
import { generateId } from "document-model";
import type { DocumentOf } from "document-model";
import { GrantSettings } from "document-models/grant-settings";
import { ArrowRight, FileBadge2, ShieldAlert } from "lucide-react";
import { formatDispatchErrors } from "../lib/errors.js";
import { isValidEmail, isValidEthereumAddress } from "../lib/settings.js";
import { Button, Callout, Panel } from "../ui/components.js";
import { useDriveCreate, useDriveWrite } from "./data/driveData.js";
import { SetupProgress } from "./SetupProgress.js";
import { strings } from "../ui/strings.js";

type SettingsDocument = DocumentOf<typeof GrantSettings>;

type FirstRunScreenProps = {
  hasCompany: boolean;
  existingSettings?: SettingsDocument;
};

/**
 * Shown on a drive without a `grant-management/settings` document (or with a
 * settings document that has no decider with an address yet). Creates the
 * settings document if needed and adds the first person, who may decide.
 */
export function FirstRunScreen({
  existingSettings,
  hasCompany,
}: FirstRunScreenProps) {
  const auth = useRenownAuth();
  const toast = usePHToast();
  const write = useDriveWrite();
  const { createDocument } = useDriveCreate();

  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [addressDraft, setAddressDraft] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [saving, setSaving] = useState(false);
  const [invalid, setInvalid] = useState<"name" | "address" | "email">();
  const fieldState = (field: typeof invalid) => ({
    "aria-invalid": invalid === field || undefined,
    "aria-describedby": invalid === field ? "gm-setup-error" : undefined,
    onInput: () => {
      if (invalid === field) {
        setInvalid(undefined);
        setError(undefined);
      }
    },
  });
  const [error, setError] = useState<string>();

  const name = nameDraft ?? auth.displayName ?? auth.ensName ?? "";
  const address = addressDraft ?? auth.address ?? "";
  const signedIn = Boolean(auth.address);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setInvalid(undefined);
    setError(undefined);

    const trimmedName = name.trim();
    const trimmedAddress = address.trim();
    const trimmedEmail = email.trim();

    if (!trimmedName) {
      setInvalid("name");
      setError(strings.firstRun.nameRequired);
      return;
    }
    if (!isValidEthereumAddress(trimmedAddress)) {
      setInvalid("address");
      setError(strings.firstRun.invalidAddress);
      return;
    }
    if (trimmedEmail && !isValidEmail(trimmedEmail)) {
      setInvalid("email");
      setError(strings.firstRun.invalidEmail);
      return;
    }

    // The action is built, and so checked by the model, before anything is created.
    let action: ReturnType<typeof GrantSettings.actions.setPerson>;
    try {
      action = GrantSettings.actions.setPerson({
        id: generateId(),
        name: trimmedName,
        address: trimmedAddress,
        email: trimmedEmail || undefined,
        mayDecide: true,
      });
    } catch {
      setError(strings.firstRun.personInvalid);
      return;
    }

    setSaving(true);
    try {
      let settingsId = existingSettings?.header.id;
      if (!settingsId) {
        settingsId = await createDocument(
          strings.settings.documentName,
          GrantSettings.documentModel.global.id,
        );
      }

      // Nobody may decide yet, so the model lets anyone add the first
      // decider: this one write may go unsigned (ADR 0005).
      await write.dispatchUnsigned(
        action,
        settingsId,
        (errors) => {
          const message = formatDispatchErrors(errors, { signedIn });
          setError(message);
          toast?.(message, { type: "error" });
        },
        (_doc, { rejected }) => {
          if (rejected.length === 0) {
            toast?.(strings.settings.savedToast, { type: "success" });
          }
        },
      );
    } catch (err) {
      const message = formatDispatchErrors(
        [err instanceof Error ? err : new Error(String(err))],
        { signedIn },
      );
      setError(message);
      toast?.(message, { type: "error" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="gm-entry">
      <div className="gm-first-run">
        <header className="gm-stack">
          <div className="gm-row gm-entry-brand">
            <FileBadge2 aria-hidden size={24} />
            {strings.appName}
          </div>
          <h1 tabIndex={-1}>{strings.firstRun.title}</h1>
          <p>{strings.firstRun.subtitle}</p>
          <SetupProgress current="decider" hasCompany={hasCompany} />
        </header>
        <Panel className="gm-stack">
          <h2>{strings.firstRun.formTitle}</h2>
          <p className="gm-note">
            {existingSettings
              ? strings.firstRun.existingSettingsNote
              : strings.firstRun.explanation}
          </p>
          {error && (
            <Callout
              tone="red"
              role="alert"
              icon={<ShieldAlert size={18} aria-hidden />}
            >
              <span id="gm-setup-error">{error}</span>
            </Callout>
          )}

          <form className="gm-stack" onSubmit={(e) => void handleSubmit(e)}>
            <label>
              {strings.firstRun.nameLabel}
              <input
                type="text"
                required
                autoComplete="name"
                {...fieldState("name")}
                value={name}
                placeholder={strings.firstRun.namePlaceholder}
                onChange={(e) => setNameDraft(e.target.value)}
              />
            </label>

            <label>
              {strings.firstRun.addressLabel}
              <input
                type="text"
                required
                className="gm-mono"
                {...fieldState("address")}
                value={address}
                placeholder={strings.firstRun.addressPlaceholder}
                onChange={(e) => setAddressDraft(e.target.value)}
              />
              <span className="gm-note">
                {signedIn
                  ? strings.firstRun.addressHint
                  : strings.firstRun.signInWarning}
              </span>
            </label>

            {!signedIn && <RenownAuthButton />}
            <label>
              {strings.firstRun.emailLabel}
              <input
                type="email"
                autoComplete="email"
                {...fieldState("email")}
                value={email}
                placeholder={strings.firstRun.emailPlaceholder}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>

            <div className="gm-actions">
              <Button type="submit" kind="primary" disabled={saving}>
                {saving
                  ? strings.common.saving
                  : existingSettings
                    ? strings.firstRun.submitAddFirst
                    : strings.firstRun.submit}
                <ArrowRight size={16} aria-hidden />
              </Button>
            </div>
          </form>
        </Panel>
      </div>
    </main>
  );
}
