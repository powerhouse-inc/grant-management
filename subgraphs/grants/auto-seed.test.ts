import { describe, expect, it, vi } from "vitest";
import { SEED_STARTED, ownGraphqlUrl, startAutoSeed } from "./auto-seed.js";

/** What an admin puts in GRANTS_PUBLISHER_KEY; its text must never be logged. */
const KEY = '{"keyPair":{"privateKey":{"d":"never-logged"}},"user":{}}';

function fakeSeed(run: () => Promise<unknown> = () => Promise.resolve({})) {
  const seedWorkflows = vi.fn(run);
  return {
    seedWorkflows,
    load: vi.fn(() =>
      Promise.resolve({
        seedWorkflows,
        switchboardOrigin: (url: string) => new URL(url).origin,
        REPLICA_JITTER_MS: 5_000,
      }),
    ) as never,
  };
}

describe("ownGraphqlUrl", () => {
  it("takes the address given, with or without /graphql", () => {
    for (const given of [
      "https://sb.example",
      "https://sb.example/",
      "https://sb.example/graphql",
      " https://sb.example/graphql/ ",
    ]) {
      expect(ownGraphqlUrl({ GRANTS_SWITCHBOARD_URL: given, PORT: "1" })).toBe(
        "https://sb.example/graphql",
      );
    }
  });

  it("else reaches this machine at PORT under BASE_PATH", () => {
    expect(ownGraphqlUrl({ PORT: "4001" })).toBe(
      "http://127.0.0.1:4001/graphql",
    );
    expect(ownGraphqlUrl({ PORT: "4001", BASE_PATH: "/switchboard/" })).toBe(
      "http://127.0.0.1:4001/switchboard/graphql",
    );
    expect(ownGraphqlUrl({ PORT: "4001", BASE_PATH: "api" })).toBe(
      "http://127.0.0.1:4001/api/graphql",
    );
  });

  it("knows none without a port", () => {
    expect(ownGraphqlUrl({})).toBeNull();
    expect(ownGraphqlUrl({ PORT: "auto" })).toBeNull();
  });
});

describe("startAutoSeed", () => {
  it("does nothing without the publisher's key, so an admin seeds by hand", () => {
    const { load } = fakeSeed();
    const marks: Record<symbol, unknown> = {};
    const log = vi.fn();
    expect(startAutoSeed({ env: { PORT: "4001" }, load, log, marks })).toBe(
      null,
    );
    expect(
      startAutoSeed({
        env: { PORT: "4001", GRANTS_PUBLISHER_KEY: "  " },
        load,
        log,
        marks,
      }),
    ).toBeNull();
    expect(load).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
    expect(marks[SEED_STARTED]).toBeUndefined();
  });

  it("with the key, seeds this Switchboard once, signed and forced, after it answers", async () => {
    const { load, seedWorkflows } = fakeSeed();
    const marks: Record<symbol, unknown> = {};
    const answers = vi.fn(() => Promise.resolve(true));
    const env = { PORT: "4001", GRANTS_PUBLISHER_KEY: KEY };
    const log = vi.fn();
    await startAutoSeed({ env, load, answers, log, marks });
    expect(answers).toHaveBeenCalledWith("http://127.0.0.1:4001/graphql");
    expect(seedWorkflows).toHaveBeenCalledTimes(1);
    expect(seedWorkflows).toHaveBeenCalledWith(
      expect.objectContaining({
        graphqlUrl: "http://127.0.0.1:4001/graphql",
        origin: "http://127.0.0.1:4001",
        env,
        signed: true,
        force: true,
        jitterMs: 5_000,
      }),
    );
    // A second subgraph instance doesn't seed again.
    expect(startAutoSeed({ env, load, answers, log, marks })).toBeNull();
    expect(seedWorkflows).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(log.mock.calls)).not.toContain("never-logged");
  });

  it("says what to set when it can't find the Switchboard", async () => {
    const { load } = fakeSeed();
    const log = vi.fn();
    expect(
      startAutoSeed({
        env: { GRANTS_PUBLISHER_KEY: KEY },
        load,
        log,
        marks: {},
      }),
    ).toBeNull();
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining("GRANTS_SWITCHBOARD_URL"),
    );

    const quiet = vi.fn();
    await startAutoSeed({
      env: { PORT: "4001", GRANTS_PUBLISHER_KEY: KEY },
      load,
      answers: () => Promise.resolve(false),
      log: quiet,
      marks: {},
    });
    expect(load).not.toHaveBeenCalled();
    expect(quiet).toHaveBeenCalledWith(expect.stringContaining("gave up"));
  });

  it("logs a failed seed and never throws, so the Switchboard starts", async () => {
    const { load } = fakeSeed(() =>
      Promise.reject(new Error("the publisher may not write here")),
    );
    const log = vi.fn();
    await expect(
      startAutoSeed({
        env: { PORT: "4001", GRANTS_PUBLISHER_KEY: KEY },
        load,
        answers: () => Promise.resolve(true),
        log,
        marks: {},
      }),
    ).resolves.toBeUndefined();
    expect(log).toHaveBeenLastCalledWith(
      "[grants-workflows] the automatic seed failed: the publisher may not write here",
    );
    expect(JSON.stringify(log.mock.calls)).not.toContain("never-logged");
  });

  it("waits for a Switchboard that isn't listening yet", async () => {
    vi.useFakeTimers();
    try {
      const fetchMock = vi
        .spyOn(globalThis, "fetch")
        .mockRejectedValueOnce(new Error("ECONNREFUSED"))
        .mockResolvedValueOnce(new Response("{}", { status: 401 }));
      const { load, seedWorkflows } = fakeSeed();
      const running = startAutoSeed({
        env: { PORT: "4001", GRANTS_PUBLISHER_KEY: KEY },
        load,
        log: () => {},
        marks: {},
      });
      await vi.advanceTimersByTimeAsync(5_000);
      await running;
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(seedWorkflows).toHaveBeenCalledTimes(1);
      fetchMock.mockRestore();
    } finally {
      vi.useRealTimers();
    }
  });
});
