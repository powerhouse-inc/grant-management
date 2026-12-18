/**
 * The notes the vault made from one source, read with the person's own
 * access when the source is shown, and again on "Check again": the vault's
 * pipeline makes them some time after the source arrives.
 */
import { useCallback, useEffect, useState } from "react";
import { vaultQuery } from "../../lib/server.js";
import {
  derivedNoteIds,
  noteNodesQuery,
  noteNodesVariables,
  SOURCE_LINKS_QUERY,
  sourceNotes,
  type VaultSourceNote,
} from "../../lib/vault-source.js";
import { useVaultDriveId } from "../data/useVaultNotes.js";

export type SourceNotes =
  | { kind: "NO_VAULT" }
  | { kind: "READING" }
  | { kind: "UNREADABLE" }
  | { kind: "READ"; notes: VaultSourceNote[]; total: number };

/** The source's notes, or null when the vault didn't answer. */
export async function readSourceNotes(
  vaultDriveId: string,
  sourceId: string,
): Promise<{ notes: VaultSourceNote[]; total: number } | null> {
  const links = await vaultQuery(vaultDriveId, SOURCE_LINKS_QUERY, {
    driveId: vaultDriveId,
    sourceId,
  });
  if (!links.ok) return null;
  const { ids, total } = derivedNoteIds(links.value);
  if (ids.length === 0) return { notes: [], total: 0 };
  const nodes = await vaultQuery(
    vaultDriveId,
    noteNodesQuery(ids),
    noteNodesVariables(vaultDriveId, ids),
  );
  if (!nodes.ok) return null;
  return { notes: sourceNotes(ids, nodes.value), total };
}

export function useVaultSourceNotes(sourceId: string | null): {
  notes: SourceNotes;
  checking: boolean;
  checkAgain: () => void;
} {
  const vaultDriveId = useVaultDriveId();
  const [asked, setAsked] = useState(0);
  // The last answer, and which question it answered: a source, and the how-manieth asking.
  const [answer, setAnswer] = useState<{
    source: string;
    asked: number;
    notes: SourceNotes;
  } | null>(null);
  const source =
    vaultDriveId === null || sourceId === null
      ? null
      : `${vaultDriveId}/${sourceId}`;

  useEffect(() => {
    if (vaultDriveId === null || sourceId === null) return;
    let live = true;
    readSourceNotes(vaultDriveId, sourceId)
      .catch(() => null)
      .then((read) => {
        if (!live) return;
        setAnswer({
          source: `${vaultDriveId}/${sourceId}`,
          asked,
          notes:
            read === null ? { kind: "UNREADABLE" } : { kind: "READ", ...read },
        });
      });
    return () => {
      live = false;
    };
  }, [vaultDriveId, sourceId, asked]);

  const checkAgain = useCallback(() => setAsked((count) => count + 1), []);
  if (source === null)
    return { notes: { kind: "NO_VAULT" }, checking: false, checkAgain };
  // While checking again, the last answer for this source stays in view.
  const current = answer?.source === source ? answer : null;
  return {
    notes: current?.notes ?? { kind: "READING" },
    checking: current?.asked !== asked,
    checkAgain,
  };
}
