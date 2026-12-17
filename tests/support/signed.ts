/**
 * Test helper: sign an action as a person, the way Connect and Switchboard
 * attach a signer. Reducers read the signer from `action.context`.
 */
import type { Action } from "document-model";

export const ALICE = "0x00000000000000000000000000000000000000a1";
export const BOB = "0x00000000000000000000000000000000000000b2";
export const CAROL = "0x00000000000000000000000000000000000000c3";
/** The server's own identity. Jobs sign with it, so it is never on a list. */
export const SERVER = "0x00000000000000000000000000000000000000f0";

export function signed<T extends Action>(action: T, address: string): T {
  return {
    ...action,
    context: {
      ...action.context,
      signer: {
        user: { address, networkId: "eip155", chainId: 1 },
        app: { name: "test", key: "did:key:test" },
        signatures: [],
      },
    },
  };
}
