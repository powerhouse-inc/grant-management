import { describe, expect, it } from "vitest";
import type { ChatPrivacy } from "./private-data.js";
import {
  grantChatTools,
  readsTheVault,
  type ChatTool,
  type OwnTools,
} from "./tools.js";

const VAULT = "vault-drive-1";
const DRIVE = "drive-1";
const DRIVES = { vaultDriveId: VAULT, driveId: DRIVE };
const SECRET = "The finance lead distrusts open-source vendors";
const KEPT =
  "our board plans to sell the workshop to a larger rival next spring";

/** A host tool that records what it was called with and answers `result`. */
function hostTool(
  name: string,
  {
    vault = false,
    readOnly = true,
    result = { content: [{ type: "text", text: "{}" }], structuredContent: {} },
  }: { vault?: boolean; readOnly?: boolean; result?: unknown } = {},
) {
  const calls: Record<string, unknown>[] = [];
  const tool: ChatTool = {
    name,
    description: vault
      ? `Knowledge vault — ${name} reads the vault.`
      : `${name} from the host.`,
    inputSchema: {},
    annotations: { title: name, readOnlyHint: readOnly },
    callback: (args) => {
      calls.push(args);
      return Promise.resolve(result);
    },
  };
  return { tool, calls };
}

const envelope = (value: unknown) => ({
  content: [{ type: "text", text: JSON.stringify(value) }],
  structuredContent: value,
});

const PRIVACY: ChatPrivacy = {
  settings: {
    keptFromModels: [
      { id: "k-1", text: KEPT },
      { id: "k-2", documentId: "call-kept" },
      { id: "k-3", documentId: "note-closed" },
    ],
  },
  evidence: new Map([
    ["ev-open", { kind: "ACCOUNTS", confidential: false, personal: false }],
    ["ev-secret", { kind: "ACCOUNTS", confidential: true, personal: false }],
    ["ev-cv", { kind: "CV", confidential: false, personal: true }],
  ]),
};

const RECORDS: Record<string, string> = {
  "app-1": "grant-management/application",
  "company-1": "grant-management/company",
  "settings-1": "grant-management/settings",
  "ev-open": "grant-management/evidence",
  "ev-cv": "grant-management/evidence",
  "call-kept": "grant-management/call",
  [DRIVE]: "powerhouse/document-drive",
  "note-open": "bai/knowledge-note",
};
const SLUGS: Record<string, string> = {
  "our-settings": "settings-1",
  "pilot-app": "app-1",
};

/** The drive's rules as useChatSetup gives them: this drive's records, the person signed in. */
function own(extra: Partial<OwnTools> = {}): OwnTools {
  return {
    privacy: () => PRIVACY,
    inDrive: (id) =>
      id in RECORDS && RECORDS[id].startsWith("grant-management/"),
    resolve: (identifier) => {
      const id = SLUGS[identifier] ?? identifier;
      return Promise.resolve(
        id in RECORDS ? { id, documentType: RECORDS[id] } : null,
      );
    },
    writeRefusal: () => null,
    ...extra,
  };
}

const errorText = (out: unknown) =>
  (out as { isError?: boolean; content?: { text: string }[] }).isError
    ? (out as { content: { text: string }[] }).content[0].text
    : "";

describe("grantChatTools: which tools the chat offers", () => {
  it("keeps the reactor's document tools and the vault's reads, and leaves out the rest", () => {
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
      ...[
        "search_vault",
        "read_note",
        "read_document",
        "what_changed",
        "list_sources",
        "search_web",
        "read_url",
        "propose_work_changes",
      ].map((name) => hostTool(name, { vault: true }).tool),
    ];
    expect(grantChatTools(host, DRIVES).map((t) => t.name)).toEqual([
      "getDocumentModels",
      "getDocumentModelSchema",
      "getDrive",
      "getDocuments",
      "getDocument",
      "createDocument",
      "addActions",
      "deleteDocument",
      "search_vault",
      "read_note",
    ]);
  });

  it("keeps each tool's name, description, input and hints, which the approval card reads", () => {
    const add = hostTool("addActions", { readOnly: false });
    const [tool] = grantChatTools([add.tool], DRIVES, own());
    expect(tool).toMatchObject({
      name: "addActions",
      description: "addActions from the host.",
      inputSchema: {},
      annotations: { title: "addActions", readOnlyHint: false },
    });
  });
});

describe("grantChatTools: addActions", () => {
  const ok = envelope({ success: true });
  const send = async (
    actions: unknown,
    documentId = "app-1",
    extra: Partial<OwnTools> = {},
  ) => {
    const add = hostTool("addActions", { readOnly: false, result: ok });
    const [tool] = grantChatTools([add.tool], DRIVES, own(extra));
    return {
      out: await tool.callback({ documentId, actions }),
      calls: add.calls,
    };
  };

  it("passes the operations a person makes through the app's screens", async () => {
    const { out, calls } = await send([
      { type: "CONFIRM_BRIEF", input: { at: "2026-11-18T09:00:00.000Z" } },
    ]);
    expect(out).toEqual(ok);
    expect(calls).toHaveLength(1);
  });

  it("finds the record by its slug", async () => {
    const { out } = await send(
      [{ type: "REQUEST_DRAFT", input: { at: "2026-11-18T09:00:00.000Z" } }],
      "pilot-app",
    );
    expect(out).toEqual(ok);
  });

  it.each([
    ["WRITE_ROW", "a person's own words"],
    ["ANSWER_QUESTION", "a person's own words"],
    ["SET_BRIEF", "a person's own words"],
    ["SET_DETAILS", "a person's own words"],
    ["DRAFT_ROW", "a Grant Management job"],
    ["PROPOSE_JUDGEMENTS", "a Grant Management job"],
    ["SET_FIT", "a Grant Management job"],
    ["UNDO", "not an operation the chat may send"],
    ["REDO", "not an operation the chat may send"],
    ["PRUNE", "not an operation the chat may send"],
    ["DELETE_NODE", "not an operation the chat may send"],
  ])("refuses %s and sends nothing", async (type, why) => {
    const { out, calls } = await send([
      { type: "REOPEN_ROW", input: {} },
      { type, input: {} },
    ]);
    expect(errorText(out)).toContain(why);
    expect(calls).toEqual([]);
  });

  it("refuses a fact made by a person, and passes one marked as the model's", async () => {
    const person = await send(
      [{ type: "SET_FACT", input: { source: { kind: "PERSON" } } }],
      "company-1",
    );
    expect(errorText(person.out)).toContain("madeBy MODEL");
    const model = await send(
      [
        {
          type: "SET_FACT",
          input: { madeBy: "MODEL", source: { kind: "WEB" } },
        },
      ],
      "company-1",
    );
    expect(model.out).toEqual(ok);
  });

  it("refuses a record of another drive, and the drive itself", async () => {
    expect(
      errorText((await send([{ type: "REOPEN_ROW" }], "elsewhere")).out),
    ).toContain("no record");
    expect(
      errorText((await send([{ type: "REOPEN_ROW" }], DRIVE)).out),
    ).toContain("not a record of this");
  });

  it("refuses every write while nobody, or someone else, is signed in", async () => {
    const { out, calls } = await send([{ type: "REOPEN_ROW" }], "app-1", {
      writeRefusal: () => "Refused: nobody is signed in.",
    });
    expect(errorText(out)).toContain("nobody is signed in");
    expect(calls).toEqual([]);
  });

  it("changes nothing when it can't tell what the record is", async () => {
    const add = hostTool("addActions", { readOnly: false, result: ok });
    const [tool] = grantChatTools([add.tool], DRIVES, {});
    expect(
      errorText(
        await tool.callback({
          documentId: "app-1",
          actions: [{ type: "REOPEN_ROW" }],
        }),
      ),
    ).not.toBe("");
    expect(add.calls).toEqual([]);
  });
});

describe("grantChatTools: createDocument", () => {
  it("creates a grant record in this drive, and refuses settings and other drives", async () => {
    const create = hostTool("createDocument", {
      readOnly: false,
      result: envelope({ documentId: "app-2" }),
    });
    const [tool] = grantChatTools([create.tool], DRIVES, own());
    await tool.callback({
      documentType: "grant-management/application",
      name: "Pilot",
    });
    expect(create.calls).toEqual([
      {
        documentType: "grant-management/application",
        name: "Pilot",
        driveId: DRIVE,
      },
    ]);
    expect(
      errorText(
        await tool.callback({ documentType: "grant-management/settings" }),
      ),
    ).toContain("settings");
    expect(
      errorText(
        await tool.callback({ documentType: "powerhouse/document-drive" }),
      ),
    ).not.toBe("");
    expect(
      errorText(
        await tool.callback({
          documentType: "grant-management/call",
          driveId: "other",
        }),
      ),
    ).toContain("this Grant Management drive");
    expect(create.calls).toHaveLength(1);
  });

  it("lets the chat change a record it created before the drive lists it", async () => {
    const create = hostTool("createDocument", {
      readOnly: false,
      result: envelope({ documentId: "app-new" }),
    });
    const add = hostTool("addActions", {
      readOnly: false,
      result: envelope({ success: true }),
    });
    const tools = grantChatTools([create.tool, add.tool], DRIVES, {
      ...own(),
      resolve: (id) =>
        Promise.resolve({ id, documentType: "grant-management/application" }),
      inDrive: () => false,
    });
    await tools[0].callback({ documentType: "grant-management/application" });
    expect(
      errorText(
        await tools[1].callback({
          documentId: "app-new",
          actions: [{ type: "SET_CALL" }],
        }),
      ),
    ).toBe("");
    expect(
      errorText(
        await tools[1].callback({
          documentId: "app-other",
          actions: [{ type: "SET_CALL" }],
        }),
      ),
    ).not.toBe("");
  });
});

describe("grantChatTools: deleteDocument", () => {
  const ok = envelope({ documentId: "company-1" });

  it("refuses the settings document, by id or by slug, and the drive, and sends nothing", async () => {
    const del = hostTool("deleteDocument", { readOnly: false, result: ok });
    const [tool] = grantChatTools(
      [del.tool],
      DRIVES,
      own({ inDrive: (id) => id in RECORDS }),
    );
    expect(
      errorText(await tool.callback({ documentId: "settings-1" })),
    ).toContain("never deleted");
    expect(errorText(await tool.callback({ id: "our-settings" }))).toContain(
      "never deleted",
    );
    expect(errorText(await tool.callback({ documentId: DRIVE }))).toContain(
      "drive itself",
    );
    expect(
      errorText(await tool.callback({ documentId: "note-open" })),
    ).not.toBe("");
    expect(del.calls).toEqual([]);
  });

  it("deletes a record of this drive, by its id", async () => {
    const del = hostTool("deleteDocument", { readOnly: false, result: ok });
    const [tool] = grantChatTools([del.tool], DRIVES, own());
    expect(await tool.callback({ id: "call-kept" })).toEqual(ok);
    expect(del.calls).toEqual([{ documentId: "call-kept" }]);
  });

  it("deletes only what the screens delete: an early application, a file that isn't personal", async () => {
    const del = hostTool("deleteDocument", { readOnly: false, result: ok });
    const states: Record<string, unknown> = {
      "app-1": { stage: "PREPARING" },
      "pilot-app": { stage: "NO_GO" },
      "ev-open": { personal: false },
      "ev-cv": { personal: true },
    };
    const [tool] = grantChatTools(
      [del.tool],
      DRIVES,
      own({
        inDrive: (id) => id in RECORDS || id === "pilot-app",
        resolve: (id) =>
          Promise.resolve({
            id,
            documentType: RECORDS[id] ?? "grant-management/application",
            global: states[id],
          }),
      }),
    );
    expect(errorText(await tool.callback({ id: "app-1" }))).toContain(
      "being considered or after a no-go",
    );
    expect(errorText(await tool.callback({ id: "ev-cv" }))).toContain(
      "records that it must be erased for good",
    );
    expect(errorText(await tool.callback({ id: "company-1" }))).toContain(
      "no application applies as it",
    );
    expect(await tool.callback({ id: "pilot-app" })).toEqual(ok);
    expect(await tool.callback({ id: "ev-open" })).toEqual(ok);
    expect(del.calls).toEqual([
      { documentId: "pilot-app" },
      { documentId: "ev-open" },
    ]);
  });

  it("asks which record when the model names none", async () => {
    const del = hostTool("deleteDocument", { readOnly: false, result: ok });
    const [tool] = grantChatTools([del.tool], DRIVES, own());
    expect(errorText(await tool.callback({}))).toContain("say which record");
    expect(del.calls).toEqual([]);
  });
});

describe("grantChatTools: what a record read gives the model", () => {
  const read = async (
    view: Record<string, unknown>,
    args: Record<string, unknown> = {},
  ) => {
    const [tool] = grantChatTools(
      [hostTool("getDocument", { result: envelope({ document: view }) }).tool],
      DRIVES,
      own(),
    );
    return tool.callback({ documentId: String(view.id), ...args });
  };

  it("withholds confidential items", async () => {
    const out = await read({
      id: "company-1",
      documentType: "grant-management/company",
      state: {
        global: {
          facts: [{ value: "SMALL" }],
          confidentialItems: [{ id: "c-1", text: SECRET }],
        },
      },
    });
    expect(JSON.stringify(out)).not.toContain("distrusts");
    expect(out).toMatchObject({
      structuredContent: {
        document: { state: { global: { facts: [{ value: "SMALL" }] } } },
      },
    });
  });

  it("withholds a fact whose source is a confidential file, and keeps the others", async () => {
    const out = await read({
      id: "company-1",
      documentType: "grant-management/company",
      state: {
        global: {
          facts: [
            {
              id: "f-1",
              value: "12 staff",
              source: {
                kind: "EVIDENCE",
                documentId: "ev-open",
                seenAt: "2026-11-01T00:00:00.000Z",
              },
            },
            {
              id: "f-2",
              value: "Revenue 2.4M",
              source: {
                kind: "EVIDENCE",
                documentId: "ev-secret",
                quote: "revenue of 2.4M",
                seenAt: "2026-11-01T00:00:00.000Z",
              },
            },
          ],
        },
      },
    });
    const text = JSON.stringify(out);
    expect(text).toContain("12 staff");
    expect(text).not.toContain("2.4M");
  });

  it("hides a personal file's title and signer, and keeps its kind and dates", async () => {
    const out = await read({
      id: "ev-cv",
      documentType: "grant-management/evidence",
      state: {
        global: {
          kind: "CV",
          personal: true,
          confidential: false,
          title: "CV of Ana Novak",
          signedBy: "Ana Novak",
          validUntil: "2027-01-01T00:00:00.000Z",
        },
      },
    });
    const text = JSON.stringify(out);
    expect(text).not.toContain("Ana Novak");
    expect(text).toContain("2027-01-01");
  });

  it("withholds Settings' kept texts and people's emails", async () => {
    const out = await read({
      id: "settings-1",
      documentType: "grant-management/settings",
      state: {
        global: {
          people: [
            {
              id: "p-1",
              name: "Mira",
              email: "mira@example.org",
              mayDecide: true,
            },
          ],
          keptFromModels: [{ id: "k-1", text: KEPT }],
          pendingErasures: [
            {
              documentId: "x",
              name: "CV of Ana Novak",
              why: "deleted",
              deletedAt: "2026-11-01T00:00:00.000Z",
            },
          ],
        },
      },
    });
    const text = JSON.stringify(out);
    expect(text).not.toContain("larger rival");
    expect(text).not.toContain("mira@example.org");
    expect(text).not.toContain("Ana Novak");
    expect(text).toContain("Mira");
  });

  it("refuses a filtered read of a record with private parts", async () => {
    const out = await read(
      {
        id: "company-1",
        documentType: "grant-management/company",
        state: "Revenue 2.4M",
      },
      { filter: "$.global.facts[1].value" },
    );
    expect(errorText(out)).toContain("filter");
  });

  it("refuses a record outside this drive, such as a vault note read as a document", async () => {
    const out = await read({
      id: "note-open",
      documentType: "bai/knowledge-note",
      state: { global: { content: SECRET } },
    });
    expect(errorText(out)).toContain("not a record of this");
  });

  it("refuses a record kept from models, whole", async () => {
    const out = await read({
      id: "call-kept",
      documentType: "grant-management/call",
      state: { global: { title: "Secret call" } },
    });
    expect(JSON.stringify(out)).not.toContain("Secret call");
  });

  it("refuses a result that quotes a kept text", async () => {
    const out = await read({
      id: "app-1",
      documentType: "grant-management/application",
      state: { global: { lessons: [{ text: `We learned that ${KEPT}.` }] } },
    });
    expect(errorText(out)).toContain("kept from AI models");
  });

  it("lists this drive's records only", async () => {
    const [tool] = grantChatTools(
      [
        hostTool("getDocuments", {
          result: envelope({
            documents: [
              { id: "app-1", name: "A" },
              { id: "note-open", name: "N" },
            ],
          }),
        }).tool,
      ],
      DRIVES,
      own(),
    );
    expect(await tool.callback({ driveId: DRIVE })).toMatchObject({
      structuredContent: { documents: [{ id: "app-1", name: "A" }] },
    });
  });
});

describe("grantChatTools: the vault's tools", () => {
  it("read the vault named in Settings, and refuse any other drive", async () => {
    const search = hostTool("search_vault", {
      vault: true,
      result: envelope({ hits: [] }),
    });
    const [tool] = grantChatTools([search.tool], DRIVES, own());
    await tool.callback({ query: "microgrid eligibility" });
    expect(
      errorText(await tool.callback({ query: "x", driveId: DRIVE })),
    ).not.toBe("");
    expect(
      errorText(await tool.callback({ query: "x", driveId: "other-vault" })),
    ).not.toBe("");
    expect(search.calls).toEqual([
      { query: "microgrid eligibility", driveId: VAULT },
    ]);
  });

  it("give everything but documents kept from models, and drop links to those", async () => {
    const result = envelope({
      hits: [
        {
          documentId: "note-open",
          title: "Open",
          content: "Microgrids qualify.",
        },
        { documentId: "note-closed", title: "Closed", content: SECRET },
      ],
      related: [
        {
          documentId: "note-open",
          via: [
            {
              from: "note-closed",
              to: "note-open",
              linkType: "RELATES_TO",
              reason: SECRET,
            },
          ],
        },
      ],
      contested: [
        {
          documentId: "note-open",
          otherDocumentId: "note-closed",
          reason: SECRET,
        },
      ],
    });
    const [tool] = grantChatTools(
      [hostTool("search_vault", { vault: true, result }).tool],
      DRIVES,
      own(),
    );
    const out = await tool.callback({ query: "microgrids" });
    const text = JSON.stringify(out);
    expect(text).toContain("Microgrids qualify.");
    expect(text).not.toContain("distrusts");
    expect(text).not.toContain("Closed");
    expect(out).toMatchObject({ structuredContent: { withheldFromAi: 3 } });
  });

  it("refuse to read a note kept from models, and send nothing", async () => {
    const readNote = hostTool("read_note", {
      vault: true,
      result: envelope({ documentId: "note-closed", content: SECRET }),
    });
    const [tool] = grantChatTools([readNote.tool], DRIVES, own());
    expect(
      errorText(await tool.callback({ documentId: "note-closed" })),
    ).toContain("kept that vault document from AI models");
    expect(readNote.calls).toEqual([]);
    expect(errorText(await tool.callback({ documentId: "note-open" }))).toBe(
      "",
    );
  });

  it("refuse an answer that names no document it rests on", async () => {
    const odd = hostTool("keyword_search", {
      vault: true,
      result: { content: [{ type: "text", text: SECRET }] },
    });
    const [tool] = grantChatTools([odd.tool], DRIVES, own());
    expect(errorText(await tool.callback({ query: "vendors" }))).toContain(
      "could not be checked",
    );
  });
});

describe("grantChatTools: Grant Management's own tools", () => {
  it("uses its own reactor tools in place of the host's, and still withholds confidential items", async () => {
    const hostRead = hostTool("getDocument");
    const ownRead = hostTool("getDocument", {
      result: envelope({
        document: {
          id: "company-1",
          documentType: "grant-management/company",
          state: { global: { confidentialItems: [{ text: SECRET }] } },
        },
      }),
    });
    const tools = grantChatTools(
      [
        hostRead.tool,
        hostTool("addActions").tool,
        hostTool("search_vault", { vault: true }).tool,
      ],
      DRIVES,
      { ...own(), reactor: [ownRead.tool] },
    );
    expect(tools.map((t) => t.name)).toEqual(["getDocument", "search_vault"]);
    const out = await tools[0].callback({ documentId: "company-1" });
    expect(hostRead.calls).toEqual([]);
    expect(ownRead.calls).toEqual([{ documentId: "company-1" }]);
    expect(JSON.stringify(out)).not.toContain("distrusts");
  });

  it("adds its own tools after the host's, never in place of one with the same name", () => {
    const tools = grantChatTools(
      [
        hostTool("getDocument").tool,
        hostTool("document_history", { vault: true }).tool,
      ],
      DRIVES,
      {
        grant: [
          hostTool("getRecordHistory").tool,
          hostTool("document_history").tool,
        ],
      },
    );
    expect(tools.map((t) => t.name)).toEqual([
      "getDocument",
      "document_history",
      "getRecordHistory",
    ]);
    expect(tools[1].description).toMatch(/^Knowledge vault — /);
  });

  it("withholds a private file's history details and title", async () => {
    const history = hostTool("getRecordHistory", {
      result: envelope({
        documentId: "ev-cv",
        kind: "evidence",
        title: "CV of Ana Novak",
        history: [
          { change: "SET_DETAILS", details: { title: "CV of Ana Novak" } },
        ],
      }),
    });
    const [tool] = grantChatTools([], DRIVES, {
      ...own(),
      grant: [history.tool],
    });
    expect(
      JSON.stringify(await tool.callback({ documentId: "ev-cv" })),
    ).not.toContain("Ana Novak");
  });

  it("withholds the texts kept from models in Settings' history", async () => {
    const history = hostTool("getRecordHistory", {
      result: envelope({
        documentId: "settings-1",
        kind: "settings",
        history: [
          {
            change: "KEEP_FROM_MODELS",
            details: { id: "k-1", text: "the board plans" },
          },
          { change: "APPROVE_TOPIC", details: { topic: "energy" } },
        ],
      }),
    });
    const [tool] = grantChatTools([], DRIVES, {
      ...own(),
      grant: [history.tool],
    });
    const text = JSON.stringify(
      await tool.callback({ documentId: "settings-1" }),
    );
    expect(text).not.toContain("board plans");
    expect(text).toContain("energy");
  });
});

describe("readsTheVault: which of the chat's tools read the vault", () => {
  it("counts every tool but the drive's own reads and writes", () => {
    for (const name of [
      "getDocument",
      "addActions",
      "getRecentChanges",
      "getRecordHistory",
    ])
      expect(readsTheVault(name)).toBe(false);
    for (const name of ["search_vault", "read_document", "list_sources"])
      expect(readsTheVault(name)).toBe(true);
  });
});

describe("grantChatTools: a vault the person may not read", () => {
  it("leaves the vault's tools out, and keeps the drive's", () => {
    const tools = grantChatTools(
      [
        hostTool("getDocument").tool,
        hostTool("search_vault", { vault: true }).tool,
      ],
      DRIVES,
      { grant: [hostTool("getRecentChanges").tool], withoutVault: true },
    );
    expect(tools.map((t) => t.name)).toEqual([
      "getDocument",
      "getRecentChanges",
    ]);
  });
});

describe("grantChatTools: the AI rules", () => {
  const app = "grant-management/application";
  const call = "grant-management/call";
  const application = {
    callId: "call",
    aiRule: "ALLOWED",
    brief: { name: SECRET },
    rows: [
      {
        id: "row",
        state: "CONFIRMED",
        statements: [{ text: SECRET }],
        answer: SECRET,
      },
    ],
    findings: [{ id: "finding", state: "OPEN", text: SECRET }],
    packages: [{ text: SECRET }],
  };
  const doc = { id: "app", documentType: app, state: { global: application } };
  const banned = {
    aiRule: { rule: "BANNED" },
    summary: SECRET,
    files: [{ pages: [SECRET] }],
  };
  const invitation = {
    id: "call",
    documentType: call,
    state: { global: banned },
  };
  const allowed = { aiRule: { rule: "NOT_STATED" } };
  function tools(
    callState: unknown = banned,
    appState: unknown = application,
  ): OwnTools {
    return own({
      inDrive: (id) => ["app", "call", "company-1"].includes(id),
      resolve: (id) =>
        Promise.resolve(
          id === "call"
            ? { id, documentType: call, global: callState }
            : id === "app"
              ? { id, documentType: app, global: appState }
              : null,
        ),
    });
  }

  async function read(
    name: string,
    value: unknown,
    rules = tools(),
    args = {},
  ) {
    const { tool } = hostTool(name, { result: envelope(value) });
    const [wrapped] = grantChatTools([tool], DRIVES, {
      ...rules,
      grant: [tool],
    });
    return wrapped.callback(args);
  }

  it.each([
    ["getDocument", { document: doc }],
    ["getDocument", { document: invitation }],
    ["getDocuments", { documents: [doc, invitation] }],
    [
      "getDocuments",
      { documents: [{ id: "app", documentType: app, name: SECRET }] },
    ],
    [
      "getRecordHistory",
      {
        documentId: DRIVE,
        kind: "the Grant Management drive",
        history: [
          { change: "UPDATE_NODE", details: { id: "app", name: SECRET } },
        ],
      },
    ],
    [
      "getDrive",
      {
        drive: {
          id: DRIVE,
          documentType: "powerhouse/document-drive",
          state: { global: { nodes: [doc, invitation] } },
        },
      },
    ],
    [
      "getRecentChanges",
      { records: [{ documentId: "app", kind: "application", title: SECRET }] },
    ],
    [
      "getRecordHistory",
      {
        documentId: "app",
        kind: "application",
        title: SECRET,
        history: ["WRITE_ROW", "SET_BRIEF", "ANSWER_QUESTION", "DRAFT_ROW"].map(
          (change) => ({ change, details: { text: SECRET }, refused: SECRET }),
        ),
      },
    ],
    [
      "getRecordHistory",
      {
        documentId: "call",
        kind: "call",
        history: ["RECORD_READING", "CORRECT_ITEM"].map((change) => ({
          change,
          details: { words: SECRET },
        })),
      },
    ],
  ] as const)(
    "withholds banned text in both forms of %s",
    async (name, value) => {
      const out = await read(name, value);
      expect(JSON.stringify(out)).not.toContain(SECRET);
      expect(out).toMatchObject({ structuredContent: { aiWithheld: true } });
      expect(JSON.stringify(out)).toContain("funder bans AI");
    },
  );

  it("leaves unrecognised search and page tools out", () => {
    const grant = ["searchIndex", "getPage"].map((name) => hostTool(name).tool);
    expect(grantChatTools(grant, DRIVES, { ...tools(), grant })).toEqual([]);
  });

  it("lets a permitted history through unchanged", async () => {
    const history = {
      documentId: "app",
      kind: "application",
      history: [{ change: "SET_BRIEF", details: { name: "Harbour Fund" } }],
    };
    expect(await read("getRecordHistory", history, tools(allowed))).toEqual(
      envelope(history),
    );
  });

  it("refuses a drive filter that detaches a name from its record", async () => {
    const out = await read(
      "getDrive",
      { drive: { id: DRIVE, state: SECRET } },
      tools(),
      { filter: "$.global.nodes[0].name" },
    );
    expect(errorText(out)).toContain("filter");
    expect(JSON.stringify(out)).not.toContain(SECRET);
  });

  it("does not let a filter lift the words out of a banned call", async () => {
    const out = await read(
      "getDrive",
      { drive: { ...invitation, state: SECRET } },
      tools(),
      { filter: "$.global.summary" },
    );
    expect(JSON.stringify(out)).not.toContain(SECRET);
  });

  it("keeps readable records in a mixed list while withholding an undecided application", async () => {
    const undecided = { ...application, aiRule: "NOT_STATED" };
    const open = {
      ...invitation,
      state: { global: { ...allowed, summary: "Harbour Fund" } },
    };
    const out = await read(
      "getDocuments",
      {
        documents: [{ ...doc, state: { global: undecided } }, open],
      },
      tools(allowed, undecided),
    );
    expect(JSON.stringify(out)).not.toContain(SECRET);
    expect(JSON.stringify(out)).toContain("decider");
    expect(JSON.stringify(out)).toContain("Harbour Fund");
  });

  it("checks grant records embedded in vault search results too", async () => {
    const search = hostTool("search_vault", {
      vault: true,
      result: envelope({
        hits: [{ documentId: "note-open", related: [invitation] }],
      }),
    });
    const [tool] = grantChatTools([search.tool], DRIVES, tools());
    const out = await tool.callback({ query: "Harbour Fund" });
    expect(out).toMatchObject({ structuredContent: { aiWithheld: true } });
    expect(JSON.stringify(out)).not.toContain(SECRET);
  });

  it("cleans records embedded in a write receipt without blocking the write", async () => {
    const add = hostTool("addActions", {
      readOnly: false,
      result: envelope({ success: true, document: doc }),
    });
    const [tool] = grantChatTools([add.tool], DRIVES, tools());
    const out = await tool.callback({
      documentId: "app",
      actions: [{ type: "REQUEST_REFRESH" }],
    });
    expect(add.calls).toHaveLength(1);
    expect(out).toMatchObject({
      structuredContent: { success: true, aiWithheld: true },
    });
    expect(JSON.stringify(out)).not.toContain(SECRET);
  });

  it("checks text-only JSON and discards unchecked error data", async () => {
    for (const result of [
      { content: [{ type: "text", text: JSON.stringify({ document: doc }) }] },
      { isError: true, content: [{ type: "text", text: SECRET }] },
    ]) {
      const { tool } = hostTool("getDocument", { result });
      const [wrapped] = grantChatTools([tool], DRIVES, tools());
      expect(JSON.stringify(await wrapped.callback({}))).not.toContain(SECRET);
    }
  });

  it("keeps all permitted application text when disclosure is required", async () => {
    const global = { ...application, aiRule: "DISCLOSE" };
    const value = { document: { ...doc, state: { global } } };
    expect(await read("getDocument", value, tools(allowed, global))).toEqual(
      envelope(value),
    );
  });

  it("does not accept a missing call or the wrong id as permission", async () => {
    for (const readMany of [
      () => Promise.reject(new Error(SECRET)),
      () =>
        Promise.resolve([{ id: "other", documentType: call, global: allowed }]),
    ]) {
      const out = await read(
        "getDocument",
        { document: doc },
        { ...tools(), readMany },
      );
      expect(JSON.stringify(out)).not.toContain(SECRET);
      expect(out).toMatchObject({ structuredContent: { aiWithheld: true } });
    }
  });

  it("checks a listing in one batch, matching by id regardless of order", async () => {
    const batches: string[][] = [];
    const rules = tools();
    rules.readMany = (ids) => {
      batches.push(ids);
      return Promise.resolve([
        { id: "call", documentType: call, global: banned },
        { id: "app", documentType: app, global: application },
      ]);
    };
    const out = await read(
      "getDocuments",
      {
        documents: [
          { id: "app", documentType: app, name: SECRET },
          { id: "call", documentType: call, name: SECRET },
        ],
      },
      rules,
    );
    expect(batches).toEqual([["app", "call"]]);
    expect(JSON.stringify(out)).not.toContain(SECRET);
  });

  it("rechecks the linked call for each tool result, including after a ban", async () => {
    const rules = tools(allowed);
    const { tool } = hostTool("getDocument", {
      result: envelope({ document: doc }),
    });
    const [wrapped] = grantChatTools([tool], DRIVES, rules);
    expect(await wrapped.callback({})).toEqual(envelope({ document: doc }));
    rules.resolve = tools().resolve;
    expect(JSON.stringify(await wrapped.callback({}))).not.toContain(SECRET);
  });

  it("withholds a fact based on a quote from a banned call", async () => {
    const fact = {
      value: SECRET,
      source: { kind: "CALL", documentId: "call", quote: SECRET },
    };
    const out = await read("getDocument", {
      document: {
        id: "company-1",
        documentType: "grant-management/company",
        state: { global: { facts: [fact] } },
      },
    });
    expect(JSON.stringify(out)).not.toContain(SECRET);
  });
});
