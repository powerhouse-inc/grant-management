import { describe, expect, it, vi } from "vitest";
import { placeDrive } from "../useDriveSwitchboard.js";

const directory = (locate: unknown) =>
  ({ locate }) as unknown as Parameters<typeof placeDrive>[0];

describe("placeDrive", () => {
  it("places a remote drive on its server", async () => {
    const locate = vi.fn(async () => ({ base: "https://switchboard.example" }));
    expect(await placeDrive(directory(locate), "drive-1")).toEqual({
      kind: "server",
      base: "https://switchboard.example",
    });
    expect(locate).toHaveBeenCalledWith("drive-1", undefined);
  });

  it("never treats an unplaced drive as browser-local", async () => {
    expect(
      await placeDrive(directory(vi.fn(async () => undefined)), "drive-1"),
    ).toEqual({ kind: "unknown" });
    expect(await placeDrive(undefined, "drive-1")).toEqual({ kind: "unknown" });
  });

  it("reads a refused lookup as unknown", async () => {
    expect(
      await placeDrive(
        directory(vi.fn(async () => Promise.reject(new Error("down")))),
        "drive-1",
      ),
    ).toEqual({ kind: "unknown" });
  });

  it("passes the abort signal to the directory", async () => {
    const locate = vi.fn(async () => ({ base: "https://x.example" }));
    const signal = new AbortController().signal;
    await placeDrive(directory(locate), "drive-1", signal);
    expect(locate).toHaveBeenCalledWith("drive-1", signal);
  });
});

const [SERVER, UNKNOWN, BACKEND] = ["server", "unknown", "backend"];

it("looks again for a drive that is lost for a moment, as while its sync is set up anew", async () => {
  vi.useFakeTimers();
  const [ID, base] = [String(1), String(2)];
  let known = false;
  const locate = vi.fn(async () => (known ? { base } : undefined));
  const list = () => [];
  const host = { locate, list } as unknown as Parameters<typeof placeDrive>[0];
  const placed = placeDrive(host, ID);
  await vi.advanceTimersByTimeAsync(150);
  expect(locate).toHaveBeenCalledTimes(2);
  known = true;
  await vi.runAllTimersAsync();
  expect((await placed).kind).toBe(SERVER);
  expect(locate).toHaveBeenCalledTimes(3);

  // One that stays away is given up after a few seconds.
  known = false;
  const lost = placeDrive(host, ID);
  await vi.advanceTimersByTimeAsync(3_000);
  expect((await lost).kind).toBe(UNKNOWN);
  vi.useRealTimers();
});

it("asks once when the host names its servers: it has asked each of them", async () => {
  const locate = vi.fn(async () => undefined);
  const list = () => [{ via: BACKEND }];
  const host = { locate, list } as unknown as Parameters<typeof placeDrive>[0];
  expect((await placeDrive(host, SERVER)).kind).toBe(UNKNOWN);
  expect(locate).toHaveBeenCalledTimes(1);
});

it("keeps to the server of a drive when the host has lost it, as after a refused sign-in", async () => {
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, value),
  });
  const base = "https://sb.example.org";
  const host = (found: boolean) =>
    ({
      locate: async () => (found ? { base } : undefined),
      list: () => [],
    }) as unknown as Parameters<typeof placeDrive>[0];
  expect(await placeDrive(host(true), "team")).toEqual({ kind: SERVER, base });
  expect(await placeDrive(host(false), "team")).toEqual({ kind: SERVER, base });
  vi.unstubAllGlobals();
});
