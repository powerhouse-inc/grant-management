import type { Action } from "document-model";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  plainError,
  grantsQuery,
  listPowerBdLeadIds,
  listPowerBdLeads,
  listVaultsOnServer,
  problemOf,
  readSwitchboardAddress,
  relateToPowerBdOnServer,
  setServerPorts,
  uploadToServer,
  vaultQuery,
  writeOnServer,
  type ServerClient,
  type ServerPorts,
} from "../server.js";
import { strings } from "../../ui/strings.js";

const URL = "https://switchboard.example/graphql";
const VAULT_URL = "https://vault.example/graphql";

type Doc = Awaited<ReturnType<ServerClient["execute"]>>;

const action = (id: string, type = "CORRECT_DETAILS"): Action => ({
  id,
  type,
  input: {},
  scope: "global",
  timestampUtcMs: "2026-12-17T09:00:00.000Z",
});

/** A document as the server returns it, with the operations it appended. */
const answered = (
  operations: { error?: string; action?: { id?: string } }[] = [],
  id = "doc-1",
): Doc =>
  ({
    header: { id, name: "", slug: "" },
    operations: { global: operations },
  }) as unknown as Doc;

/** Stand-in ports. Nothing here leaves the process. */
function standIn(options: {
  signedIn?: boolean;
  client?: Partial<ServerClient>;
  upload?: ServerPorts["upload"];
  graphqlUrl?: ServerPorts["graphqlUrl"];
  vaultGraphqlUrl?: ServerPorts["vaultGraphqlUrl"];
}) {
  const calls: string[] = [];
  const clientUrls: string[] = [];
  const client: ServerClient = {
    request: () => Promise.reject(new Error("no request stand-in")),
    execute: () => Promise.resolve(answered()),
    newDocument: (documentType, given) => {
      calls.push(
        `newDocument:${documentType}:${given?.parentIdentifier ?? ""}`,
      );
      return Promise.resolve(answered([], "new-1"));
    },
    create: (document) => {
      calls.push(`create:${document.header.id}`);
      return Promise.resolve(document);
    },
    ...options.client,
  };
  const ports: ServerPorts = {
    graphqlUrl: options.graphqlUrl ?? (() => Promise.resolve(URL)),
    client: (graphqlUrl) => {
      clientUrls.push(graphqlUrl);
      return client;
    },
    signedIn: () => options.signedIn ?? true,
    upload:
      options.upload ??
      ((file, documentId) => {
        calls.push(`upload:${file.name}:${file.type}:${documentId}`);
        return Promise.resolve("attachment://v1:abc");
      }),
    vaultGraphqlUrl:
      options.vaultGraphqlUrl ??
      ((driveId, route) => {
        calls.push(`vaultGraphqlUrl:${driveId}:${route}`);
        return Promise.resolve(VAULT_URL);
      }),
  };
  restore = setServerPorts(ports);
  return { calls, clientUrls };
}

let restore: (() => void) | undefined;
afterEach(() => {
  restore?.();
  restore = undefined;
});

const LOST = "Failed to fetch";
const NOT_SAVED =
  "We couldn't save this change. Check your connection and try again.";

describe("problemOf", () => {
  const http = (status: number) =>
    Object.assign(new Error(`HTTP ${status}`), { response: { status } });
  const graphql = (code: string, message = "No.") =>
    Object.assign(new Error("GraphQL Error"), {
      response: { status: 200, errors: [{ message, extensions: { code } }] },
    });
  const named = (name: string, message = "x") =>
    Object.assign(new Error(message), { name });

  it("asks a stranger to sign in", () => {
    expect(problemOf(http(401), true).kind).toBe("NOT_SIGNED_IN");
    expect(problemOf(http(403), false).kind).toBe("NOT_SIGNED_IN");
    expect(problemOf(graphql("UNAUTHENTICATED"), true).kind).toBe(
      "NOT_SIGNED_IN",
    );
    expect(problemOf(new Error("Forbidden"), false).kind).toBe("NOT_SIGNED_IN");
  });

  it("tells a signed-in person they are not allowed", () => {
    expect(problemOf(http(403), true).kind).toBe("FORBIDDEN");
    expect(problemOf(graphql("FORBIDDEN"), true).kind).toBe("FORBIDDEN");
    expect(problemOf(named("AuthorizationDeniedError"), true).kind).toBe(
      "FORBIDDEN",
    );
    expect(problemOf(new Error("Unauthorized"), true).kind).toBe("FORBIDDEN");
  });

  it("gives a refused change with the reducer's reason in the app's words", () => {
    expect(
      problemOf(
        graphql(
          "OPERATION_REJECTED",
          "Only a person who may decide can do this.",
        ),
        true,
      ),
    ).toEqual({
      kind: "REJECTED",
      message: "Only a person who may decide can do this.",
    });
    expect(
      problemOf(graphql("OPERATION_REJECTED", "No person has id p-9."), true),
    ).toEqual({
      kind: "REJECTED",
      message:
        "That person is no longer on the list. Reload to see the latest.",
    });
    expect(problemOf(graphql("OPERATION_REJECTED", ""), true)).toEqual({
      kind: "REJECTED",
      message: "The change was refused.",
    });
  });

  it("says the server can't be reached", () => {
    expect(problemOf(new TypeError("Failed to fetch"), true).kind).toBe(
      "OFFLINE",
    );
    expect(problemOf(named("TimeoutError"), true).kind).toBe("OFFLINE");
    expect(problemOf(named("AbortError"), true).kind).toBe("OFFLINE");
    expect(problemOf(http(503), true).kind).toBe("OFFLINE");
    expect(problemOf(new Error("connect ECONNREFUSED"), true).kind).toBe(
      "OFFLINE",
    );
  });

  it("says when it can't tell which server holds the calls", () => {
    expect(problemOf(named("SwitchboardLookupError"), true)).toEqual({
      kind: "OTHER",
      message:
        "We couldn't find where this drive is kept. Reload the page and try again.",
    });
  });

  it("says a refusal that came without its code in plain words", () => {
    expect(
      problemOf(graphql("INTERNAL_SERVER_ERROR", "No fact has id f-1."), true),
    ).toEqual({
      kind: "REJECTED",
      message: "That fact is no longer there. Reload to see the latest.",
    });
    expect(problemOf(new Error("No signer has id s-2."), true)).toEqual({
      kind: "REJECTED",
      message: "That signer is no longer there. Reload to see the latest.",
    });
  });

  it("keeps a text for people, and says anything else in plain words", () => {
    expect(
      problemOf(graphql("BAD_USER_INPUT", "Unknown field."), true),
    ).toMatchObject({ kind: "OTHER", message: "Unknown field." });
    expect(problemOf("plain text", true, "load this")).toEqual({
      kind: "OTHER",
      message: "We couldn't load this. Please try again.",
      said: "plain text",
    });
    expect(problemOf(new Error(""), true)).toMatchObject({
      kind: "OTHER",
      message: "We couldn't complete your request. Please try again.",
    });
  });

  it("tells a lost connection from an update that is under way", () => {
    expect(problemOf(new TypeError(LOST), true, "load this")).toEqual({
      kind: "OFFLINE",
      message: "We couldn't load this. Check your connection and try again.",
    });
    const away = Object.assign(new Error("HTTP 503"), {
      response: { status: 503 },
    });
    expect(problemOf(away, true, "load this")).toEqual({
      kind: "OFFLINE",
      message: "We couldn't load this. Please try again in a moment.",
    });
  });
});

describe("grantsQuery", () => {
  it("answers with the server's data", async () => {
    const asked: unknown[] = [];
    standIn({
      client: {
        request: <T>(query: string, variables?: object) => {
          asked.push([query, variables]);
          return Promise.resolve({ grantsNow: { now: "x", items: [] } } as T);
        },
      },
    });
    expect(await grantsQuery("query Q", { driveId: "company-drive" })).toEqual({
      ok: true,
      value: { grantsNow: { now: "x", items: [] } },
    });
    expect(asked).toEqual([["query Q", { driveId: "company-drive" }]]);
  });

  it("asks the current drive's server directly, with no extra drive to find", async () => {
    let requested = false;
    standIn({
      client: {
        request: <T>() => {
          requested = true;
          return Promise.resolve({} as T);
        },
      },
    });
    expect(await grantsQuery("query Q", { driveId: "company-drive" })).toEqual({
      ok: true,
      value: {},
    });
    expect(requested).toBe(true);
  });

  it("says a stranger must sign in when the server refuses", async () => {
    standIn({
      signedIn: false,
      client: {
        request: () =>
          Promise.reject(
            Object.assign(new Error("HTTP 401"), {
              response: { status: 401 },
            }),
          ),
      },
    });
    expect(await grantsQuery("query Q")).toMatchObject({
      ok: false,
      problem: { kind: "NOT_SIGNED_IN" },
    });
  });
});

describe("vaultQuery", () => {
  it("reads the vault through its own server without looking for the calls drive", async () => {
    const asked: unknown[] = [];
    const { calls, clientUrls } = standIn({
      client: {
        request: <T>(query: string, variables?: object) => {
          asked.push([query, variables]);
          return Promise.resolve({
            knowledgeGraphNodes: [{ documentId: "n1" }],
          } as T);
        },
      },
    });
    expect(
      await vaultQuery(" vault-drive ", "query V", { driveId: "vault-drive" }),
    ).toEqual({
      ok: true,
      value: { knowledgeGraphNodes: [{ documentId: "n1" }] },
    });
    expect(asked).toEqual([["query V", { driveId: "vault-drive" }]]);
    expect(calls).toEqual(["vaultGraphqlUrl:vault-drive:knowledge-graph"]);
    expect(clientUrls).toEqual([VAULT_URL]);
  });

  it("tries the other graph route on 404, and remembers the one that answered", async () => {
    let attempts = 0;
    const { calls, clientUrls } = standIn({
      vaultGraphqlUrl: (driveId, route) => {
        calls.push(`vaultGraphqlUrl:${driveId}:${route}`);
        return Promise.resolve(`https://vault.example/graphql/${route}`);
      },
      client: {
        request: <T>() => {
          attempts += 1;
          if (attempts === 1) {
            return Promise.reject(
              Object.assign(new Error("HTTP 404"), {
                response: { status: 404 },
              }),
            );
          }
          return Promise.resolve({ knowledgeGraphNodes: [] } as T);
        },
      },
    });
    expect(await vaultQuery("vault-drive", "query V")).toEqual({
      ok: true,
      value: { knowledgeGraphNodes: [] },
    });
    expect(clientUrls).toEqual([
      "https://vault.example/graphql/knowledge-graph",
      "https://vault.example/graphql/knowledgeGraph",
    ]);
    expect(calls).toEqual([
      "vaultGraphqlUrl:vault-drive:knowledge-graph",
      "vaultGraphqlUrl:vault-drive:knowledgeGraph",
    ]);

    expect(await vaultQuery("vault-drive", "query V")).toEqual({
      ok: true,
      value: { knowledgeGraphNodes: [] },
    });
    expect(clientUrls.slice(2)).toEqual([
      "https://vault.example/graphql/knowledgeGraph",
    ]);
    expect(calls.slice(2)).toEqual([
      "vaultGraphqlUrl:vault-drive:knowledgeGraph",
    ]);
  });

  it("says the server has no vault when neither graph route exists", async () => {
    standIn({
      vaultGraphqlUrl: (driveId, route) =>
        Promise.resolve(`https://vault.example/graphql/${driveId}/${route}`),
      client: {
        request: () =>
          Promise.reject(
            Object.assign(new Error("HTTP 404"), {
              response: { status: 404 },
            }),
          ),
      },
    });
    const result = await vaultQuery("vault-drive", "query V");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.problem.kind).toBe("OTHER");
      expect(result.problem.message).toContain("isn't available here yet");
    }
  });

  it("says the vault's server can't be found", async () => {
    standIn({
      vaultGraphqlUrl: () =>
        Promise.reject(
          Object.assign(new Error("several switchboards"), {
            name: "SwitchboardLookupError",
          }),
        ),
    });
    const result = await vaultQuery("vault-drive", "query V");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.problem.kind).toBe("OTHER");
      expect(result.problem.message).toContain(
        "couldn't find the knowledge vault",
      );
    }
  });

  it("passes on another lookup problem", async () => {
    standIn({
      graphqlUrl: () => Promise.resolve(URL),
      vaultGraphqlUrl: () => Promise.reject(new Error("Broken.")),
    });
    expect(await vaultQuery("vault-drive", "query V")).toEqual({
      ok: false,
      problem: {
        kind: "OTHER",
        message:
          "We couldn't load this from the knowledge vault. Please try again.",
        said: "Broken.",
      },
    });
  });

  it("says a stranger must sign in when the vault refuses", async () => {
    standIn({
      signedIn: false,
      client: {
        request: () =>
          Promise.reject(
            Object.assign(new Error("HTTP 401"), {
              response: { status: 401 },
            }),
          ),
      },
    });
    expect(await vaultQuery("vault-drive", "query V")).toMatchObject({
      ok: false,
      problem: { kind: "NOT_SIGNED_IN" },
    });
  });
});

describe("writeOnServer", () => {
  it("never sends a change that nobody signed", async () => {
    let sent = false;
    standIn({
      signedIn: false,
      client: {
        execute: () => {
          sent = true;
          return Promise.resolve(answered());
        },
      },
    });
    expect(await writeOnServer("call-1", [action("a-1")])).toEqual({
      ok: false,
      problem: { kind: "NOT_SIGNED_IN", message: "Sign in to do this." },
    });
    expect(sent).toBe(false);
  });

  it("sends the actions to the document's main branch", async () => {
    const sent: unknown[] = [];
    standIn({
      client: {
        execute: (documentId, branch, actions) => {
          sent.push([documentId, branch, actions.map((each) => each.id)]);
          return Promise.resolve(answered([{ action: { id: "a-1" } }]));
        },
      },
    });
    expect(await writeOnServer("call-1", [action("a-1")])).toEqual({
      ok: true,
      value: undefined,
    });
    expect(sent).toEqual([["call-1", "main", ["a-1"]]]);
  });

  it("gives the reducer's reason when an action is refused", async () => {
    standIn({
      client: {
        execute: () =>
          Promise.resolve(
            answered([
              { action: { id: "older" }, error: "An older refusal." },
              {
                action: { id: "a-1" },
                error: "No date of the call has id d-4.",
              },
              { action: { id: "a-2" } },
            ]),
          ),
      },
    });
    expect(
      await writeOnServer("call-1", [action("a-1"), action("a-2")]),
    ).toEqual({
      ok: false,
      problem: {
        kind: "REJECTED",
        message:
          "That date is no longer on the call. Reload to see the latest.",
      },
    });
  });

  it("counts a refusal it can't tie to an action", async () => {
    standIn({
      client: {
        execute: () => Promise.resolve(answered([{ error: "Refused." }])),
      },
    });
    expect(await writeOnServer("call-1", [action("a-1")])).toMatchObject({
      ok: false,
      problem: { kind: "REJECTED", message: "The change was rejected." },
    });
  });

  it("says when the server didn't let the write through", async () => {
    standIn({
      client: {
        execute: () =>
          Promise.reject(
            Object.assign(new Error("HTTP 403"), {
              response: { status: 403 },
            }),
          ),
      },
    });
    expect(await writeOnServer("call-1", [action("a-1")])).toMatchObject({
      ok: false,
      problem: { kind: "FORBIDDEN" },
    });
  });

  it("has nothing to send for no actions", async () => {
    standIn({ signedIn: false });
    expect(await writeOnServer("call-1", [])).toEqual({
      ok: true,
      value: undefined,
    });
  });
});

describe("readSwitchboardAddress", () => {
  const ADDRESS = "0x1111111111111111111111111111111111111111";

  it("reads the Switchboard's own address with the runtime query", async () => {
    const asked: string[] = [];
    standIn({
      client: {
        request: <T>(query: string) => {
          asked.push(query);
          return Promise.resolve({
            workflowRuntime: {
              reactorIdentity: { address: ADDRESS, key: "did:key:zServer" },
            },
          } as T);
        },
      },
    });
    expect(await readSwitchboardAddress()).toEqual({
      ok: true,
      value: ADDRESS,
    });
    expect(asked).toEqual([
      "query { workflowRuntime { reactorIdentity { address key } } }",
    ]);
  });

  it("treats an answer without an address as not known", async () => {
    for (const answer of [
      {},
      { workflowRuntime: {} },
      { workflowRuntime: { reactorIdentity: {} } },
      { workflowRuntime: { reactorIdentity: { address: null } } },
      { workflowRuntime: { reactorIdentity: { address: "" } } },
      { workflowRuntime: { reactorIdentity: { address: "   " } } },
    ]) {
      restore?.();
      standIn({
        client: {
          request: <T>() => Promise.resolve(answer as T),
        },
      });
      expect(await readSwitchboardAddress()).toEqual({ ok: true, value: null });
    }
  });

  it("passes a failed read through as a problem", async () => {
    standIn({
      client: {
        request: () => Promise.reject(new Error("Failed to fetch")),
      },
    });
    expect(await readSwitchboardAddress()).toMatchObject({
      ok: false,
      problem: { kind: "OFFLINE" },
    });
  });
});

describe("listVaultsOnServer", () => {
  const driveItem = (
    id: string,
    name: string | null,
    preferredEditor: string | null,
  ) => ({ id, name, preferredEditor });
  const listing = (items: ReturnType<typeof driveItem>[]) => {
    const asked: { query: string; variables?: object }[] = [];
    standIn({
      client: {
        request: <T>(query: string, variables?: object) => {
          asked.push({ query, variables });
          return Promise.resolve({ findDocuments: { items } } as T);
        },
      },
    });
    return asked;
  };

  it("lists only the knowledge vault drives, in the server's order, with one request", async () => {
    const asked = listing([
      driveItem("vault-2", "Second Notes", "knowledge-vault"),
      driveItem("grants", "grant-management", "grant-management"),
      driveItem("plain", "Plain drive", null),
      driveItem("vault-1", " Team Notes ", "knowledge-vault"),
    ]);
    const found = await listVaultsOnServer();
    expect(asked).toHaveLength(1);
    expect(found).toEqual({
      ok: true,
      value: [
        { id: "vault-2", name: "Second Notes" },
        { id: "vault-1", name: "Team Notes" },
      ],
    });
    expect(asked[0]?.variables).toEqual({ type: "powerhouse/document-drive" });
    expect(asked[0]?.query).toContain("preferredEditor");
  });

  it("names a vault without a name", async () => {
    listing([
      driveItem("vault-1", "", "knowledge-vault"),
      driveItem("vault-2", "   ", "knowledge-vault"),
      driveItem("vault-3", null, "knowledge-vault"),
    ]);
    const name = strings.settings.vaultUnnamed;
    expect(await listVaultsOnServer()).toEqual({
      ok: true,
      value: [
        { id: "vault-1", name },
        { id: "vault-2", name },
        { id: "vault-3", name },
      ],
    });
  });

  it("asks again each time, and drops a drive the server no longer lists", async () => {
    const items = [
      driveItem("vault-1", "Team Notes", "knowledge-vault"),
      driveItem("vault-2", "Second Notes", "knowledge-vault"),
    ];
    const asked = listing(items);
    expect(await listVaultsOnServer()).toMatchObject({
      value: [{ id: "vault-1" }, { id: "vault-2" }],
    });
    items.pop();
    expect(await listVaultsOnServer()).toEqual({
      ok: true,
      value: [{ id: "vault-1", name: "Team Notes" }],
    });
    expect(asked).toHaveLength(2);
  });

  it("handles a server answer without a document list", async () => {
    standIn({
      client: {
        request: <T>() => Promise.resolve({} as T),
      },
    });
    expect(await listVaultsOnServer()).toEqual({ ok: true, value: [] });
  });

  it("passes a failed lookup through as a problem", async () => {
    standIn({
      client: {
        request: () => Promise.reject(new Error("Failed to fetch")),
      },
    });
    expect(await listVaultsOnServer()).toMatchObject({
      ok: false,
      problem: { kind: "OFFLINE" },
    });
  });
});

describe("Power BD leads on the same server", () => {
  const opportunity = (
    id: string,
    name: string,
    overrides: Record<string, unknown> = {},
  ) => ({
    id,
    state: {
      global: {
        name,
        status: "PREPARING",
        rolling: false,
        funderId: "contact-harbour",
        programme: { id: "p1", title: "Open Tools" },
        amount: 50000,
        currency: "EUR",
        fundingRate: 70,
        whereToApply: "https://harbour.example/apply",
        ...overrides,
      },
    },
  });

  it("lists readable Power BD opportunities with funders and links to their drives", async () => {
    const asked: Array<{ query: string; variables?: Record<string, unknown> }> =
      [];
    standIn({
      client: {
        request: <T>(query: string, variables?: Record<string, unknown>) => {
          asked.push({ query, variables });
          if (query.includes("findDocuments")) {
            if (variables?.type === "powerbd/opportunity") {
              return Promise.resolve({
                findDocuments: {
                  items: [
                    opportunity("opp-b", "Northern Grid", {
                      status: "WATCHING",
                      funderId: null,
                    }),
                    opportunity("opp-a", "Harbour Open Tools"),
                  ],
                  hasNextPage: false,
                  cursor: null,
                },
              } as T);
            }
            return Promise.resolve({
              findDocuments: {
                items: [
                  {
                    id: "contact-harbour",
                    state: { global: { name: "Harbour Fund" } },
                  },
                ],
                hasNextPage: false,
                cursor: null,
              },
            } as T);
          }
          if (query.includes("documentIncomingRelationships")) {
            return Promise.resolve({
              documentIncomingRelationships: {
                items: [
                  {
                    id: "drive-power-bd",
                    name: "Power BD",
                    slug: "powerhouse",
                    documentType: "powerhouse/document-drive",
                  },
                ],
              },
            } as T);
          }
          return Promise.reject(new Error("unexpected query"));
        },
      },
    });

    const result = await listPowerBdLeads("https://connect.example/");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.map((lead) => lead.title)).toEqual([
      "Harbour Open Tools",
      "Northern Grid",
    ]);
    expect(result.value[0]).toMatchObject({
      sourceId: "opp-a",
      powerBdUrl: "https://connect.example/d/powerhouse/opp-a",
      driveName: "Power BD",
      status: "OPEN",
      details: { funder: "Harbour Fund", programme: "Open Tools" },
    });
    // Only a round that is over is written to the call; the rest is for the list.
    expect(result.value[0]?.details.status).toBeUndefined();
    expect(result.value[1]?.status).toBe("UPCOMING");
    expect(
      asked
        .filter((each) => each.query.includes("findDocuments"))
        .map((each) => each.variables?.type),
    ).toEqual(["powerbd/opportunity", "powerbd/contact"]);
  });

  it("follows pages and falls back to the drive id when a parent has no slug", async () => {
    let page = 0;
    standIn({
      client: {
        request: <T>(query: string, variables?: Record<string, unknown>) => {
          if (query.includes("findDocuments")) {
            if (variables?.type === "powerbd/contact") {
              return Promise.resolve({
                findDocuments: { items: [], hasNextPage: false, cursor: null },
              } as T);
            }
            page += 1;
            return Promise.resolve({
              findDocuments: {
                items: [opportunity(`opp-${page}`, `Lead ${page}`)],
                hasNextPage: page === 1,
                cursor: page === 1 ? "next-page" : null,
              },
            } as T);
          }
          if (query.includes("documentIncomingRelationships")) {
            return Promise.resolve({
              documentIncomingRelationships: {
                items: [
                  {
                    id: "drive-power-bd",
                    name: null,
                    slug: null,
                    documentType: "powerhouse/document-drive",
                  },
                ],
              },
            } as T);
          }
          return Promise.reject(new Error("unexpected query"));
        },
      },
    });

    const result = await listPowerBdLeads("https://connect.example");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toHaveLength(2);
    expect(result.value[0]?.powerBdUrl).toBe(
      "https://connect.example/d/drive-power-bd/opp-1",
    );
    expect(result.value[1]?.powerBdUrl).toBe(
      "https://connect.example/d/drive-power-bd/opp-2",
    );
  });

  it("lists the ids alone over every page, without state, funders or drives", async () => {
    const asked: Array<{ query: string; variables?: Record<string, unknown> }> =
      [];
    standIn({
      client: {
        request: <T>(query: string, variables?: Record<string, unknown>) => {
          asked.push({ query, variables });
          const first = asked.length === 1;
          return Promise.resolve({
            findDocuments: {
              items: [{ id: first ? "opp-1" : "opp-2" }],
              hasNextPage: first,
              cursor: first ? "next-page" : null,
            },
          } as T);
        },
      },
    });

    expect(await listPowerBdLeadIds()).toEqual({
      ok: true,
      value: ["opp-1", "opp-2"],
    });
    expect(asked.map((each) => each.variables)).toEqual([
      { type: "powerbd/opportunity", limit: 200 },
      { type: "powerbd/opportunity", limit: 200, cursor: "next-page" },
    ]);
    expect(asked.some((each) => /\bstate\b/.test(each.query))).toBe(false);
  });

  it("answers empty when there are no Power BD documents, and a problem when refused", async () => {
    standIn({
      client: {
        request: <T>() => Promise.resolve({} as T),
      },
    });
    expect(await listPowerBdLeads("https://connect.example")).toEqual({
      ok: true,
      value: [],
    });
    restore?.();
    standIn({
      client: {
        request: () =>
          Promise.reject(
            Object.assign(new Error("Forbidden"), {
              response: { status: 403 },
            }),
          ),
      },
    });
    expect(await listPowerBdLeads("https://connect.example")).toMatchObject({
      ok: false,
      problem: { kind: "FORBIDDEN" },
    });
  });

  it("links a call to its Power BD record with the record's URL", async () => {
    const asked: Array<{ query: string; variables?: Record<string, unknown> }> =
      [];
    standIn({
      client: {
        request: <T>(query: string, variables?: Record<string, unknown>) => {
          asked.push({ query, variables });
          return Promise.resolve({ addRelationship: { id: "call-1" } } as T);
        },
      },
    });
    expect(
      await relateToPowerBdOnServer(
        "call-1",
        "opp-1",
        "https://connect.example/d/powerhouse/opp-1",
      ),
    ).toEqual({ ok: true, value: undefined });
    expect(asked[0]?.variables).toEqual({
      source: "call-1",
      target: "opp-1",
      type: "powerbd-opportunity",
      metadata: { url: "https://connect.example/d/powerhouse/opp-1" },
    });
  });

  it("refuses to relate a call when nobody is signed in", async () => {
    const asked = standIn({
      signedIn: false,
      client: {
        request: () => {
          throw new Error("should not ask");
        },
      },
    });
    expect(
      await relateToPowerBdOnServer(
        "call-1",
        "opp-1",
        "https://connect.example/d/powerhouse/opp-1",
      ),
    ).toEqual({
      ok: false,
      problem: { kind: "NOT_SIGNED_IN", message: "Sign in to do this." },
    });
    expect(asked.calls).toEqual([]);
  });
});

describe("uploadToServer", () => {
  it("sends the file and gives its reference", async () => {
    const { calls } = standIn({});
    const file = new File(["x"], "guide.pdf", { type: "application/pdf" });
    expect(await uploadToServer(file, "call-1")).toEqual({
      ok: true,
      value: { ref: "attachment://v1:abc", mimeType: "application/pdf" },
    });
    expect(calls).toEqual(["upload:guide.pdf:application/pdf:call-1"]);
  });

  it("gives a file without a type the type the server accepts", async () => {
    const { calls } = standIn({});
    const file = new File(["x"], "guide.unknown");
    expect(await uploadToServer(file, "call-1")).toMatchObject({
      value: { mimeType: "application/octet-stream" },
    });
    expect(calls).toEqual([
      "upload:guide.unknown:application/octet-stream:call-1",
    ]);
  });

  it("sends nothing unsigned, and says why a file wasn't stored", async () => {
    const stranger = standIn({ signedIn: false });
    const file = new File(["x"], "guide.pdf", { type: "application/pdf" });
    expect(await uploadToServer(file, "call-1")).toMatchObject({
      ok: false,
      problem: { kind: "NOT_SIGNED_IN" },
    });
    expect(stranger.calls).toEqual([]);
    restore?.();
    standIn({
      upload: () => Promise.reject(new Error("The file is too large.")),
    });
    expect(await uploadToServer(file, "call-1")).toMatchObject({
      ok: false,
      problem: { kind: "OTHER", message: "The file is too large." },
    });
  });
});

describe("the server of the open drive", () => {
  it("gives the GraphQL address of a server's base address", async () => {
    const { graphqlUrlOf } = await import("../server.js");
    expect(graphqlUrlOf("https://host.example")).toBe(
      "https://host.example/graphql",
    );
    expect(graphqlUrlOf("https://host.example/")).toBe(
      "https://host.example/graphql",
    );
    expect(graphqlUrlOf("https://host.example/graphql/")).toBe(
      "https://host.example/graphql",
    );
  });

  it("asks the server that holds the open drive", async () => {
    const { browserPorts, setOpenDriveServer } = await import("../server.js");
    setOpenDriveServer("https://drive-home.example");
    try {
      expect(await browserPorts.graphqlUrl()).toBe(
        "https://drive-home.example/graphql",
      );
    } finally {
      setOpenDriveServer(undefined);
    }
  });
});

it("sends a write through the open drive's copy, with the same checks and words", async () => {
  const { clientUrls } = standIn({});
  const through = vi.fn(() => Promise.resolve(answered()));
  expect((await writeOnServer(URL, [action(URL)], through)).ok).toBe(true);
  expect(through).toHaveBeenCalledWith(URL, [action(URL)]);
  expect(clientUrls).toEqual([]);

  through.mockRejectedValueOnce(new TypeError(LOST));
  const lost = await writeOnServer(URL, [action(URL)], through);
  expect(!lost.ok && lost.problem.message).toBe(NOT_SAVED);

  // One that nobody signed goes nowhere.
  restore?.();
  standIn({ signedIn: false });
  expect((await writeOnServer(URL, [action(URL)], through)).ok).toBe(false);
  expect(through).toHaveBeenCalledTimes(2);
});

it("says a lost connection in plain words, and leaves any other error as it is", () => {
  standIn({});
  expect(plainError(new TypeError(LOST)).message).toBe(NOT_SAVED);
  const other = new Error(URL);
  expect(plainError(other)).toBe(other);
});
