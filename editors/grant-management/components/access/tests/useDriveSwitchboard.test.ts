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
