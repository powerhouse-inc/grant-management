import { useUser } from "@powerhousedao/reactor-browser";
import { getHostAiTools } from "@powerhousedao/reactor-browser/ai";
import { useCallback, useMemo } from "react";
import { GrantSettings } from "document-models/grant-settings";
import { grantChatTools, chatInstructions } from "../../kit/chat/index.js";
import { todayUtc } from "../../lib/dates.js";
import { personNameByAddress } from "../../lib/settings.js";
import { strings } from "../../ui/strings.js";
import {
  useDriveBackend,
  useDriveDocuments,
  useDriveWritable,
} from "../data/driveData.js";
import { ownTools } from "./ownTools.js";

function localTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

/**
 * The chat's tools and instructions. The tools are the host's, narrowed and
 * wrapped by the kit (confidential items withheld, the vault's tools reading
 * the vault in Settings), with Grant Management's own: the reactor's tools on
 * the drive's Switchboard and the drive's history. They are resolved when a
 * message is sent, so the latest Settings apply. The instructions say whether
 * auto-approve is on.
 */
export function useChatSetup(
  driveId: string,
  driveName: string,
  vaultDriveId: string | null,
  autoApprove: boolean,
  /** The vault refused this person: its tools are left out, and the agent says why. */
  vaultLocked = false,
) {
  const documents = useDriveDocuments();
  const settingsDoc = documents?.find(GrantSettings.utils.isDocumentOfType);
  const settingsId = settingsDoc?.header.id;
  const userName = personNameByAddress(
    settingsDoc?.state.global.people ?? [],
    useUser()?.address,
  );
  const backend = useDriveBackend();
  // A view-only member's agent answers and never offers a change the server refuses.
  const mayChange = useDriveWritable();
  const today = todayUtc();
  const timeZone = localTimeZone();

  const tools = useCallback(
    async () =>
      grantChatTools(
        await getHostAiTools(),
        { vaultDriveId, driveId },
        {
          ...ownTools(backend, driveId, (address) =>
            personNameByAddress(settingsDoc?.state.global.people ?? [], address),
          ),
          withoutVault: vaultLocked,
          deleteCheck: (documentId) =>
            Promise.resolve(
              settingsId !== undefined && documentId === settingsId
                ? strings.chat.settingsNeverDeleted
                : null,
            ),
        },
      ),
    [vaultDriveId, driveId, backend, settingsDoc, settingsId, vaultLocked],
  );
  const instructions = useMemo(
    () =>
      chatInstructions({
        today,
        timeZone,
        drive: { id: driveId, name: driveName },
        vaultDriveId,
        userName,
        autoApprove,
        mayChange,
        vaultReadable: !vaultLocked,
      }),
    [
      today,
      timeZone,
      driveId,
      driveName,
      vaultDriveId,
      userName,
      autoApprove,
      mayChange,
      vaultLocked,
    ],
  );
  return { tools, instructions, userName };
}
