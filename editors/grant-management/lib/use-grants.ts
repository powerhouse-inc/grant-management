/**
 * React hooks over `server.ts`: a screen asks the `grants` subgraph and gets
 * the answer, the problem or "still loading", and a way to ask again.
 */
import { useRenownAuth } from "@powerhousedao/reactor-browser";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  createCallsDrive,
  findCallsDrive,
  grantsQuery,
  type ServerProblem,
  type ServerResult,
} from "./server.js";

export type GrantsQueryOptions = {
  /** True to ask nothing yet, such as while an id is still unknown. */
  skip?: boolean;
  /** Ask again this often, in milliseconds. Off unless given. */
  refreshMs?: number;
};

export type GrantsQueryState<T> = {
  /** The last good answer. It stays while a newer one loads. */
  data: T | undefined;
  /** Why the last try gave no answer. Empty after a good one. */
  problem: ServerProblem | undefined;
  loading: boolean;
  reload: () => void;
};

type Settled<T> = {
  key: string;
  /** Which asking this answers, so "loading" needs no state of its own. */
  turn: number;
  data: T | undefined;
  problem: ServerProblem | undefined;
};

/**
 * Runs a query as the signed-in person, and again when the query, its
 * variables or the person changes. An answer that arrives after a newer
 * question was asked is dropped.
 */
export function useGrantsQuery<T>(
  query: string,
  variables?: Record<string, unknown>,
  options?: GrantsQueryOptions,
): GrantsQueryState<T> {
  const { address } = useRenownAuth();
  const skip = options?.skip === true;
  const refreshMs = options?.refreshMs;
  const variablesKey = JSON.stringify(variables ?? {});
  const key = `${address ?? ""}\n${query}\n${variablesKey}`;

  const [settled, setSettled] = useState<Settled<T>>();
  const [turn, setTurn] = useState(0);
  const latest = useRef(0);

  useEffect(() => {
    if (skip) return;
    const mine = ++latest.current;
    let alive = true;
    void grantsQuery<T>(
      query,
      JSON.parse(variablesKey) as Record<string, unknown>,
    ).then((result: ServerResult<T>) => {
      if (!alive || mine !== latest.current) return;
      setSettled((before) => ({
        key,
        turn,
        // A failed reload keeps what was on the screen, with the problem beside it.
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
  }, [key, query, variablesKey, skip, turn]);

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

export type CallsDriveState = {
  /** The drive's id once it is known to exist. */
  id: string | undefined;
  /** `NO_CALLS_DRIVE` when the server has none; any other problem as it is. */
  problem: ServerProblem | undefined;
  loading: boolean;
  /** True while `create` runs. */
  creating: boolean;
  /** Creates the drive on the server as the signed-in person. */
  create: () => Promise<ServerResult<{ id: string }>>;
  reload: () => void;
};

/** Whether the server has the Grant calls drive, and a way to create it. */
export function useCallsDrive(): CallsDriveState {
  const { address } = useRenownAuth();
  const [found, setFound] = useState<ServerResult<{ id: string }>>();
  const [creating, setCreating] = useState(false);
  const [turn, setTurn] = useState(0);

  useEffect(() => {
    let alive = true;
    void findCallsDrive().then((result) => {
      if (alive) setFound(result);
    });
    return () => {
      alive = false;
    };
  }, [address, turn]);

  const create = useCallback(async () => {
    setCreating(true);
    const result = await createCallsDrive();
    setFound(result);
    setCreating(false);
    return result;
  }, []);

  const reload = useCallback(() => setTurn((n) => n + 1), []);

  return {
    id: found?.ok ? found.value.id : undefined,
    problem: found && !found.ok ? found.problem : undefined,
    loading: found === undefined,
    creating,
    create,
    reload,
  };
}
