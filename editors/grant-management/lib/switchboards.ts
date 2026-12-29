/** Connect's list of servers, whole also where Connect keeps no copies. */
import {
  getPHStore,
  useSwitchboards as useConnectsList,
  type SwitchboardDirectory,
  type SwitchboardEntry,
} from "@powerhousedao/reactor-browser";

/** What this reads of Connect's store. */
export interface ConnectView {
  reactorClient?: unknown;
  reactorClientModule?: unknown;
  defaultDrivesUrl?: unknown;
}

/**
 * The address of the one server that Connect works on where it keeps no copies
 * (`reactorClient: "remote"`): that of its first default drive,
 * `<server>/d/<slug>`. Undefined in any other Connect.
 *
 * Connect fills its list of servers from its sync and from the servers its
 * settings name one by one. In this mode there is no sync, so without those
 * settings the list is empty although every drive comes from this server.
 */
export function serverWithoutCopies(
  connect: ConnectView | undefined,
): string | undefined {
  if (!connect?.reactorClient || connect.reactorClientModule) return undefined;
  // Only the client of this mode has it. Another host's own client doesn't.
  const { describeRouting } = connect.reactorClient as {
    describeRouting?: unknown;
  };
  const { defaultDrivesUrl: url } = connect;
  if (typeof describeRouting !== "function" || typeof url !== "string") {
    return undefined;
  }
  if (!URL.canParse(url)) return undefined;
  const { origin, pathname } = new URL(url);
  const prefix = /^(.*)\/d\/[^/]+\/?$/.exec(pathname)?.[1];
  return prefix === undefined ? undefined : `${origin}${prefix}`;
}

/** One for each of Connect's own, so that a page always gets the same. */
const made = new WeakMap<SwitchboardDirectory, SwitchboardDirectory>();

/** The list with that one server in it, if Connect left it empty. */
export function wholeList(
  list: SwitchboardDirectory | undefined,
  connect: () => ConnectView | undefined = getPHStore,
): SwitchboardDirectory | undefined {
  if (!list || list.list().length > 0) return list;
  const known = made.get(list);
  if (known) return known;
  const base = serverWithoutCopies(connect());
  if (!base) return list;
  const entry: SwitchboardEntry = {
    name: new URL(base).host,
    base,
    graphqlUrl: `${base}/graphql`,
    via: "backend",
    workflows: "unknown",
  };
  const whole: SwitchboardDirectory = {
    list: () => [entry],
    locate: () => Promise.resolve(entry),
  };
  made.set(list, whole);
  return whole;
}

/** Connect's list of servers, for a component. */
export const useSwitchboards = () => wholeList(useConnectsList());

/** The same, outside of a component. */
export const switchboardsNow = () => wholeList(getPHStore()?.switchboards);
