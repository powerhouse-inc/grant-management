/**
 * Who may open and change a Grant Management drive, and the answers the
 * server gives about it. Pure: the words a screen shows live in strings.ts.
 */
import { strings } from "../../ui/strings.js";

export type Level = "READ" | "WRITE" | "ADMIN";

export const LEVELS: readonly Level[] = ["READ", "WRITE", "ADMIN"];

const RANK: Record<Level, number> = { READ: 1, WRITE: 2, ADMIN: 3 };

/** One grant as the server's `documentAccess` returns it. */
export interface Grant {
  documentId: string;
  userAddress: string;
  permission: Level;
  grantedBy: string;
  createdAt: string;
}

const ADDRESS = /^0x[0-9a-f]{40}$/;

/** A typed wallet address, in lower case, or what is wrong with it. */
export function readAddress(
  typed: string,
): { address: string } | { problem: string } {
  const text = typed.trim().toLowerCase();
  if (text === "") return { problem: strings.access.addressRequired };
  return ADDRESS.test(text)
    ? { address: text }
    : { problem: strings.access.addressInvalid };
}

/** `0xced9…8951`. */
export function shortAddress(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export interface RosterRow {
  address: string;
  short: string;
  level: Level;
  label: string;
  isYou: boolean;
  /** "you", or the granter's short address. */
  grantedBy: string;
  grantedAt: string;
}

/** The drive's grants, Manage first, each marked when it is yours. */
export function rosterRows(
  grants: readonly Grant[],
  me: string | undefined,
): RosterRow[] {
  const mine = me?.toLowerCase();
  return grants
    .map((g) => {
      const address = g.userAddress.toLowerCase();
      const granter = g.grantedBy.toLowerCase();
      return {
        address,
        short: shortAddress(address),
        level: g.permission,
        label: strings.access.levels[g.permission],
        isYou: address === mine,
        grantedBy:
          granter === mine ? strings.access.you : shortAddress(granter),
        grantedAt: g.createdAt,
      };
    })
    .sort(
      (a, b) =>
        RANK[b.level] - RANK[a.level] || a.address.localeCompare(b.address),
    );
}

/** A person on the settings list who has an address. */
export interface ListedPerson {
  name: string;
  address?: string | null;
}

/**
 * The people on the settings list whose address can't change this drive:
 * no grant, or only View. Working on grants needs Edit (spec: people get
 * write access). Someone without an address can't sign, so is left out.
 */
export function peopleWithoutEdit<P extends ListedPerson>(
  people: readonly P[],
  grants: readonly Grant[],
): (P & { address: string; level: Level | null })[] {
  const out: (P & { address: string; level: Level | null })[] = [];
  const seen = new Set<string>();
  for (const person of people) {
    const address = person.address?.trim().toLowerCase();
    if (!address || seen.has(address)) continue;
    seen.add(address);
    const best = grants
      .filter((g) => g.userAddress.toLowerCase() === address)
      .reduce<Level | null>(
        (top, g) =>
          top === null || RANK[g.permission] > RANK[top] ? g.permission : top,
        null,
      );
    if (best === null || RANK[best] < RANK.WRITE) {
      out.push({ ...person, address, level: best });
    }
  }
  return out;
}

/** What a call to the server's permission service came back with. */
export interface Answer<T = unknown> {
  data?: T;
  error?: string;
  /** The server refused: not signed in, or no right to ask. */
  forbidden?: boolean;
}

interface GraphQLBody {
  data?: unknown;
  errors?: { message?: string; extensions?: { code?: string } }[];
}

/** An HTTP status and GraphQL body, as an answer. */
export function readAnswer(status: number, body: unknown): Answer {
  if (status === 401)
    return { error: strings.access.notSignedIn, forbidden: true };
  if (status < 200 || status >= 300)
    return {
      error: strings.access.httpStatus.replace("{status}", String(status)),
    };
  const json = (body ?? {}) as GraphQLBody;
  const first = json.errors?.[0];
  if (first)
    return {
      error: first.message ?? strings.access.unsaid,
      forbidden: first.extensions?.code === "FORBIDDEN",
    };
  return { data: json.data };
}

export type Probe =
  | { kind: "allowed" }
  | { kind: "anonymous" }
  | { kind: "unauthorized" }
  | { kind: "unreachable"; detail: string };

/** What reading the drive itself said: the same check every view will face. */
export function probeVerdict(status: number, body: unknown): Probe {
  if (status === 401) return { kind: "anonymous" };
  if (status < 200 || status >= 300)
    return {
      kind: "unreachable",
      detail: strings.access.httpStatus.replace("{status}", String(status)),
    };
  const json = body as GraphQLBody & {
    data?: { documentOutgoingRelationships?: { items?: unknown } | null };
  };
  const first = json.errors?.[0];
  if (first) {
    const code = first.extensions?.code;
    if (code === "UNAUTHENTICATED") return { kind: "anonymous" };
    if (code === "FORBIDDEN") return { kind: "unauthorized" };
    return {
      kind: "unreachable",
      detail: first.message ?? strings.access.unsaid,
    };
  }
  return Array.isArray(json.data?.documentOutgoingRelationships?.items)
    ? { kind: "allowed" }
    : { kind: "unreachable", detail: strings.access.notFound };
}

/**
 * Whether reading a drive was refused to this person: signed out, or signed in
 * without access. An unreachable server is no refusal: nothing is hidden on a guess.
 */
export function refusesReading(probe: Probe): boolean {
  return probe.kind === "anonymous" || probe.kind === "unauthorized";
}

export type Verdict =
  | { kind: "allowed" }
  | { kind: "anonymous" }
  /** Shown as signed in, but the server no longer takes the sign-in. */
  | { kind: "ended" }
  | { kind: "unauthorized"; address: string }
  | { kind: "unreachable"; detail: string };

/**
 * The gate's verdict. Signed out, any refusal means "sign in". Signed in, a
 * sign-in that no longer counts means "sign in again", and only a real refusal
 * means "ask an admin", with the address that needs the grant.
 */
export function gateVerdict(
  probe: Probe,
  address: string | undefined,
): Verdict {
  if (probe.kind === "allowed" || probe.kind === "unreachable") return probe;
  if (!address) return { kind: "anonymous" };
  return probe.kind === "anonymous"
    ? { kind: "ended" }
    : { kind: "unauthorized", address };
}

/** Whether the person may change the drive, from the server's own answer. */
export function mayChange(answer: Answer): boolean | undefined {
  const value = (answer.data as { canExecuteOperation?: unknown } | undefined)
    ?.canExecuteOperation;
  return typeof value === "boolean" ? value : undefined;
}

/** What a view-only member is told when they try to change something. */
export const VIEW_ONLY = strings.access.viewOnly;

/** Why a roster row may not be changed or removed. */
export type Lock = "OWN" | "LAST_ADMIN";

/**
 * Why a row's access may not be changed or removed, or undefined when it may:
 * your own row (you would lock yourself out) and the only admin's (nobody could
 * change the list any more). Only the screen keeps to this; the server does not.
 */
export function lockOf(
  row: Pick<RosterRow, "isYou" | "level">,
  rows: readonly Pick<RosterRow, "level">[],
): Lock | undefined {
  if (row.isYou) return "OWN";
  const admins = rows.filter((each) => each.level === "ADMIN").length;
  if (row.level === "ADMIN" && admins <= 1) return "LAST_ADMIN";
  return undefined;
}
