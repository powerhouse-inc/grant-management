import { useDrives } from "@powerhousedao/reactor-browser";
import { GrantSettings } from "document-models/grant-settings";
import { useDriveDocuments } from "../data/driveData.js";
import { strings } from "../../ui/strings.js";
import type { ChatReads } from "./ChatFrame.js";
import { useVaultLocked } from "./useVaultLocked.js";

/** The drive the chat is opened from and the vault named in Settings, with their names, and whether the vault refused this person. */
export function useChatPlaces(driveId: string): {
  vaultDriveId: string | null;
  reads: ChatReads;
} {
  const drives = useDrives();
  const settings = useDriveDocuments()?.find(
    GrantSettings.utils.isDocumentOfType,
  );
  const vaultDriveId = settings?.state.global.vaultDriveId || null;
  const vaultLocked = useVaultLocked(vaultDriveId);
  const nameOf = (id: string) =>
    drives?.find((d) => d.header.id === id)?.state.global.name || undefined;
  return {
    vaultDriveId,
    reads: {
      drive: nameOf(driveId) ?? strings.chat.defaultDrive,
      vault: vaultDriveId
        ? (nameOf(vaultDriveId) ?? strings.chat.defaultVault)
        : null,
      vaultLocked,
    },
  };
}
