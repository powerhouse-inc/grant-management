import { useEffect, useMemo, useState } from "react";
import { vaultQuery } from "../../lib/server.js";
import {
  SOURCE_TITLES_QUERY,
  sourceTitles,
  unnamedSources,
  vaultNoteNames,
  vaultNotesQuery,
  vaultNotesVariables,
  withSourceTitles,
} from "../../lib/vault-notes.js";
import type { VaultNoteName } from "../../lib/vault-notes.js";
import { useDriveDocuments } from "./driveData.js";

const SETTINGS_TYPE = "grant-management/settings";
/** A note's name doesn't change while a screen is open: each is asked once. */
const known = new Map<string, VaultNoteName | null>();
const asking = new Map<string, Promise<void>>();
const BATCH = 20;

/** Each vault's source titles, asked again only when a source isn't among them. */
const sources = new Map<string, Promise<Map<string, string>>>();

async function readSourceTitles(driveId: string): Promise<Map<string, string>> {
  const answer = await vaultQuery(driveId, SOURCE_TITLES_QUERY, {
    driveId,
  }).catch(() => undefined);
  return answer?.ok ? sourceTitles(answer.value) : new Map<string, string>();
}

async function titlesOf(
  driveId: string,
  ids: string[],
): Promise<Map<string, string>> {
  const cached = sources.get(driveId);
  if (cached !== undefined) {
    const titles = await cached;
    if (ids.every((id) => titles.has(id))) return titles;
  }
  const fresh = readSourceTitles(driveId);
  sources.set(driveId, fresh);
  return fresh;
}

async function ask(driveId: string, ids: string[]): Promise<void> {
  for (let start = 0; start < ids.length; start += BATCH) {
    const part = ids.slice(start, start + BATCH);
    const answer = await vaultQuery(
      driveId,
      vaultNotesQuery(part),
      vaultNotesVariables(driveId, part),
    ).catch(() => undefined);
    let names = answer?.ok
      ? vaultNoteNames(part, answer.value)
      : new Map<string, VaultNoteName>();
    const unnamed = unnamedSources(names);
    if (unnamed.length > 0) {
      names = withSourceTitles(names, await titlesOf(driveId, unnamed));
    }
    for (const id of part) known.set(`${driveId}/${id}`, names.get(id) ?? null);
  }
}

/**
 * The names of the vault notes `ids`, read from the drive's knowledge vault
 * with the person's own access. A note not read yet, or not readable, is
 * missing, so the citation keeps its plain label.
 */
/** The vault named in Settings, or null. */
export function useVaultDriveId(): string | null {
  const documents = useDriveDocuments();
  return useMemo(() => {
    const settings = documents?.find(
      (doc) => doc.header.documentType === SETTINGS_TYPE,
    );
    const state = settings?.state as
      { global?: { vaultDriveId?: unknown } } | undefined;
    const vaultDriveId = state?.global?.vaultDriveId;
    return typeof vaultDriveId === "string" && vaultDriveId !== ""
      ? vaultDriveId
      : null;
  }, [documents]);
}

export function useVaultNotes(
  ids: readonly (string | null | undefined)[],
): ReadonlyMap<string, VaultNoteName> {
  const driveId = useVaultDriveId();
  // Keyed by the ids themselves, so a new array of the same ids asks nothing.
  const key = [...new Set(ids.filter((id): id is string => Boolean(id)))]
    .sort()
    .join("\n");
  const wanted = useMemo(() => (key === "" ? [] : key.split("\n")), [key]);
  const [, setAnswered] = useState(0);

  useEffect(() => {
    if (driveId === null) return;
    const missing = wanted.filter(
      (id) => !known.has(`${driveId}/${id}`) && !asking.has(`${driveId}/${id}`),
    );
    if (missing.length === 0) return;
    let live = true;
    const work = ask(driveId, missing);
    for (const id of missing) asking.set(`${driveId}/${id}`, work);
    void work.finally(() => {
      for (const id of missing) asking.delete(`${driveId}/${id}`);
      if (live) setAnswered((count) => count + 1);
    });
    return () => {
      live = false;
    };
  }, [driveId, wanted]);

  // `known` fills in as answers come; the counter above re-renders.
  const names = new Map<string, VaultNoteName>();
  if (driveId === null) return names;
  for (const id of wanted) {
    const name = known.get(`${driveId}/${id}`);
    if (name) names.set(id, name);
  }
  return names;
}
