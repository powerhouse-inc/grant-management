/**
 * React hooks over `server.ts`: a screen asks the `grants` subgraph and gets
 * the answer, the problem or "still loading", and a way to ask again.
 */
import { useRenownAuth } from "@powerhousedao/reactor-browser";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  grantsQuery,
  type ServerProblem,
  type ServerResult,
} from "./server.js";
import { whileSeen } from "./while-seen.js";

export type GrantsQueryOptions = {
  /** True to ask nothing yet, such as while an id is still unknown. */
  skip?: boolean;
  /** Ask again this often while the page is looked at, in milliseconds. Off unless given. */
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
    return whileSeen(() => setTurn((n) => n + 1), refreshMs);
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
