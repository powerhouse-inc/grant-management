/**
 * Reads the Switchboard's own address once per signed-in person. A server
 * that doesn't say, or can't be read, is treated as not known: null.
 */
import { useRenownAuth } from "@powerhousedao/reactor-browser";
import { useEffect, useState } from "react";
import { readSwitchboardAddress } from "./server.js";

export function useSwitchboardAddress(): string | null {
  const { address } = useRenownAuth();
  const [settled, setSettled] = useState<{
    key: string;
    address: string | null;
  }>();
  const key = address ?? "";

  useEffect(() => {
    let alive = true;
    void readSwitchboardAddress().then((result) => {
      if (!alive) return;
      setSettled({ key, address: result.ok ? result.value : null });
    });
    return () => {
      alive = false;
    };
  }, [key]);

  return settled?.key === key ? settled.address : null;
}
