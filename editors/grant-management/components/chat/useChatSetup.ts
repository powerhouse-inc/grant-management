import { ambientRenownSigner, useUser } from "@powerhousedao/reactor-browser";
import { getHostAiTools } from "@powerhousedao/reactor-browser/ai";
import type { PHDocument } from "document-model";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { GrantEvidence } from "document-models/grant-evidence";
import { GrantSettings } from "document-models/grant-settings";
import {
  chatInstructions,
  grantChatTools,
  readableVaultNotes,
  signerRefusal,
  type ChatPrivacy,
  type EvidenceLabels,
} from "../../kit/chat/index.js";
import { todayUtc } from "../../lib/dates.js";
import { vaultQuery } from "../../lib/server.js";
import { personNameByAddress } from "../../lib/settings.js";
import { VAULT_TOPICS_QUERY, type VaultTopicsData } from "../../lib/vault/query.js";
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

/** What the drive's records say a model may read, without the vault's notes. */
function drivePrivacy(documents: readonly PHDocument[] | undefined) {
  const settings = documents?.find(GrantSettings.utils.isDocumentOfType);
  const evidence = new Map<string, EvidenceLabels>(
    (documents ?? [])
      .filter(GrantEvidence.utils.isDocumentOfType)
      .map((doc) => [doc.header.id, doc.state.global]),
  );
  return {
    settings: {
      approvedTopics: settings?.state.global.approvedTopics ?? [],
      keptFromModels: settings?.state.global.keptFromModels ?? [],
    },
    evidence,
    ids: new Set((documents ?? []).map((doc) => doc.header.id)),
  };
}

/** The vault notes a model may read: none when there is no vault, or it can't be read. */
async function readableNotes(
  vaultDriveId: string | null,
  vaultLocked: boolean,
  settings: ChatPrivacy["settings"],
): Promise<Set<string>> {
  if (!vaultDriveId || vaultLocked) return new Set();
  const answer = await vaultQuery<VaultTopicsData>(vaultDriveId, VAULT_TOPICS_QUERY, {
    driveId: vaultDriveId,
  }).catch(() => undefined);
  return answer?.ok
    ? readableVaultNotes(answer.value.knowledgeGraphNodes ?? [], settings)
    : new Set();
}

/**
 * The chat's tools and instructions. The tools are the host's, narrowed and
 * wrapped by the kit: this drive's records only, cleaned of what AI may not
 * read (the drive's Settings and evidence labels, the vault's approved
 * topics), writes checked and signed by the person the answer began with,
 * with Grant Management's own reactor tools on the drive's Switchboard and
 * the drive's history. They are resolved when a message is sent, so the
 * latest Settings apply. The instructions say whether auto-approve is on.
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
  const person = useUser()?.address ?? null;
  const userName = personNameByAddress(
    settingsDoc?.state.global.people ?? [],
    person ?? undefined,
  );
  const backend = useDriveBackend();
  // A view-only member's agent answers and never offers a change the server refuses.
  const mayChange = useDriveWritable();
  const today = todayUtc();
  const timeZone = localTimeZone();
  // Read at each step of an answer: the records as they are now.
  const latest = useRef(drivePrivacy(documents));
  useEffect(() => {
    latest.current = drivePrivacy(documents);
  }, [documents]);

  const tools = useCallback(async () => {
    // The answer's signer: every write in it is signed by this person or not sent.
    const turnPerson = person;
    const writeRefusal = () =>
      signerRefusal(turnPerson, ambientRenownSigner()?.user?.address ?? null);
    const vaultNotes = await readableNotes(
      vaultDriveId,
      vaultLocked,
      latest.current.settings,
    );
    return grantChatTools(
      await getHostAiTools(),
      { vaultDriveId, driveId },
      {
        ...ownTools(
          backend,
          driveId,
          (address) =>
            personNameByAddress(settingsDoc?.state.global.people ?? [], address),
          writeRefusal,
        ),
        withoutVault: vaultLocked,
        privacy: () => ({
          settings: latest.current.settings,
          evidence: latest.current.evidence,
          vaultNotes,
        }),
        inDrive: (documentId) => latest.current.ids.has(documentId),
        writeRefusal,
      },
    );
  }, [vaultDriveId, driveId, backend, settingsDoc, vaultLocked, person]);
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
