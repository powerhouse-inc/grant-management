import type { Action, PHDocument } from "document-model";
import { describe, expect, it, vi } from "vitest";
import { makeDriveWrite, type DriveWritePorts } from "./drive-write.js";

const say = {
  viewOnly: "View only.",
  noServer: "No server.",
  signIn: "Sign in.",
};
const action = (id: string) => ({ id, type: "SET_NAME" }) as unknown as Action;
const doc = { header: { id: "d-1" } } as unknown as PHDocument;

function ports(over: Partial<DriveWritePorts> = {}) {
  const write = vi.fn(() =>
    Promise.resolve({ document: doc, rejected: [] as never[] }),
  );
  const syncTree = vi.fn(() => Promise.resolve());
  const renameOnServer = vi.fn(() => Promise.resolve());
  const deleteOnServer = vi.fn(() => Promise.resolve());
  const all: DriveWritePorts = {
    live: { write, syncTree },
    writable: true,
    canSign: () => true,
    renameOnServer,
    deleteOnServer,
    say,
    ...over,
  };
  return { all, write, syncTree, renameOnServer, deleteOnServer };
}

describe("makeDriveWrite", () => {
  it("sends a signed person's change and reports what was refused", async () => {
    const p = ports();
    const onErrors = vi.fn();
    const onSuccess = vi.fn();
    await makeDriveWrite(p.all).dispatchTo(
      action("a"),
      "d-1",
      onErrors,
      onSuccess,
    );
    expect(p.write).toHaveBeenCalledWith("d-1", [action("a")]);
    expect(onErrors).not.toHaveBeenCalled();
    expect(onSuccess).toHaveBeenCalledWith(doc, { rejected: [] });

    const refused = Object.assign(new Error("No row has id r."), {});
    p.write.mockResolvedValueOnce({
      document: doc,
      rejected: [refused] as never[],
    });
    await makeDriveWrite(p.all).dispatchTo([action("b")], "d-1", onErrors);
    expect(onErrors).toHaveBeenCalledWith([refused]);
  });

  it("refuses a change while signed out and sends nothing", async () => {
    const p = ports({ canSign: () => false });
    const onErrors = vi.fn();
    await makeDriveWrite(p.all).dispatchTo(action("a"), "d-1", onErrors);
    expect(p.write).not.toHaveBeenCalled();
    expect(onErrors).toHaveBeenCalledWith([new Error("Sign in.")]);
    // The dispatcher an editor gets is refused the same way.
    const write = makeDriveWrite(p.all);
    const dispatch = write.dispatcher("d-1");
    expect(write.dispatcher("d-1")).toBe(dispatch);
    dispatch(action("a"), onErrors);
    dispatch(undefined);
    await Promise.resolve();
    await Promise.resolve();
    expect(p.write).not.toHaveBeenCalled();
  });

  it("lets the first decider be added unsigned, and nothing else", async () => {
    const p = ports({ canSign: () => false });
    await makeDriveWrite(p.all).dispatchUnsigned(action("a"), "settings-1");
    expect(p.write).toHaveBeenCalledWith("settings-1", [action("a")]);
  });

  it("tells a view-only member and a drive on no server why", async () => {
    const onErrors = vi.fn();
    await makeDriveWrite(ports({ writable: false }).all).dispatchTo(
      action("a"),
      "d-1",
      onErrors,
    );
    expect(onErrors).toHaveBeenLastCalledWith([new Error("View only.")]);
    await makeDriveWrite(ports({ live: undefined }).all).dispatchUnsigned(
      action("a"),
      "d-1",
      onErrors,
    );
    expect(onErrors).toHaveBeenLastCalledWith([new Error("No server.")]);
  });

  it("turns a failed write into an error", async () => {
    const p = ports();
    p.write.mockRejectedValueOnce(new Error("offline"));
    const onErrors = vi.fn();
    await makeDriveWrite(p.all).dispatchTo(action("a"), "d-1", onErrors);
    expect(onErrors).toHaveBeenCalledWith([new Error("offline")]);
    p.write.mockRejectedValueOnce("plain");
    await makeDriveWrite(p.all).dispatchTo(action("a"), "d-1", onErrors);
    expect(onErrors).toHaveBeenLastCalledWith([new Error("plain")]);
  });

  it("renames and deletes, and throws the reason when it may not", async () => {
    const p = ports();
    const write = makeDriveWrite(p.all);
    await write.rename("d-1", "New");
    await write.remove("d-1");
    expect(p.renameOnServer).toHaveBeenCalledWith("d-1", "New");
    expect(p.deleteOnServer).toHaveBeenCalledWith("d-1");
    expect(p.syncTree).toHaveBeenCalledTimes(2);

    const viewOnly = makeDriveWrite(ports({ writable: false }).all);
    await expect(viewOnly.rename("d-1", "New")).rejects.toThrow("View only.");
    await expect(viewOnly.remove("d-1")).rejects.toThrow("View only.");
    const nowhere = makeDriveWrite(ports({ live: undefined }).all);
    await expect(nowhere.remove("d-1")).rejects.toThrow("No server.");
  });
});

it("says a lost connection in the words of the app, for a record and for the drive", async () => {
  const plain = new Error(say.noServer);
  const lost = () => Promise.reject(new TypeError(say.signIn));
  const live = { write: lost, syncTree: lost };
  const { all } = ports({
    live,
    plainly: () => plain,
    renameOnServer: lost,
  });
  const write = makeDriveWrite(all);
  const onErrors = vi.fn();
  await write.dispatchTo(action(say.signIn), say.signIn, onErrors);
  expect(onErrors).toHaveBeenCalledWith([plain]);
  await expect(write.rename(say.signIn, say.signIn)).rejects.toBe(plain);
  // The delete went through: that the tree cannot be read now is no failure of it.
  await expect(write.remove(say.signIn)).resolves.toBeUndefined();
});
