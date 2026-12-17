import { describe, expect, it } from "vitest";
import { grantChatTools, readsTheVault, type ChatTool } from "./tools.js";

const VAULT = "vault-drive-1";
const DRIVE = "drive-1";
const DRIVES = { vaultDriveId: VAULT, driveId: DRIVE };
const SECRET = "The finance lead distrusts open-source vendors";

/** A host tool that records what it was called with and answers `result`. */
function hostTool(
  name: string,
  {
    vault = false,
    readOnly = true,
    result = { content: [{ type: "text", text: "{}" }], structuredContent: {} },
  } = {},
) {
  const calls: Record<string, unknown>[] = [];
  const tool: ChatTool = {
    name,
    description: vault ? `Knowledge vault — ${name} reads the vault.` : `${name} from the host.`,
    inputSchema: {},
    annotations: { title: name, readOnlyHint: readOnly },
    callback: (args) => {
      calls.push(args);
      return Promise.resolve(result);
    },
  };
  return { tool, calls };
}

describe("grantChatTools: which tools the chat offers", () => {
  it("keeps the reactor's document tools and the vault's, and leaves out the rest", () => {
    const host = [
      ...[
        "getDocumentModels",
        "getDocumentModelSchema",
        "getDrives",
        "getDrive",
        "getDocuments",
        "getDocument",
        "createDocument",
        "addActions",
        "deleteDocument",
        "addDrive",
        "deleteDrive",
        "listSwitchboards",
        "getSwitchboardSchema",
        "getConnectors",
        "fireWorkflow",
      ].map((name) => hostTool(name).tool),
      hostTool("search_vault", { vault: true }).tool,
      hostTool("read_document", { vault: true }).tool,
    ];
    expect(grantChatTools(host, DRIVES).map((t) => t.name)).toEqual([
      "getDocumentModels",
      "getDocumentModelSchema",
      "getDrives",
      "getDrive",
      "getDocuments",
      "getDocument",
      "createDocument",
      "addActions",
      "deleteDocument",
      "search_vault",
      "read_document",
    ]);
  });
});

describe("grantChatTools: the write tools", () => {
  it("passes actions to the reactor like any other write: the approval card asks", async () => {
    const answer = {
      content: [{ type: "text", text: '{"success":true}' }],
      structuredContent: { success: true },
    };
    const add = hostTool("addActions", { readOnly: false, result: answer });
    const [tool] = grantChatTools([add.tool], DRIVES);
    const args = {
      documentId: "app-1",
      actions: [{ type: "CONFIRM_BRIEF", input: { at: "2026-11-18T09:00:00.000Z" } }],
    };
    expect(await tool.callback(args)).toEqual(answer);
    expect(add.calls).toEqual([args]);
  });

  it("passes ordinary actions to the reactor and returns its answer", async () => {
    const answer = {
      content: [{ type: "text", text: '{"success":true}' }],
      structuredContent: { success: true },
    };
    const add = hostTool("addActions", { readOnly: false, result: answer });
    const [tool] = grantChatTools([add.tool], DRIVES);
    const args = { documentId: "app-1", actions: [{ type: "SET_BRIEF", input: { name: "Pilot" } }] };
    expect(await tool.callback(args)).toEqual(answer);
    expect(add.calls).toEqual([args]);
  });

  it("keeps each tool's name, description, input and hints, which the approval card reads", () => {
    const add = hostTool("addActions", { readOnly: false });
    const [tool] = grantChatTools([add.tool], DRIVES);
    expect(tool).toMatchObject({
      name: "addActions",
      description: "addActions from the host.",
      inputSchema: {},
      annotations: { title: "addActions", readOnlyHint: false },
    });
  });
});

describe("grantChatTools: the delete tool", () => {
  const ok = {
    content: [{ type: "text", text: '{"documentId":"company-1"}' }],
    structuredContent: { documentId: "company-1" },
  };

  it("refuses what the drive keeps, with its reason, and sends nothing", async () => {
    const del = hostTool("deleteDocument", { readOnly: false, result: ok });
    const asked: string[] = [];
    const [tool] = grantChatTools([del.tool], DRIVES, {
      deleteCheck: (id) => {
        asked.push(id);
        return Promise.resolve("The settings document is never deleted; change its values instead.");
      },
    });
    expect(await tool.callback({ documentId: "settings-1" })).toEqual({
      isError: true,
      content: [
        {
          type: "text",
          text: "Error: The settings document is never deleted; change its values instead.",
        },
      ],
    });
    expect(asked).toEqual(["settings-1"]);
    expect(del.calls).toEqual([]);
  });

  it("passes a delete the drive allows, named by documentId or id", async () => {
    const del = hostTool("deleteDocument", { readOnly: false, result: ok });
    const [tool] = grantChatTools([del.tool], DRIVES, { deleteCheck: () => Promise.resolve(null) });
    expect(await tool.callback({ documentId: "company-1" })).toEqual(ok);
    expect(await tool.callback({ id: "company-1" })).toEqual(ok);
    expect(del.calls).toEqual([{ documentId: "company-1" }, { id: "company-1" }]);
  });

  it("asks which record when the model names none", async () => {
    const del = hostTool("deleteDocument", { readOnly: false, result: ok });
    const [tool] = grantChatTools([del.tool], DRIVES, { deleteCheck: () => Promise.resolve(null) });
    expect(await tool.callback({})).toMatchObject({ isError: true });
    expect(del.calls).toEqual([]);
  });
});

describe("grantChatTools: what reaches the model", () => {
  const recordRead = {
    content: [{ type: "text", text: "{}" }],
    structuredContent: {
      document: {
        id: "company-1",
        documentType: "grant-management/company",
        state: { global: { facts: [{ value: "SMALL" }], confidentialItems: [{ id: "c-1", text: SECRET }] } },
      },
    },
  };

  it("withholds confidential items from a record read", async () => {
    const [tool] = grantChatTools([hostTool("getDocument", { result: recordRead }).tool], DRIVES);
    const out = await tool.callback({ documentId: "company-1" });
    expect(JSON.stringify(out)).not.toContain("distrusts");
    expect(out).toMatchObject({ structuredContent: { document: { state: { global: { facts: [{ value: "SMALL" }] } } } } });
  });

  it("refuses a filtered read that could reach them", async () => {
    const [tool] = grantChatTools([hostTool("getDrive", { result: recordRead }).tool], DRIVES);
    const out = await tool.callback({ documentId: "company-1", filter: "$..text" });
    expect(out).toMatchObject({ isError: true });
  });
});

describe("grantChatTools: the vault's tools", () => {
  it("read the vault named in Settings when the model names no drive", async () => {
    const search = hostTool("search_vault", { vault: true });
    const [tool] = grantChatTools([search.tool], DRIVES);
    await tool.callback({ query: "microgrid eligibility" });
    expect(search.calls).toEqual([{ query: "microgrid eligibility", driveId: VAULT }]);
  });

  it("refuse the Grant Management drive, and say what to use", async () => {
    const search = hostTool("search_vault", { vault: true });
    const [tool] = grantChatTools([search.tool], DRIVES);
    const out = await tool.callback({ query: "x", driveId: DRIVE });
    expect(search.calls).toEqual([]);
    expect(out).toMatchObject({ isError: true });
  });

  it("withhold confidential items when one is pointed at a record in another drive", async () => {
    const vaultRead = {
      content: [{ type: "text", text: 'read grant-management/company "Northlight"' }],
      structuredContent: {
        documentType: "grant-management/company",
        meta: { confidentialItems: { count: 1, first: [{ text: SECRET }] } },
      },
    };
    const [tool] = grantChatTools([hostTool("read_document", { vault: true, result: vaultRead }).tool], DRIVES);
    const out = await tool.callback({ documentId: "company-1", driveId: "other-drive" });
    expect(JSON.stringify(out)).not.toContain("distrusts");
  });
});

describe("grantChatTools: Grant Management's own tools", () => {
  it("uses its own reactor tools in place of the host's, and still withholds confidential items", async () => {
    const hostRead = hostTool("getDocument");
    const ownRead = hostTool("getDocument", {
      result: {
        content: [{ type: "text", text: "{}" }],
        structuredContent: {
          document: {
            id: "company-1",
            documentType: "grant-management/company",
            state: { global: { confidentialItems: [{ text: SECRET }] } },
          },
        },
      },
    });
    const tools = grantChatTools(
      [hostRead.tool, hostTool("addActions").tool, hostTool("search_vault", { vault: true }).tool],
      DRIVES,
      { reactor: [ownRead.tool] },
    );
    expect(tools.map((t) => t.name)).toEqual(["getDocument", "search_vault"]);
    const out = await tools[0].callback({ documentId: "company-1" });
    expect(hostRead.calls).toEqual([]);
    expect(ownRead.calls).toEqual([{ documentId: "company-1" }]);
    expect(JSON.stringify(out)).not.toContain("distrusts");
  });

  it("adds its own tools after the host's, never in place of one with the same name", () => {
    const tools = grantChatTools(
      [hostTool("getDocument").tool, hostTool("document_history", { vault: true }).tool],
      DRIVES,
      { grant: [hostTool("getRecordHistory").tool, hostTool("document_history").tool] },
    );
    expect(tools.map((t) => t.name)).toEqual(["getDocument", "document_history", "getRecordHistory"]);
    expect(tools[1].description).toMatch(/^Knowledge vault — /);
  });
});

describe("readsTheVault: which of the chat's tools read the vault", () => {
  it("counts every tool but the drive's own reads and writes", () => {
    for (const name of ["getDocument", "addActions", "getRecentChanges", "getRecordHistory"])
      expect(readsTheVault(name)).toBe(false);
    for (const name of ["search_vault", "read_document", "list_sources"])
      expect(readsTheVault(name)).toBe(true);
  });
});

describe("grantChatTools: a vault the person may not read", () => {
  it("leaves the vault's tools out, and keeps the drive's", () => {
    const tools = grantChatTools(
      [hostTool("getDocument").tool, hostTool("search_vault", { vault: true }).tool],
      DRIVES,
      { grant: [hostTool("getRecentChanges").tool], withoutVault: true },
    );
    expect(tools.map((t) => t.name)).toEqual(["getDocument", "getRecentChanges"]);
  });
});
