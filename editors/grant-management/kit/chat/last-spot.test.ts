import { describe, expect, it } from "vitest";
import {
  addressNamesRoute,
  openingSpot,
  parseSpot,
  spotStore,
  type Spot,
} from "./last-spot.js";

const SAVED: Spot = {
  route: { screen: "settings" },
  chat: "side",
};

function memory() {
  const items = new Map<string, string>();
  let writes = 0;
  return {
    items,
    writes: () => writes,
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => {
      writes++;
      items.set(k, v);
    },
    removeItem: (k: string) => void items.delete(k),
  };
}

describe("addressNamesRoute", () => {
  it("is true only when a route key has a value", () => {
    expect(addressNamesRoute({ gm: "settings" })).toBe(true);
    expect(addressNamesRoute({ gmCompany: "co-1" })).toBe(true);
    expect(addressNamesRoute({ gm: "  " })).toBe(false);
    expect(addressNamesRoute({})).toBe(false);
    expect(addressNamesRoute({ foo: "bar" })).toBe(false);
  });
});

describe("openingSpot: how a drive opens", () => {
  const address = (namesRoute: boolean, route: Spot["route"]) => ({
    namesRoute,
    route,
  });

  it("comes back to where the person was, with the chat as they left it, when the address names no route", () => {
    expect(openingSpot(address(false, { screen: "now" }), SAVED)).toEqual(
      SAVED,
    );
    expect(
      openingSpot(address(false, { screen: "now" }), {
        route: { screen: "application", applicationId: "app-1" },
        chat: "full",
      }),
    ).toEqual({
      route: { screen: "application", applicationId: "app-1" },
      chat: "full",
    });
  });

  it("opens the route the address names, and still restores the chat", () => {
    expect(
      openingSpot(address(true, { screen: "company", companyId: "co-1" }), {
        route: { screen: "settings" },
        chat: "side",
      }),
    ).toEqual({
      route: { screen: "company", companyId: "co-1" },
      chat: "side",
    });
  });

  it("opens the address route with the chat closed for someone new to the drive", () => {
    expect(
      openingSpot(
        address(true, { screen: "calls", show: "ruled-out" }),
        undefined,
      ),
    ).toEqual({
      route: { screen: "calls", show: "ruled-out" },
      chat: "closed",
    });
    expect(openingSpot(address(false, { screen: "now" }), undefined)).toEqual({
      route: { screen: "now" },
      chat: "closed",
    });
  });
});

describe("parseSpot", () => {
  it("reads a kept spot, and ignores query values that are not strings", () => {
    const text = JSON.stringify({
      v: 1,
      query: { gm: "application", gmApp: "app-1", gmCall: 42 },
      chat: "full",
    });
    expect(parseSpot(text)).toEqual({
      route: { screen: "application", applicationId: "app-1" },
      chat: "full",
    });
    expect(
      parseSpot(
        JSON.stringify({
          v: 1,
          query: { gm: "call", gmCall: "call-1", gmApp: "app-1" },
          chat: "side",
        }),
      ),
    ).toEqual({
      route: { screen: "call", callId: "call-1", applicationId: "app-1" },
      chat: "side",
    });
  });

  it("is nothing for what is not a kept spot", () => {
    for (const text of [
      null,
      undefined,
      "",
      "not json",
      "[]",
      "3",
      JSON.stringify({ v: 1, query: {}, chat: "open" }),
      JSON.stringify({ v: 2, query: {}, chat: "side" }),
      JSON.stringify({ v: 1, query: "no", chat: "side" }),
      JSON.stringify({ v: 1, chat: "side" }),
    ])
      expect(parseSpot(text)).toBeUndefined();
  });
});

describe("spotStore", () => {
  it("keeps a spot for each person in each drive, and skips a write that changes nothing", () => {
    const storage = memory();
    const spots = spotStore(() => storage);
    spots.write("drive-1", "ann", SAVED);
    spots.write("drive-1", "ann", SAVED);
    expect(storage.writes()).toBe(1);
    expect(spots.read("drive-1", "ann")).toEqual(SAVED);
    expect(spots.read("drive-1", "bob")).toBeUndefined();
    expect(spots.read("drive-2", "ann")).toBeUndefined();
    expect(spotStore(() => storage).read("drive-1", "ann")).toEqual(SAVED);
  });

  it("keeps the route's screen and ids through storage", () => {
    const storage = memory();
    const spots = spotStore(() => storage);
    spots.write("drive-1", "ann", {
      route: { screen: "call", callId: "call-1", applicationId: "app-1" },
      chat: "full",
    });
    expect(spotStore(() => storage).read("drive-1", "ann")).toEqual({
      route: { screen: "call", callId: "call-1", applicationId: "app-1" },
      chat: "full",
    });
  });

  it("keeps the spot in the page when the browser keeps nothing, or refuses", () => {
    const none = spotStore(() => undefined);
    none.write("d", "ann", SAVED);
    expect(none.read("d", "ann")).toEqual(SAVED);
    const refusing = spotStore(() => ({
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("full");
      },
      removeItem: () => undefined,
    }));
    expect(refusing.read("d", "ann")).toBeUndefined();
    refusing.write("d", "ann", SAVED);
    expect(refusing.read("d", "ann")).toEqual(SAVED);
  });
});
