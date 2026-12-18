/**
 * Where the app is, as the address bar holds it. A route lives in the query
 * string, so a reload, a shared link and the browser's Back all land on the
 * same screen.
 *
 * The keys start with `gm` so they can't meet a key of Connect's own.
 */

export type NavId = "Now" | "Calls" | "Applications" | "Company" | "Settings";

/** Which calls the Calls list shows: open, ruled out, or over. */
export type CallsShow = "open" | "ruled-out" | "closed";

const CALLS_SHOWS: readonly CallsShow[] = ["open", "ruled-out", "closed"];

/**
 * The part of the Call screen to bring into view when it opens: the
 * decision, the funder's rule on AI, the call's details (its amounts and
 * funding rate), or one requirement, by its id.
 */
export type CallFocus =
  "decision" | "ai-rule" | "details" | `requirement:${string}`;

const REQUIREMENT = "requirement:";

/** The focus on one requirement of the call. */
export function requirementFocus(requirementId: string): CallFocus {
  return `${REQUIREMENT}${requirementId}`;
}

/** The requirement a focus is on, or null for a focus on something else. */
export function focusedRequirement(
  focus: CallFocus | null | undefined,
): string | null {
  return focus?.startsWith(REQUIREMENT) === true
    ? focus.slice(REQUIREMENT.length)
    : null;
}

/** A focus read from the address. One this app doesn't know is no focus. */
function readFocus(value: string | null): CallFocus | null {
  if (value === "decision" || value === "ai-rule" || value === "details") {
    return value;
  }
  const requirementId = value?.startsWith(REQUIREMENT)
    ? value.slice(REQUIREMENT.length)
    : "";
  return requirementId.trim() === "" ? null : requirementFocus(requirementId);
}

/** The parts of Settings, in the order its menu shows them. */
export const SETTINGS_SECTIONS = [
  "people",
  "sources",
  "ai",
  "privacy",
  "vault",
  "powerBd",
] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

export type Route =
  | { screen: "now" }
  | {
      screen: "calls";
      show: CallsShow;
      /** The text the calls are searched for, when there is one. */
      search?: string;
    }
  | { screen: "applications" }
  | { screen: "company"; companyId: string | null }
  | {
      screen: "settings";
      /** The part to open on, such as the AI part from a note about AI. People when absent. */
      section?: SettingsSection;
    }
  | {
      screen: "call";
      callId: string;
      applicationId: string | null;
      /** The part to bring into view, such as the decision when sent to decide. */
      focus?: CallFocus;
    }
  | { screen: "application"; applicationId: string };

export const ROUTE_KEYS = [
  "gm",
  "gmCall",
  "gmApp",
  "gmCompany",
  "gmShow",
  "gmSearch",
  "gmFocus",
  "gmSection",
];

export const HOME: Route = { screen: "now" };

const filled = (value: string | undefined): string | null =>
  value !== undefined && value.trim() !== "" ? value : null;

/** Reads the route out of the query params. Anything it can't read is Now. */
export function routeFromParams(params: Record<string, string>): Route {
  const callId = filled(params.gmCall);
  const applicationId = filled(params.gmApp);
  switch (params.gm) {
    case "calls": {
      const search = filled(params.gmSearch);
      return {
        screen: "calls",
        show: CALLS_SHOWS.find((each) => each === params.gmShow) ?? "open",
        ...(search === null ? {} : { search }),
      };
    }
    case "applications":
      return { screen: "applications" };
    case "company":
      return { screen: "company", companyId: filled(params.gmCompany) };
    case "settings": {
      const section = SETTINGS_SECTIONS.find(
        (each) => each === params.gmSection,
      );
      return section ? { screen: "settings", section } : { screen: "settings" };
    }
    case "call": {
      // A call link without its id has nothing to show.
      if (callId === null) return { screen: "calls", show: "open" };
      const focus = readFocus(filled(params.gmFocus));
      return {
        screen: "call",
        callId,
        applicationId,
        ...(focus === null ? {} : { focus }),
      };
    }
    case "application":
      return applicationId === null
        ? { screen: "applications" }
        : { screen: "application", applicationId };
    default:
      return HOME;
  }
}

/**
 * The query params of a route. Every key of ours is in the answer, and one
 * the route doesn't use is `undefined`, which takes it out of the address.
 */
export function paramsOfRoute(
  route: Route,
): Record<string, string | undefined> {
  const none: Record<string, string | undefined> = Object.fromEntries(
    ROUTE_KEYS.map((key) => [key, undefined]),
  );
  switch (route.screen) {
    case "now":
      return none;
    case "calls":
      return {
        ...none,
        gm: "calls",
        gmShow: route.show === "open" ? undefined : route.show,
        gmSearch: route.search?.trim() ? route.search : undefined,
      };
    case "applications":
      return { ...none, gm: "applications" };
    case "company":
      return {
        ...none,
        gm: "company",
        gmCompany: route.companyId ?? undefined,
      };
    case "settings":
      return { ...none, gm: "settings", gmSection: route.section };
    case "call":
      return {
        ...none,
        gm: "call",
        gmCall: route.callId,
        gmApp: route.applicationId ?? undefined,
        gmFocus: route.focus,
      };
    case "application":
      return { ...none, gm: "application", gmApp: route.applicationId };
  }
}

/** The navigation entry that is lit while a route shows. */
export function navOf(route: Route): NavId {
  switch (route.screen) {
    case "now":
      return "Now";
    case "calls":
    case "call":
      return "Calls";
    case "applications":
    case "application":
      return "Applications";
    case "company":
      return "Company";
    case "settings":
      return "Settings";
  }
}

/** The route a navigation entry opens. */
export function routeOfNav(nav: NavId): Route {
  switch (nav) {
    case "Now":
      return HOME;
    case "Calls":
      return { screen: "calls", show: "open" };
    case "Applications":
      return { screen: "applications" };
    case "Company":
      return { screen: "company", companyId: null };
    case "Settings":
      return { screen: "settings" };
  }
}

export type ApplicationLike = {
  id: string;
  callId?: string | null;
  stage: string;
  decision?: { go: boolean } | null;
};

/**
 * The screen an application opens on. While we consider a call, and after a
 * no-go, the question is still "should we apply", which the Call screen
 * answers. From preparing on it is the Application screen. A missed
 * application opens where it was when the deadline passed.
 */
export function routeOfApplication(application: ApplicationLike): Route {
  const callId = application.callId ?? null;
  const onCall: Route | null =
    callId === null
      ? null
      : { screen: "call", callId, applicationId: application.id };
  const onApplication: Route = {
    screen: "application",
    applicationId: application.id,
  };
  if (application.stage === "CONSIDERING" || application.stage === "NO_GO") {
    return onCall ?? onApplication;
  }
  if (application.stage === "MISSED" && application.decision?.go !== true) {
    return onCall ?? onApplication;
  }
  return onApplication;
}

/**
 * The screens opened inside the app, as address keys, so in-app Back knows
 * whether there is an entry of ours to go back to. The browser's own Back
 * and Forward move along it too: a step to the entry below the top is a
 * Back, a step to the one last left is a Forward, and any other change of
 * address starts the trail again from there.
 */
export type Trail = { back: readonly string[]; forward: readonly string[] };

/** A trail that starts at the screen the app opened on. */
export function startTrail(key: string): Trail {
  return { back: [key], forward: [] };
}

/** The trail after the app opened `key`: pushed as a new entry, or in place of the top one. */
export function trailOpened(trail: Trail, key: string, replace = false): Trail {
  const below = replace ? trail.back.slice(0, -1) : trail.back;
  return { back: [...below, key], forward: [] };
}

/** The trail after the address changed to `key` without the app asking: Back, Forward or a jump. */
export function trailMoved(trail: Trail, key: string): Trail {
  const { back, forward } = trail;
  if (back.at(-1) === key) return trail;
  if (back.length >= 2 && back.at(-2) === key) {
    return { back: back.slice(0, -1), forward: [back.at(-1)!, ...forward] };
  }
  if (forward[0] === key) {
    return { back: [...back, key], forward: forward.slice(1) };
  }
  return startTrail(key);
}

/** True when in-app Back has an entry of ours to go back to. */
export function canGoBack(trail: Trail): boolean {
  return trail.back.length >= 2;
}
