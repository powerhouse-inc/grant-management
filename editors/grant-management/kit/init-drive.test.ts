import { describe, expect, it, vi, beforeEach } from "vitest";
import { APP_ICON_URL } from "./app-icon.js";
import { setUpDrive, setUpStateNow, type SetupDeps } from "./init-drive.js";

function deps(overrides: Partial<SetupDeps> = {}) {
  const calls: string[] = [];
  const value: SetupDeps = {
    loadDrive: async () => ({ nodes: [], icon: null }),
    addFolders: vi.fn(async (names: readonly string[]) => {
      calls.push(`folders:${names.join(",")}`);
    }),
    addDocument: vi.fn(async (name: string, type: string) => {
      calls.push(`doc:${name}:${type}`);
    }),
    setIcon: vi.fn(async (icon: string) => {
      calls.push(`icon:${icon === APP_ICON_URL ? "app" : icon}`);
    }),
    ...overrides,
  };
  return { value, calls };
}

let n = 0;
const fresh = (prefix: string) => `${prefix}-${++n}`;

beforeEach(() => {
  n = 0;
});

describe("setUpDrive", () => {
  it("creates the missing singleton and sets the app icon", async () => {
    const { value, calls } = deps();
    expect(await setUpDrive(fresh("d"), value)).toBe(1);
    expect(calls).toEqual([
      "doc:Grant Settings:grant-management/settings",
      "icon:app",
    ]);
  });

  it("makes nothing on a complete drive with the current icon", async () => {
    const { value, calls } = deps({
      loadDrive: async () => ({
        nodes: [
          {
            id: "s",
            name: "Grant Settings",
            kind: "file",
            documentType: "grant-management/settings",
          },
        ],
        icon: APP_ICON_URL,
      }),
    });
    expect(await setUpDrive(fresh("d"), value)).toBe(0);
    expect(calls).toEqual([]);
  });

  it("adds folders when the plan has some", async () => {
    const { value, calls } = deps({
      loadDrive: async () => ({ nodes: [], icon: APP_ICON_URL }),
    });
    expect(
      await setUpDrive(fresh("d"), value, () => ({
        folders: ["Companies", "Applications"],
        singletons: [],
      })),
    ).toBe(2);
    expect(calls).toEqual(["folders:Companies,Applications"]);
  });

  it("leaves a custom icon alone", async () => {
    const { value, calls } = deps({
      loadDrive: async () => ({
        nodes: [
          {
            id: "s",
            name: "Grant Settings",
            kind: "file",
            documentType: "grant-management/settings",
          },
        ],
        icon: "https://example.org/logo.png",
      }),
    });
    expect(await setUpDrive(fresh("d"), value)).toBe(0);
    expect(calls).toEqual([]);
  });

  it("does not fail the setup when setting the icon is refused", async () => {
    const { value, calls } = deps({
      setIcon: vi.fn(async () => {
        calls.push("icon");
        throw new Error("refused");
      }),
    });
    expect(await setUpDrive(fresh("d"), value)).toBe(1);
    expect(calls).toEqual([
      "doc:Grant Settings:grant-management/settings",
      "icon",
    ]);
  });

  it("shares a run in flight and forgets a failed run", async () => {
    let release: () => void = () => undefined;
    let fail = false;
    const id = fresh("d");
    const value = deps({
      loadDrive: () =>
        new Promise((resolve, reject) => {
          release = () =>
            fail
              ? reject(new Error("down"))
              : resolve({ nodes: [], icon: APP_ICON_URL });
        }),
    }).value;
    const first = setUpDrive(id, value);
    const second = setUpDrive(id, value);
    expect(first).toBe(second);
    release();
    await expect(first).resolves.toBe(1);

    fail = true;
    const failed = setUpDrive(fresh("d"), value);
    release();
    await expect(failed).rejects.toThrow("down");
  });

  it("passes through a read failure", async () => {
    const { value } = deps({
      loadDrive: async () => {
        throw new Error("no server");
      },
    });
    await expect(setUpDrive(fresh("d"), value)).rejects.toThrow("no server");
  });
});

describe("setUpStateNow", () => {
  it("runs set-up again when the drive later lacks something", () => {
    expect(setUpStateNow("done", false)).toBe("idle");
    expect(setUpStateNow("done", true)).toBe("done");
    expect(setUpStateNow("idle", true)).toBe("idle");
    expect(setUpStateNow("failed", false)).toBe("failed");
  });
});
