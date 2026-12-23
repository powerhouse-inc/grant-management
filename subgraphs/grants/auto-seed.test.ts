import { describe, expect, it, vi } from "vitest";
import { SEED_STARTED, ownGraphqlUrls, startAutoSeed } from "./auto-seed.js";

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

describe("ownGraphqlUrls", () => {
  it("reaches this machine at PORT under BASE_PATH", () => {
    expect(ownGraphqlUrls({ PORT: "4001" })).toEqual([
      "http://127.0.0.1:4001/graphql",
    ]);
    expect(
      ownGraphqlUrls({ PORT: "4001", BASE_PATH: "/switchboard/" }),
    ).toEqual(["http://127.0.0.1:4001/switchboard/graphql"]);
    expect(ownGraphqlUrls({ PORT: "4001", BASE_PATH: "api" })).toEqual([
      "http://127.0.0.1:4001/api/graphql",
    ]);
  });

  it("then at its public address, with or without https", () => {
    for (const given of [
      "https://sb.example",
      "https://sb.example/",
      " sb.example ",
    ]) {
      expect(ownGraphqlUrls({ PUBLIC_URL: given })).toEqual([
        "https://sb.example/graphql",
      ]);
    }
    expect(
      ownGraphqlUrls({
        PORT: "4001",
        PUBLIC_URL: "https://sb.example",
        BASE_PATH: "/api",
      }),
    ).toEqual([
      "http://127.0.0.1:4001/api/graphql",
      "https://sb.example/api/graphql",
    ]);
  });

  it("knows none without a port or a public address", () => {
    expect(ownGraphqlUrls({})).toEqual([]);
    expect(ownGraphqlUrls({ PORT: "auto", PUBLIC_URL: "https://" })).toEqual(
      [],
    );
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
    const answers = vi.fn((urls: string[]) => Promise.resolve(urls[0]));
    const env = { PORT: "4001", GRANTS_PUBLISHER_KEY: KEY };
    const log = vi.fn();
    await startAutoSeed({ env, load, answers, log, marks });
    expect(answers).toHaveBeenCalledWith(["http://127.0.0.1:4001/graphql"]);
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
    expect(log).toHaveBeenCalledWith(expect.stringContaining("PUBLIC_URL"));

    const quiet = vi.fn();
    await startAutoSeed({
      env: { PORT: "4001", GRANTS_PUBLISHER_KEY: KEY },
      load,
      answers: () => Promise.resolve(null),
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
        answers: (urls) => Promise.resolve(urls[0]),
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

  it("takes the public address when this machine doesn't answer, and not a proxy's 503", async () => {
    vi.useFakeTimers();
    try {
      let publicAnswers = 0;
      const fetchMock = vi
        .spyOn(globalThis, "fetch")
        .mockImplementation((input) => {
          if (input !== "https://sb.example/graphql") {
            return Promise.reject(new Error("ECONNREFUSED"));
          }
          publicAnswers += 1;
          return Promise.resolve(
            new Response("{}", { status: publicAnswers === 1 ? 503 : 401 }),
          );
        });
      const { load, seedWorkflows } = fakeSeed();
      const running = startAutoSeed({
        env: {
          PORT: "4001",
          PUBLIC_URL: "https://sb.example",
          GRANTS_PUBLISHER_KEY: KEY,
        },
        load,
        log: () => {},
        marks: {},
      });
      await vi.advanceTimersByTimeAsync(0);
      expect(seedWorkflows).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(5_000);
      await running;
      expect(seedWorkflows).toHaveBeenCalledWith(
        expect.objectContaining({
          graphqlUrl: "https://sb.example/graphql",
          origin: "https://sb.example",
        }),
      );
      fetchMock.mockRestore();
    } finally {
      vi.useRealTimers();
    }
  });
});
