/**
 * The vault choice in Settings: the vaults open in this browser, plus the one
 * chosen earlier when it is not among them, so a saved choice is never lost
 * or shown as a raw id. Pure, like Power BD's vault field.
 */
import { strings } from "../../ui/strings.js";

/** The vault app's id, as a drive's `header.meta.preferredEditor` names it. */
export const VAULT_APP_ID = "knowledge-vault";

export interface DriveLike {
  header: { id: string; meta?: { preferredEditor?: string | null } | null };
  state: { global: { name?: string | null } };
}

/** The vaults that can be chosen: drives opened with the vault app, never this one. */
export function vaultDrives(
  drives: readonly DriveLike[] | undefined,
  ownDriveId: string,
): { id: string; name: string }[] {
  return (drives ?? [])
    .filter(
      (drive) =>
        drive.header.id !== ownDriveId &&
        drive.header.meta?.preferredEditor === VAULT_APP_ID,
    )
    .map((drive) => ({
      id: drive.header.id,
      name: drive.state.global.name || strings.settings.vaultUnnamed,
    }));
}

export interface VaultChoice {
  /** The selected value: the saved vault, or "" while none is chosen. */
  value: string;
  options: { value: string; label: string }[];
  /** The empty option's label while nothing is chosen; null once a vault is. */
  placeholder: string | null;
  disabled: boolean;
  help: string;
}

export function vaultChoice(
  drives: readonly DriveLike[] | undefined,
  ownDriveId: string,
  saved: string | null | undefined,
): VaultChoice {
  const text = strings.settings;
  const open = vaultDrives(drives, ownDriveId);
  const value = saved?.trim() ? saved : "";
  const options = open.map((drive) => ({
    value: drive.id,
    label: drive.name,
  }));
  if (value && !open.some((drive) => drive.id === value)) {
    options.unshift({ value, label: text.vaultDriveEarlier });
  }
  return {
    value,
    options,
    placeholder: value
      ? null
      : open.length > 0
        ? text.vaultDrivePlaceholder
        : text.vaultDriveNoVault,
    disabled: options.length === 0,
    help:
      open.length > 0 ? text.vaultDriveHelp : text.vaultDriveNoVaultHelp,
  };
}
