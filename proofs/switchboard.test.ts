/** The proof's Switchboard reader, against a stubbed `fetch`: no server is touched. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { switchboardReader } from "./switchboard.js";

const URL = "https://switchboard.example/graphql";

function answering(
  body: (query: string, variables: Record<string, unknown>) => unknown,
) {
  const calls: {
    url: string;
    auth: string | null;
    query: string;
    variables: Record<string, unknown>;
  }[] = [];
  vi.stubGlobal(
    "fetch",
    (
      url: string,
      init: { headers: Partial<Record<string, string>>; body: string },
    ) => {
      const { query, variables } = JSON.parse(init.body) as {
        query: string;
        variables: Record<string, unknown>;
      };
      calls.push({
        url,
        auth: init.headers.authorization ?? null,
        query,
        variables,
      });
      return Promise.resolve(
        new Response(JSON.stringify(body(query, variables)), { status: 200 }),
      );
    },
  );
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe("The proof's Switchboard reader", () => {
  it("reads a document's global state by id, with the bearer", async () => {
    const calls = answering(() => ({
      data: {
        document: {
          document: {
            id: "app-1",
            name: "Pilot",
            documentType: "grants/application",
            state: { global: { rows: [] } },
          },
        },
      },
    }));
    const doc = await switchboardReader(URL, "token-x").documents.get("app-1");
    expect(doc).toEqual({
      id: "app-1",
      type: "grants/application",
      name: "Pilot",
      state: { rows: [] },
    });
    expect(calls[0]).toMatchObject({
      url: URL,
      auth: "Bearer token-x",
      variables: { id: "app-1" },
    });
  });

  it("answers null for a document that isn't there, and reads nothing but by id", async () => {
    answering(() => ({ errors: [{ message: "Document not found: x" }] }));
    const reader = switchboardReader(URL, "token-x");
    expect(await reader.documents.get("x")).toBeNull();
    await expect(
      reader.documents.find({ type: "grants/application" }),
    ).rejects.toThrow("by id only");
  });

  it("reads a file's pages through the app's own pages adapter", async () => {
    const calls = answering((_query, variables) => ({
      data: { grantsPage: { text: `Page ${String(variables.page)}.` } },
    }));
    const pages = await switchboardReader(URL, "token-x").pages.read(
      "ev-1",
      null,
      2,
    );
    expect(pages).toEqual(["Page 1.", "Page 2."]);
    expect(calls.map((each) => each.query)).toEqual([
      expect.stringContaining("grantsPage"),
      expect.stringContaining("grantsPage"),
    ]);
  });
});
