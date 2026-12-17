/**
 * React hook over `vaultQuery`: the vault panel asks the server that holds the
 * configured vault drive and gets the answer, the problem or "still loading".
 */
import { useRenownAuth } from "@powerhousedao/reactor-browser";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  listVaultsOnServer,
  vaultQuery,
  type ServerProblem,
  type ServerResult,
  type ServerVault,
} from "../server.js";
import type { GrantsQueryOptions, GrantsQueryState } from "../use-grants.js";

type Settled<T> = {
  key: string;
  /** Which asking this answers, so "loading" needs no state of its own. */
  turn: number;
  data: T | undefined;
  problem: ServerProblem | undefined;
};

/**
 * Runs a read-only vault query as the signed-in person, and again when the
 * drive, the query or the person changes. An answer that arrives after a newer
 * question was asked is dropped.
 */
export function useVaultQuery<T>(
  driveId: string,
  query: string,
  options?: GrantsQueryOptions,
): GrantsQueryState<T> {
  const { address } = useRenownAuth();
  const id = driveId.trim();
  const skip = options?.skip === true || id === "";
  const refreshMs = options?.refreshMs;
  const variablesKey = JSON.stringify({ driveId: id });
  const key = `${address ?? ""}\nvault\n${query}\n${variablesKey}`;

  const [settled, setSettled] = useState<Settled<T>>();
  const [turn, setTurn] = useState(0);
  const latest = useRef(0);

  useEffect(() => {
    if (skip) return;
    const mine = ++latest.current;
    let alive = true;
    void vaultQuery<T>(
      id,
      query,
      JSON.parse(variablesKey) as Record<string, unknown>,
    ).then((result: ServerResult<T>) => {
      if (!alive || mine !== latest.current) return;
      setSettled((before) => ({
        key,
        turn,
        // A failed reload keeps what was there in the hook, beside the
        // problem. The screen hides stale counts while a problem stands.
        data: result.ok
          ? result.value
          : before?.key === key
            ? before.data
            : undefined,
        problem: result.ok ? undefined : result.problem,
      }));
    });
    return () => {
      alive = false;
    };
  }, [key, id, query, variablesKey, skip, turn]);

  useEffect(() => {
    if (skip || refreshMs === undefined || refreshMs <= 0) return;
    const timer = setInterval(() => setTurn((n) => n + 1), refreshMs);
    return () => clearInterval(timer);
  }, [skip, refreshMs]);

  const reload = useCallback(() => setTurn((n) => n + 1), []);
  const current = settled?.key === key ? settled : undefined;

  return {
    data: current?.data,
    problem: skip ? undefined : current?.problem,
    loading: !skip && (current === undefined || current.turn !== turn),
    reload,
  };
}

export type ServerVaultsState = {
  vaults: ServerVault[] | undefined;
  problem: ServerProblem | undefined;
  loading: boolean;
  reload: () => void;
};

/**
 * The knowledge vault drives running on this Switchboard, so Settings can
 * offer them without requiring them to be open in Connect.
 */
export function useServerVaults(): ServerVaultsState {
  const { address } = useRenownAuth();
  const [settled, setSettled] = useState<{
    key: string;
    value: ServerResult<ServerVault[]>;
  }>();
  const [turn, setTurn] = useState(0);
  const key = `${address ?? ""}\nvault-drives`;

  useEffect(() => {
    let alive = true;
    void listVaultsOnServer().then((value) => {
      if (alive) setSettled({ key, value });
    });
    return () => {
      alive = false;
    };
  }, [key, turn]);

  const reload = useCallback(() => setTurn((n) => n + 1), []);
  const current = settled?.key === key ? settled.value : undefined;
  return {
    vaults: current?.ok ? current.value : undefined,
    problem: current && !current.ok ? current.problem : undefined,
    loading: current === undefined,
    reload,
  };
}
