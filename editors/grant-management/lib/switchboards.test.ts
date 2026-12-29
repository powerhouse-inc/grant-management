import type { SwitchboardDirectory } from "@powerhousedao/reactor-browser";
import { describe, expect, it } from "vitest";
import { serverWithoutCopies, wholeList } from "./switchboards.js";

const url = "https://switchboard.example.org/d/chat";
const router = { describeRouting: () => ({}) };

describe("the server of a Connect without copies", () => {
  it("is where its first drive is", () => {
    const connect = { reactorClient: router, defaultDrivesUrl: url };
    expect(serverWithoutCopies(connect)).toBe(
      "https://switchboard.example.org",
    );
    const behind = { ...connect, defaultDrivesUrl: "https://a.org/sb/d/chat/" };
    expect(serverWithoutCopies(behind)).toBe("https://a.org/sb");
  });

  it("isn't guessed at anywhere else", () => {
    const connect = { reactorClient: router, defaultDrivesUrl: url };
    for (const other of [
      undefined,
      {},
      { ...connect, reactorClientModule: {} },
      { ...connect, reactorClient: {} },
      { ...connect, defaultDrivesUrl: undefined },
      { ...connect, defaultDrivesUrl: "chat" },
      { ...connect, defaultDrivesUrl: "https://a.org/chat" },
    ]) {
      expect(serverWithoutCopies(other)).toBeUndefined();
    }
  });
});

describe("the list of servers", () => {
  const empty = (): SwitchboardDirectory => ({
    list: () => [],
    locate: () => Promise.resolve(undefined),
  });
  const remote = () => ({ reactorClient: router, defaultDrivesUrl: url });

  it("has the server of a Connect without copies, and finds any drive there", async () => {
    const list = empty();
    const whole = wholeList(list, remote);
    expect(whole?.list().map(({ base }) => base)).toEqual([
      "https://switchboard.example.org",
    ]);
    expect(await whole?.locate("a drive")).toMatchObject({
      graphqlUrl: "https://switchboard.example.org/graphql",
    });
    // Else every page that looks something up would look it up for ever.
    expect(wholeList(list, remote)).toBe(whole);
  });

  it("stays Connect's own where that has one, or keeps copies", () => {
    const [entry] = wholeList(empty(), remote)!.list();
    const filled = { ...empty(), list: () => [entry] };
    expect(wholeList(filled, remote)).toBe(filled);
    const list = empty();
    const copies = () => ({ ...remote(), reactorClientModule: {} });
    expect(wholeList(list, copies)).toBe(list);
    expect(wholeList(undefined, remote)).toBeUndefined();
  });
});
