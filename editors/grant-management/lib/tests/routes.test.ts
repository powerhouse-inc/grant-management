import { describe, expect, it } from "vitest";
import {
  canGoBack,
  focusedRequirement,
  requirementFocus,
  startTrail,
  trailMoved,
  trailOpened,
  HOME,
  ROUTE_KEYS,
  navOf,
  paramsOfRoute,
  routeFromParams,
  routeOfApplication,
  routeOfNav,
  type NavId,
  type Route,
} from "../routes.js";

/** The params a route leaves in the address: its keys without the empty ones. */
function inAddress(route: Route): Record<string, string> {
  return Object.fromEntries(
    Object.entries(paramsOfRoute(route)).filter(
      (entry): entry is [string, string] => entry[1] !== undefined,
    ),
  );
}

const ROUTES: Route[] = [
  { screen: "now" },
  { screen: "calls", show: "open" },
  { screen: "calls", show: "ruled-out" },
  { screen: "calls", show: "closed" },
  { screen: "calls", show: "closed", search: "water" },
  { screen: "applications" },
  { screen: "company", companyId: null },
  { screen: "company", companyId: "company-1" },
  { screen: "settings" },
  { screen: "settings", section: "ai" },
  { screen: "settings", section: "sources" },
  { screen: "call", callId: "call-1", applicationId: null },
  { screen: "call", callId: "call-1", applicationId: "app-1" },
  {
    screen: "call",
    callId: "call-1",
    applicationId: "app-1",
    focus: "decision",
  },
  {
    screen: "call",
    callId: "call-1",
    applicationId: "app-1",
    focus: "ai-rule",
  },
  {
    screen: "call",
    callId: "call-1",
    applicationId: "app-1",
    focus: "details",
  },
  {
    screen: "call",
    callId: "call-1",
    applicationId: "app-1",
    focus: requirementFocus("req-3"),
  },
  { screen: "application", applicationId: "app-1" },
];

describe("routes", () => {
  it.each(ROUTES)("reads back the route it wrote: %j", (route) => {
    expect(routeFromParams(inAddress(route))).toEqual(route);
  });

  it("names every key of ours, so a key the route doesn't use leaves the address", () => {
    for (const route of ROUTES) {
      expect(Object.keys(paramsOfRoute(route)).sort()).toEqual(
        [...ROUTE_KEYS].sort(),
      );
    }
    expect(paramsOfRoute({ screen: "settings" })).toMatchObject({
      gmCall: undefined,
      gmApp: undefined,
      gmCompany: undefined,
      gmShow: undefined,
    });
  });

  it("opens Settings on a part, and on People for a part it doesn't know", () => {
    expect(paramsOfRoute({ screen: "settings", section: "ai" })).toMatchObject({
      gm: "settings",
      gmSection: "ai",
    });
    expect(routeFromParams({ gm: "settings", gmSection: "nonsense" })).toEqual({
      screen: "settings",
    });
    expect(routeFromParams({ gm: "settings" })).toEqual({ screen: "settings" });
  });

  it("leaves the address clean on Now", () => {
    expect(inAddress(HOME)).toEqual({});
  });

  it("opens Now for an address it can't read", () => {
    expect(routeFromParams({})).toEqual(HOME);
    expect(routeFromParams({ gm: "nowhere" })).toEqual(HOME);
    expect(routeFromParams({ other: "1" })).toEqual(HOME);
  });

  it("falls back to the list when a link has lost its id", () => {
    expect(routeFromParams({ gm: "call" })).toEqual({
      screen: "calls",
      show: "open",
    });
    expect(routeFromParams({ gm: "call", gmCall: " " })).toEqual({
      screen: "calls",
      show: "open",
    });
    expect(routeFromParams({ gm: "application" })).toEqual({
      screen: "applications",
    });
  });

  it("shows open calls unless the address says ruled out or closed", () => {
    expect(routeFromParams({ gm: "calls", gmShow: "anything" })).toEqual({
      screen: "calls",
      show: "open",
    });
    expect(routeFromParams({ gm: "calls", gmShow: "closed" })).toEqual({
      screen: "calls",
      show: "closed",
    });
    expect(inAddress({ screen: "calls", show: "open" })).toEqual({
      gm: "calls",
    });
  });

  it("keeps a jump to the decision in the address, and nothing else", () => {
    expect(
      inAddress({
        screen: "call",
        callId: "call-1",
        applicationId: null,
        focus: "decision",
      }),
    ).toEqual({ gm: "call", gmCall: "call-1", gmFocus: "decision" });
    expect(
      routeFromParams({ gm: "call", gmCall: "call-1", gmFocus: "elsewhere" }),
    ).toEqual({ screen: "call", callId: "call-1", applicationId: null });
  });

  it("keeps a jump to one requirement in the address, and drops one without its id", () => {
    expect(
      inAddress({
        screen: "call",
        callId: "call-1",
        applicationId: "app-1",
        focus: requirementFocus("req-3"),
      }),
    ).toEqual({
      gm: "call",
      gmCall: "call-1",
      gmApp: "app-1",
      gmFocus: "requirement:req-3",
    });
    for (const gmFocus of ["requirement:", "requirement: ", "requirement"]) {
      expect(
        routeFromParams({ gm: "call", gmCall: "call-1", gmFocus }),
      ).toEqual({ screen: "call", callId: "call-1", applicationId: null });
    }
  });

  it("tells which requirement a focus is on", () => {
    expect(focusedRequirement(requirementFocus("req-3"))).toBe("req-3");
    expect(focusedRequirement("decision")).toBeNull();
    expect(focusedRequirement("details")).toBeNull();
    expect(focusedRequirement(null)).toBeNull();
    expect(focusedRequirement(undefined)).toBeNull();
  });

  it("lights the list's entry while one of its documents shows", () => {
    expect(
      navOf({ screen: "call", callId: "call-1", applicationId: null }),
    ).toBe("Calls");
    expect(navOf({ screen: "application", applicationId: "app-1" })).toBe(
      "Applications",
    );
  });

  it("opens, for each entry, a route that lights that entry", () => {
    const entries: NavId[] = [
      "Now",
      "Calls",
      "Applications",
      "Company",
      "Settings",
    ];
    for (const entry of entries) {
      expect(navOf(routeOfNav(entry))).toBe(entry);
    }
  });
});

describe("routeOfApplication", () => {
  const onCall = { screen: "call", callId: "call-1", applicationId: "app-1" };
  const onApplication = { screen: "application", applicationId: "app-1" };
  const application = (stage: string, more: object = {}) => ({
    id: "app-1",
    callId: "call-1",
    stage,
    ...more,
  });

  it.each(["CONSIDERING", "NO_GO"])("opens the call while %s", (stage) => {
    expect(routeOfApplication(application(stage))).toEqual(onCall);
  });

  it.each(["PREPARING", "SUBMITTED", "ANSWERING", "DECIDED", "WITHDRAWN"])(
    "opens the application while %s",
    (stage) => {
      expect(routeOfApplication(application(stage))).toEqual(onApplication);
    },
  );

  it("opens a missed application where it was when the deadline passed", () => {
    expect(routeOfApplication(application("MISSED"))).toEqual(onCall);
    expect(
      routeOfApplication(application("MISSED", { decision: { go: false } })),
    ).toEqual(onCall);
    expect(
      routeOfApplication(application("MISSED", { decision: { go: true } })),
    ).toEqual(onApplication);
  });

  it("opens the application when it has no call yet", () => {
    expect(
      routeOfApplication(application("CONSIDERING", { callId: null })),
    ).toEqual(onApplication);
  });
});

describe("the in-app trail for Back", () => {
  it("keeps the search for calls in the address", () => {
    const route = {
      screen: "calls" as const,
      show: "open" as const,
      search: "solar",
    };
    const params = paramsOfRoute(route);
    expect(params.gmSearch).toBe("solar");
    expect(routeFromParams(params as Record<string, string>)).toEqual(route);
    expect(
      paramsOfRoute({ screen: "calls", show: "open", search: "  " }).gmSearch,
    ).toBeUndefined();
    expect(routeFromParams({ gm: "calls" })).toEqual({
      screen: "calls",
      show: "open",
    });
  });

  it("follows the browser's Back, so in-app Back never leaves the app", () => {
    // A shared Call link, then its Application, then the browser's Back.
    let trail = startTrail("call");
    expect(canGoBack(trail)).toBe(false);
    trail = trailOpened(trail, "application");
    expect(canGoBack(trail)).toBe(true);
    trail = trailMoved(trail, "call");
    expect(trail).toEqual({ back: ["call"], forward: ["application"] });
    expect(canGoBack(trail)).toBe(false);
    // Forward again, then a step of the app's own Back.
    trail = trailMoved(trail, "application");
    expect(trail).toEqual({ back: ["call", "application"], forward: [] });
    expect(trailMoved(trail, "application")).toBe(trail);
  });

  it("starts again on a jump, and replaces the top in place", () => {
    const trail = trailOpened(trailOpened(startTrail("now"), "calls"), "call");
    expect(trailMoved(trail, "settings")).toEqual(startTrail("settings"));
    expect(trailOpened(trail, "call-2", true)).toEqual({
      back: ["now", "calls", "call-2"],
      forward: [],
    });
  });
});
