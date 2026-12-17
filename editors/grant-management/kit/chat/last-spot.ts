/**
 * Where a person last was in a drive, so opening it again comes back there:
 * from Connect's sidebar after following a citation into the vault, or on
 * another day. The spot is the route (screen and ids) and whether the agent
 * was open in full view or beside it. It is kept for each person in each
 * drive, in this browser.
 *
 * An address that names a route still wins for the route: a link or a reload
 * opens what it says. Whether the agent is open comes back either way, so
 * returning from a vault citation finds the conversation as it was.
 */
import {
  ROUTE_KEYS,
  paramsOfRoute,
  routeFromParams,
  type Route,
} from "../../lib/routes.js";
import type { ChoiceStorage } from "./person-choice.js";

/** How the chat was open: closed, beside the screen, or in its full view. */
export type ChatOpen = "closed" | "side" | "full";

export interface Spot {
  /** The app screen and record the person was on. */
  route: Route;
  chat: ChatOpen;
}

/** How a drive opens: its route and whether the chat is open. */
export interface Opening {
  route: Route;
  chat: ChatOpen;
}

/** What an address says on opening: whether it names one of the app's own routes. */
export interface Address {
  namesRoute: boolean;
  route: Route;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const CHAT_OPENS: readonly ChatOpen[] = ["closed", "side", "full"];

/** Whether these query params name one of the app's own routes. */
export function addressNamesRoute(params: Record<string, string>): boolean {
  return ROUTE_KEYS.some((key) => (params[key] ?? "").trim() !== "");
}

/** How the drive opens: what the address says, and otherwise where the person last was. */
export function openingSpot(
  address: Address,
  saved: Spot | undefined,
): Opening {
  return {
    route: address.namesRoute || !saved ? address.route : saved.route,
    chat: saved?.chat ?? "closed",
  };
}

/** A stored spot as it was written, or undefined when it is not one. */
export function parseSpot(text: string | null | undefined): Spot | undefined {
  if (!text) return undefined;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!isRecord(value) || value.v !== 1 || !isRecord(value.query))
    return undefined;
  const chat = CHAT_OPENS.find((each) => each === value.chat);
  if (!chat) return undefined;
  const query: Record<string, string> = {};
  for (const [key, val] of Object.entries(value.query)) {
    if (typeof val === "string") query[key] = val;
  }
  return { route: routeFromParams(query), chat };
}

function encode(spot: Spot): string {
  const routeParams = paramsOfRoute(spot.route);
  const query = Object.fromEntries(
    Object.entries(routeParams).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );
  return JSON.stringify({ v: 1, query, chat: spot.chat });
}

export interface SpotStore {
  read: (driveId: string, person: string) => Spot | undefined;
  write: (driveId: string, person: string, spot: Spot) => void;
}

/**
 * Spots kept in the browser's storage, and in memory when it keeps nothing
 * (then they last until the page reloads). A write that changes nothing is
 * not made.
 */
export function spotStore(
  storage: () => ChoiceStorage | undefined,
): SpotStore {
  const keyOf = (driveId: string, person: string) =>
    `gm:last-spot:${driveId}:${person}`;
  const known = new Map<string, string>();
  return {
    read(driveId, person) {
      const key = keyOf(driveId, person);
      let text = known.get(key);
      if (text === undefined) {
        try {
          text = storage()?.getItem(key) ?? undefined;
        } catch {
          text = undefined;
        }
      }
      return parseSpot(text);
    },
    write(driveId, person, spot) {
      const key = keyOf(driveId, person);
      const text = encode(spot);
      if (known.get(key) === text) return;
      known.set(key, text);
      try {
        storage()?.setItem(key, text);
      } catch {
        // Kept in this page only.
      }
    },
  };
}
