/**
 * React hook over `listPowerBdLeads`: reads the Power BD opportunities on the
 * same Switchboard when Settings opens, again after sign-in changes and when
 * the person asks to reload.
 */
import { useRenownAuth } from "@powerhousedao/reactor-browser";
import { useCallback, useEffect, useState } from "react";
import {
  listPowerBdLeads,
  type ServerProblem,
  type ServerPowerBdLead,
  type ServerResult,
} from "../server.js";

export type PowerBdLeadsState = {
  leads: ServerPowerBdLead[] | undefined;
  problem: ServerProblem | undefined;
  loading: boolean;
  reload: () => void;
};

export function usePowerBdLeads(appOrigin: string): PowerBdLeadsState {
  const { address } = useRenownAuth();
  const [settled, setSettled] = useState<{
    key: string;
    value: ServerResult<ServerPowerBdLead[]>;
  }>();
  const [turn, setTurn] = useState(0);
  const key = `${address ?? ""}\npower-bd-leads\n${appOrigin}`;

  useEffect(() => {
    let alive = true;
    void listPowerBdLeads(appOrigin).then((value) => {
      if (alive) setSettled({ key, value });
    });
    return () => {
      alive = false;
    };
  }, [appOrigin, key, turn]);

  const reload = useCallback(() => setTurn((n) => n + 1), []);
  const current = settled?.key === key ? settled.value : undefined;
  return {
    leads: current?.ok ? current.value : undefined,
    problem: current && !current.ok ? current.problem : undefined,
    loading: current === undefined,
    reload,
  };
}
