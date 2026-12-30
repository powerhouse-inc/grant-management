/**
 * React hook over `listPowerBdLeads`: reads the Power BD opportunities on the
 * same Switchboard when Settings opens, again after sign-in changes and when
 * the person asks to reload. Until `full`, it reads only their ids: Now shows
 * a count, and the leads themselves cost the server far more.
 */
import { useRenownAuth } from "@powerhousedao/reactor-browser";
import { useCallback, useEffect, useState } from "react";
import {
  listPowerBdLeadIds,
  listPowerBdLeads,
  type ServerProblem,
  type ServerPowerBdLead,
  type ServerResult,
} from "../server.js";

export type PowerBdLeadsState = {
  leads: ServerPowerBdLead[] | undefined;
  /** Read while not `full`, and kept while the leads load. */
  leadIds: string[] | undefined;
  problem: ServerProblem | undefined;
  loading: boolean;
  reload: () => void;
};

export function usePowerBdLeads(
  appOrigin: string,
  full: boolean,
): PowerBdLeadsState {
  const { address } = useRenownAuth();
  const [settled, setSettled] = useState<{
    key: string;
    value: ServerResult<ServerPowerBdLead[]>;
  }>();
  const [ids, setIds] = useState<{
    key: string;
    value: ServerResult<string[]>;
  }>();
  const [turn, setTurn] = useState(0);
  const key = `${address ?? ""}\npower-bd-leads\n${appOrigin}`;

  useEffect(() => {
    let alive = true;
    if (full) {
      void listPowerBdLeads(appOrigin).then((value) => {
        if (alive) setSettled({ key, value });
      });
    } else {
      void listPowerBdLeadIds().then((value) => {
        if (alive) setIds({ key, value });
      });
    }
    return () => {
      alive = false;
    };
  }, [appOrigin, full, key, turn]);

  const reload = useCallback(() => setTurn((n) => n + 1), []);
  const current = settled?.key === key ? settled.value : undefined;
  return {
    leads: current?.ok ? current.value : undefined,
    leadIds: ids?.key === key && ids.value.ok ? ids.value.value : undefined,
    problem: current && !current.ok ? current.problem : undefined,
    loading: current === undefined,
    reload,
  };
}
