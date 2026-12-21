import { ModelFailed, ModelRefused } from "../ports.js";
import { describe, expect, it, vi } from "vitest";
import { erasurePort } from "../adapters/erasure-http.js";
import { mailOutbox } from "../adapters/mail-outbox.js";
import { modelPort } from "../adapters/model-http.js";
import { pagesPort } from "../adapters/pages.js";
import { undosPort } from "../adapters/undos.js";
import {
  askVaultHere,
  searchVariants,
  VAULT_SUBGRAPHS,
  vaultPort,
} from "../adapters/vault-graphql.js";
import {
  FOLDER_NAME,
  FOLDER_PATH,
  INTAKE_METHOD,
  INTAKE_PATH,
  INTAKE_TOOL,
  SOURCE_TYPE,
  vaultIntakePort,
} from "../adapters/vault-intake-http.js";
import {
  MAX_FILE_BYTES,
  MAX_PAGE_BYTES,
  multipart,
  webPort,
} from "../adapters/web.js";
import {
  MODEL_KEY_MISSING,
  PLACEHOLDER_MODEL_KEY,
  problemWith,
} from "../auth.js";
import { CONNECTION, net } from "./net.js";

const completion = (over: object = {}) =>
  JSON.stringify({
    model: "main-model-1-2027",
    choices: [{ message: { role: "assistant", content: '{"ok":true}' } }],
    usage: { prompt_tokens: 1000, completion_tokens: 200 },
    ...over,
  });

describe("the model adapter", () => {
  it("sends our instructions and the data as text, with the key, and no tools", async () => {
    const { fetch, sent } = net({ body: completion() });
    const answer = await modelPort(CONNECTION, fetch).complete({
      which: "MAIN",
      system: "Our instructions.",
      user: "The data.",
    });
    expect(sent).toEqual([
      {
        url: "https://models.example/v1/chat/completions",
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer test-key",
        },
        body: JSON.stringify({
          model: "main-model-1",
          messages: [
            { role: "system", content: "Our instructions." },
            { role: "user", content: "The data." },
          ],
        }),
      },
    ]);
    expect(Object.keys(JSON.parse(sent[0].body ?? "{}") as object)).toEqual([
      "model",
      "messages",
    ]);
    expect(answer).toEqual({
      text: '{"ok":true}',
      model: "main-model-1-2027",
      // 1000 tokens in at 2 euros a million, 200 out at 10.
      costEur: 0.004,
    });
  });

  it("asks the reviewer model at its own price, or the main price when it has none", async () => {
    const own = net({ body: completion({ model: null }) });
    const port = modelPort(
      {
        ...CONNECTION,
        reviewerPriceInEurPerMillion: 4,
        reviewerPriceOutEurPerMillion: 20,
        maxOutputTokens: 8000,
      },
      own.fetch,
    );
    expect(port.name("REVIEWER")).toBe("review-model-1");
    expect(port.name("MAIN")).toBe("main-model-1");
    const answer = await port.complete({
      which: "REVIEWER",
      system: "s",
      user: "u",
    });
    expect(answer).toMatchObject({ model: "review-model-1", costEur: 0.008 });
    expect(JSON.parse(own.sent[0].body ?? "{}")).toMatchObject({
      model: "review-model-1",
      max_tokens: 8000,
    });

    const shared = net({ body: completion() });
    const cost = (
      await modelPort(CONNECTION, shared.fetch).complete({
        which: "REVIEWER",
        system: "s",
        user: "u",
      })
    ).costEur;
    expect(cost).toBe(0.004);
  });

  it("counts the cost the provider tells, when it is more than the prices give", async () => {
    const told = net({
      body: completion({
        usage: { prompt_tokens: 1000, completion_tokens: 200, cost: 0.05 },
      }),
    });
    const free = {
      ...CONNECTION,
      priceInEurPerMillion: 0,
      priceOutEurPerMillion: 0,
    };
    const ask = (port: ReturnType<typeof modelPort>) =>
      port.complete({ which: "MAIN", system: "s", user: "u" });
    expect((await ask(modelPort(free, told.fetch))).costEur).toBe(0.05);
    // A provider that tells nothing, or nonsense, leaves the prices to count.
    const nonsense = net({
      body: completion({
        usage: { prompt_tokens: 1000, completion_tokens: 200, cost: -1 },
      }),
    });
    expect((await ask(modelPort(CONNECTION, nonsense.fetch))).costEur).toBe(
      0.004,
    );
    // Only OpenRouter is asked to tell the cost; others may refuse the field.
    const sentBody = (sent: { body?: string }[]) =>
      JSON.parse(sent[0].body ?? "{}") as Record<string, unknown>;
    expect(sentBody(told.sent).usage).toBeUndefined();
    const router = net({ body: completion() });
    await ask(
      modelPort(
        {
          ...CONNECTION,
          modelEndpoint: "https://openrouter.ai/api/v1/chat/completions",
        },
        router.fetch,
      ),
    );
    expect(sentBody(router.sent).usage).toEqual({ include: true });
    const broken = net({ body: completion() });
    await ask(
      modelPort({ ...CONNECTION, modelEndpoint: "not a url" }, broken.fetch),
    );
    expect(sentBody(broken.sent).usage).toBeUndefined();
  });

  it("counts a token for every three characters when the provider counts none", async () => {
    const { fetch } = net({ body: completion({ usage: null }) });
    const answer = await modelPort(CONNECTION, fetch).complete({
      which: "MAIN",
      system: "x".repeat(2000),
      user: "y".repeat(1000),
    });
    // 1000 tokens in, and 4 out for the 11 characters of the answer.
    expect(answer.costEur).toBeCloseTo((1000 * 2 + 4 * 10) / 1_000_000, 12);
  });

  it.each([
    [401, "KEY_REFUSED"],
    [402, "NO_CREDIT"],
    [403, "KEY_REFUSED"],
    [404, "MODEL_NOT_FOUND"],
  ] as const)(
    "throws a refusal that trying again won't fix on %i",
    async (status, why) => {
      const refused = net({ status, body: "You sent: The data." });
      const error = await modelPort(CONNECTION, refused.fetch)
        .complete({ which: "MAIN", system: "s", user: "The data." })
        .catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(ModelRefused);
      expect(error).toMatchObject({ why, status });
      expect(String(error)).not.toContain("The data.");
    },
  );

  /** Waits nothing, and remembers how long it was asked to wait. */
  const noWait = () => {
    const waited: number[] = [];
    return {
      waited,
      wait: (ms: number) => {
        waited.push(ms);
        return Promise.resolve();
      },
    };
  };
  const ask = (port: ReturnType<typeof modelPort>) =>
    port
      .complete({ which: "MAIN", system: "s", user: "The data." })
      .catch((caught: unknown) => caught);

  it("tries a rate limit, a server error or a broken answer again, and answers once one works", async () => {
    const w = noWait();
    const flaky = net(
      {
        status: 429,
        body: "You sent: The data.",
        headers: { "Retry-After": "4" },
      },
      { status: 503 },
      { body: completion() },
    );
    const answer = await ask(modelPort(CONNECTION, flaky.fetch, w.wait));
    expect(answer).toMatchObject({ text: '{"ok":true}' });
    expect(flaky.sent).toHaveLength(3);
    // The service's own wait, then ours.
    expect(w.waited).toEqual([4_000, 10_000]);

    const odd = net({ body: '{"choices": []}' }, { body: completion() });
    expect(
      await ask(modelPort(CONNECTION, odd.fetch, noWait().wait)),
    ).toMatchObject({
      text: '{"ok":true}',
    });
  });

  it("tries a request that failed or timed out again", async () => {
    const w = noWait();
    const timedOut = Object.assign(new Error("The operation timed out."), {
      name: "TimeoutError",
    });
    const flaky = net(timedOut, new Error("socket hang up"), {
      body: completion(),
    });
    expect(await ask(modelPort(CONNECTION, flaky.fetch, w.wait))).toMatchObject(
      {
        text: '{"ok":true}',
      },
    );
    expect(w.waited).toEqual([2_000, 10_000]);
  });

  it("gives up after three tries with a failure that says the service may answer later, without the body", async () => {
    const down = net(
      { status: 500, body: "You sent: The data." },
      { status: 502 },
      { status: 503 },
    );
    const error = await ask(modelPort(CONNECTION, down.fetch, noWait().wait));
    expect(error).toBeInstanceOf(ModelFailed);
    expect(error).toMatchObject({ status: 503, passing: true });
    expect(String(error)).toContain("The model endpoint answered 503.");
    expect(String(error)).not.toContain("The data.");
    expect(down.sent).toHaveLength(3);

    const silent = net(new Error("a"), new Error("b"), new Error("c"));
    expect(
      await ask(modelPort(CONNECTION, silent.fetch, noWait().wait)),
    ).toMatchObject({
      status: null,
      passing: true,
    });
  });

  it("waits no longer than half a minute, whatever the service asks", async () => {
    const w = noWait();
    const slow = net(
      { status: 429, headers: { "Retry-After": "3600" } },
      { body: completion() },
    );
    await ask(modelPort(CONNECTION, slow.fetch, w.wait));
    expect(w.waited).toEqual([30_000]);
  });

  it("doesn't try a refused request again, and names an unknown model a 400 complains of", async () => {
    const unknown = net({
      status: 400,
      body: JSON.stringify({
        error: { message: "nope/model-9 is not a valid model ID", code: 400 },
      }),
    });
    const error = await ask(
      modelPort(CONNECTION, unknown.fetch, noWait().wait),
    );
    expect(error).toBeInstanceOf(ModelRefused);
    expect(error).toMatchObject({ why: "MODEL_NOT_FOUND", status: 400 });
    expect(unknown.sent).toHaveLength(1);

    const tooLong = net({
      status: 400,
      body: "You sent: The data. It is too long.",
    });
    const refused = await ask(
      modelPort(CONNECTION, tooLong.fetch, noWait().wait),
    );
    expect(refused).toBeInstanceOf(ModelFailed);
    expect(refused).toMatchObject({ status: 400, passing: false });
    expect(String(refused)).not.toContain("The data.");
    expect(tooLong.sent).toHaveLength(1);
  });

  it("gives every request a time limit", async () => {
    const signals: (AbortSignal | undefined)[] = [];
    const { fetch } = net({ body: completion() });
    await modelPort(CONNECTION, (url, init) => {
      signals.push(init.signal);
      return fetch(url, init);
    }).complete({ which: "MAIN", system: "s", user: "u" });
    expect(signals[0]).toBeInstanceOf(AbortSignal);
  });
});

describe("the connection", () => {
  it("accepts a full connection", () => {
    expect(problemWith(CONNECTION)).toBeNull();
    expect(
      problemWith({
        ...CONNECTION,
        vaultUrl: "https://vault.example/graphql",
        maxOutputTokens: 4000,
        reviewerPriceInEurPerMillion: 0,
      }),
    ).toBeNull();
    expect(problemWith({ ...CONNECTION, vaultUrl: "  " })).toBeNull();
    // A key without the other server's address has nowhere to go.
    expect(problemWith({ ...CONNECTION, vaultKey: "vault-key" })).toMatch(
      /needs the address/,
    );
    expect(
      problemWith({
        ...CONNECTION,
        mailFrom: "grants@northwind.example",
        appUrl: "https://grants.northwind.example",
        erasureUrl: "https://switchboard.northwind.example/graphql",
        erasureKey: "admin-key",
      }),
    ).toBeNull();
    expect(
      problemWith({
        ...CONNECTION,
        mailFrom: " ",
        appUrl: "",
        erasureUrl: " ",
      }),
    ).toBeNull();
    expect(
      problemWith({
        ...CONNECTION,
        vaultIntakeUrl: "https://switchboard.northwind.example",
        vaultIntakeKey: "intake-key",
      }),
    ).toBeNull();
  });

  it.each([
    [
      { modelEndpoint: "models.example" },
      "The model endpoint must be a web address that starts with http or https.",
    ],
    [
      { modelEndpoint: "ftp://models.example" },
      "The model endpoint must be a web address that starts with http or https.",
    ],
    [{ modelName: " " }, "Name the main model."],
    [{ reviewerModelName: "" }, "Name the reviewer model."],
    [
      { reviewerModelName: " main-model-1 " },
      "The reviewer must be a different model from the main one.",
    ],
    [{ priceOutEurPerMillion: -1 }, "A price can't be negative."],
    [
      { reviewerPriceInEurPerMillion: Number.NaN },
      "A price can't be negative.",
    ],
    [
      { maxOutputTokens: 0 },
      "The most output tokens must be a whole number above zero.",
    ],
    [
      { maxOutputTokens: 1.5 },
      "The most output tokens must be a whole number above zero.",
    ],
    [
      { vaultUrl: "vault.example" },
      "The vault address must start with http or https.",
    ],
    [
      { mailFrom: "Grants <grants@northwind.example>" },
      "The sender must be a plain email address, such as grants@company.example.",
    ],
    [
      { mailFrom: "grants" },
      "The sender must be a plain email address, such as grants@company.example.",
    ],
    [
      { appUrl: "grants.northwind.example" },
      "The app's address must start with http or https.",
    ],
    [
      { erasureUrl: "switchboard", erasureKey: "k" },
      "The erasure address must start with http or https.",
    ],
    [
      { erasureUrl: "https://switchboard.northwind.example/graphql" },
      "Give an admin's key with the erasure address. The server lets only an admin erase.",
    ],
    [
      { vaultIntakeUrl: "switchboard", vaultIntakeKey: "k" },
      "The vault intake address must start with http or https.",
    ],
    [
      { vaultIntakeUrl: "https://switchboard.northwind.example" },
      "Give the vault intake address and its key together, or leave both empty.",
    ],
    [
      { vaultIntakeKey: "intake-key" },
      "Give the vault intake address and its key together, or leave both empty.",
    ],
    [{ modelKey: "  " }, MODEL_KEY_MISSING],
    [{ modelKey: PLACEHOLDER_MODEL_KEY }, MODEL_KEY_MISSING],
  ])("refuses %j", (over, problem) => {
    expect(problemWith({ ...CONNECTION, ...over })).toBe(problem);
  });
});

describe("the vault adapter", () => {
  const node = (id: string, over: object = {}) => ({
    documentId: id,
    title: `Note ${id}`,
    content: `Text of ${id}`,
    topics: ["product"],
    documentType: "bai/knowledge-note",
    status: "CANONICAL",
    ...over,
  });

  it("searches by meaning first, filters to canonical notes, and never mutates", async () => {
    const { fetch, sent } = net({
      body: JSON.stringify({
        data: {
          knowledgeGraphSemanticSearch: [
            { node: node("n1") },
            {
              node: node("n2", {
                title: null,
                content: null,
                topics: null,
              }),
            },
            { node: node("draft", { status: "DRAFT" }) },
            { node: node("review", { status: "IN_REVIEW" }) },
            { node: node("archived", { status: "ARCHIVED" }) },
            { node: node("claim", { documentType: "bai/research-claim" }) },
            {
              node: node("tension", {
                documentType: "bai/tension",
                status: "OPEN",
              }),
            },
            {
              node: node("observation", {
                documentType: "bai/observation",
                status: "PENDING",
              }),
            },
            { node: node("moc", { documentType: "bai/moc", status: "MOC" }) },
            {
              node: node("scope", {
                documentType: "powerhouse/scopeofwork",
                status: "SCOPE",
              }),
            },
            { node: node("wbs", { documentType: "bai/wbs", status: "WBS" }) },
          ],
        },
      }),
    });
    const port = vaultPort(
      { url: "https://vault.example/graphql", key: "vault-key" },
      fetch,
    );
    expect(await port.search("vault", "Northwind Tools", 2)).toEqual([
      { id: "n1", title: "Note n1", topics: ["product"], text: "Text of n1" },
      { id: "n2", title: "", topics: [], text: "" },
    ]);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      url: "https://vault.example/graphql",
      method: "POST",
      headers: { Authorization: "Bearer vault-key" },
    });
    const body = JSON.parse(sent[0].body ?? "{}") as {
      query: string;
      variables: object;
    };
    expect(body.variables).toEqual({
      driveId: "vault",
      query: "Northwind Tools",
      limit: 2,
    });
    expect(body.query).toMatch(/^query /);
    expect(body.query).toContain("knowledgeGraphSemanticSearch");
    expect(body.query).toContain("mode: SEMANTIC");
    expect(body.query).not.toContain("mutation");
  });

  it("falls back to the phrase and its useful words when the vault has no semantic search", async () => {
    const { fetch, sent } = net(
      {
        body: JSON.stringify({
          errors: [
            {
              message:
                'Cannot query field "knowledgeGraphSemanticSearch" on type "Query".',
            },
          ],
        }),
      },
      {
        body: JSON.stringify({
          data: {
            q0: [node("n1")],
            q1: [node("n2"), node("draft", { status: "DRAFT" })],
            q2: [node("n3")],
            q3: [node("n1"), node("n4")],
          },
        }),
      },
    );
    const notes = await vaultPort(
      { url: "https://vault.example/graphql", key: "vault-key" },
      fetch,
    ).search("vault", "Northwind Tools d.o.o.", 8);
    expect(notes.map((note) => note.id)).toEqual(["n1", "n2", "n3", "n4"]);
    expect(sent).toHaveLength(2);
    const body = JSON.parse(sent[1].body ?? "{}") as {
      query: string;
      variables: Record<string, unknown>;
    };
    expect(body.query).not.toContain("mutation");
    expect(body.query).toContain(
      "q0: knowledgeGraphFullSearch(driveId: $driveId, query: $q0, limit: $limit)",
    );
    expect(body.variables).toEqual({
      driveId: "vault",
      limit: 8,
      q0: "Northwind Tools d.o.o.",
      q1: "Northwind Tools",
      q2: "Northwind",
      q3: "Tools",
    });
  });

  it("keeps semantic hits first and fills the rest from word search", async () => {
    const { fetch, sent } = net(
      {
        body: JSON.stringify({
          data: {
            knowledgeGraphSemanticSearch: [{ node: node("meaning") }],
          },
        }),
      },
      {
        body: JSON.stringify({
          data: {
            q0: [node("meaning")],
            q1: [],
            q2: [node("words")],
          },
        }),
      },
    );
    const notes = await vaultPort(
      { url: "https://vault.example/graphql" },
      fetch,
    ).search("vault", "Northwind Tools", 8);
    expect(notes.map((note) => note.id)).toEqual(["meaning", "words"]);
    expect(sent).toHaveLength(2);
  });

  it("fills from word search only up to the limit", async () => {
    const { fetch } = net(
      {
        body: JSON.stringify({
          data: {
            knowledgeGraphSemanticSearch: [{ node: node("meaning") }],
          },
        }),
      },
      {
        body: JSON.stringify({
          data: { q0: [node("first"), node("second")], q1: [], q2: [] },
        }),
      },
    );
    const notes = await vaultPort(
      { url: "https://vault.example/graphql" },
      fetch,
    ).search("vault", "Northwind Tools", 2);
    expect(notes.map((note) => note.id)).toEqual(["meaning", "first"]);
  });

  it("reads notes by id in batches of 25, leaving out missing and non-note records", async () => {
    const ids = Array.from({ length: 27 }, (_, n) => `n${n}`);
    const { fetch, sent } = net(
      {
        body: JSON.stringify({
          data: Object.fromEntries(
            ids
              .slice(0, 25)
              .map((id, i) => [
                `n${i}`,
                i === 3
                  ? null
                  : i === 4
                    ? node(id, { status: "DRAFT" })
                    : node(id),
              ]),
          ),
        }),
      },
      { body: JSON.stringify({ data: { n0: node("n25"), n1: node("n26") } }) },
    );
    const notes = await vaultPort(
      { url: "https://vault.example/graphql" },
      fetch,
    ).notes("vault", ids);
    expect(notes).toHaveLength(25);
    expect(notes.map((note) => note.id)).not.toContain("n3");
    expect(notes.map((note) => note.id)).not.toContain("n4");
    expect(sent).toHaveLength(2);
    expect(sent[0].headers).toEqual({ "Content-Type": "application/json" });
    const body = JSON.parse(sent[1].body ?? "{}") as {
      query: string;
      variables: object;
    };
    expect(body.variables).toEqual({ driveId: "vault", n0: "n25", n1: "n26" });
    expect(body.query).toContain(
      "n1: knowledgeGraphNodeByDocumentId(driveId: $driveId, documentId: $n1)",
    );
    expect(body.query).not.toContain("mutation");
  });

  it("reads the source each note was derived from, such as a write-back", async () => {
    const { fetch, sent } = net({
      body: JSON.stringify({
        data: {
          n0: node("from-back"),
          l0: [
            { linkType: "RELATES_TO", targetTitle: "Another note" },
            {
              linkType: "DERIVED_FROM",
              targetTitle:
                " Grant application: Open Tools Round 3 by Northwind Labs, funded, decided 2026-05-04 ",
            },
          ],
          n1: node("plain"),
          l1: [{ linkType: "DERIVED_FROM", targetTitle: "  " }],
          n2: node("no-links"),
          l2: null,
        },
      }),
    });
    const notes = await vaultPort(
      { url: "https://vault.example/graphql" },
      fetch,
    ).notes("vault", ["from-back", "plain", "no-links"]);
    expect(notes.map((note) => [note.id, note.from])).toEqual([
      [
        "from-back",
        "Grant application: Open Tools Round 3 by Northwind Labs, funded, decided 2026-05-04",
      ],
      ["plain", null],
      ["no-links", null],
    ]);
    const body = JSON.parse(sent[0].body ?? "{}") as { query: string };
    expect(body.query).toContain(
      "l2: knowledgeGraphForwardLinks(driveId: $driveId, documentId: $n2) { linkType targetDocumentId targetTitle }",
    );
    // Every link had a title or no source, so the source list wasn't asked for.
    expect(sent).toHaveLength(1);
  });

  it("names a source from the vault's source list when its link carries no title, asking once", async () => {
    const outcome =
      "Grant application: Open Tools Round 3 by Northwind Labs, not funded, decided 2026-05-04";
    const { fetch, sent } = net(
      {
        body: JSON.stringify({
          data: {
            n0: node("back-1"),
            l0: [
              {
                linkType: "DERIVED_FROM",
                targetDocumentId: "src-back",
                targetTitle: null,
              },
            ],
            n1: node("back-2"),
            l1: [
              {
                linkType: "DERIVED_FROM",
                targetDocumentId: "src-back",
                targetTitle: "",
              },
            ],
            n2: node("other"),
            l2: [
              {
                linkType: "DERIVED_FROM",
                targetDocumentId: "src-gone",
                targetTitle: null,
              },
            ],
          },
        }),
      },
      {
        body: JSON.stringify({
          data: {
            knowledgeGraphSources: [
              { documentId: "src-back", title: ` ${outcome} ` },
              { documentId: "src-untitled", title: null },
            ],
          },
        }),
      },
    );
    const notes = await vaultPort(
      { url: "https://vault.example/graphql" },
      fetch,
    ).notes("vault", ["back-1", "back-2", "other"]);
    expect(notes.map((note) => [note.id, note.from])).toEqual([
      ["back-1", outcome],
      ["back-2", outcome],
      ["other", null],
    ]);
    expect(sent).toHaveLength(2);
    const second = JSON.parse(sent[1].body ?? "{}") as {
      query: string;
      variables: object;
    };
    expect(second.query).toContain(
      "knowledgeGraphSources(driveId: $driveId) { documentId title }",
    );
    expect(second.query).not.toContain("mutation");
    expect(second.variables).toEqual({ driveId: "vault" });
  });

  it("keeps the notes without their source when the vault has no source list", async () => {
    const { fetch } = net(
      {
        body: JSON.stringify({
          data: {
            n0: node("back-1"),
            l0: [
              {
                linkType: "DERIVED_FROM",
                targetDocumentId: "src-back",
                targetTitle: null,
              },
            ],
          },
        }),
      },
      {
        body: JSON.stringify({
          errors: [
            {
              message:
                'Cannot query field "knowledgeGraphSources" on type "Query".',
            },
          ],
        }),
      },
    );
    const notes = await vaultPort(
      { url: "https://vault.example/graphql" },
      fetch,
    ).notes("vault", ["back-1"]);
    expect(notes.map((note) => [note.id, note.from])).toEqual([
      ["back-1", null],
    ]);
  });

  it("finds nothing without a vault address or without words, and asks nobody", async () => {
    const { fetch, sent } = net();
    const none = vaultPort({ url: " ", key: null }, fetch);
    expect(await none.search("vault", "words", 5)).toEqual([]);
    expect(await none.notes("vault", ["n1"])).toEqual([]);
    expect(
      await vaultPort({ url: "https://vault.example/graphql" }, fetch).search(
        "vault",
        "  ",
        5,
      ),
    ).toEqual([]);
    expect(sent).toEqual([]);
  });

  it("throws when the vault refuses", async () => {
    const port = (answer: Parameters<typeof net>[0]) =>
      vaultPort({ url: "https://vault.example/graphql" }, net(answer).fetch);
    await expect(
      port({ status: 401 }).search("vault", "words", 5),
    ).rejects.toThrow("The knowledge vault answered 401.");
    await expect(
      port({ body: '{"errors":[{"message":"Forbidden"}]}' }).notes("vault", [
        "n1",
      ]),
    ).rejects.toThrow("The knowledge vault refused the query: Forbidden");
    await expect(
      port({ body: '{"errors":[{"message":"Forbidden"}]}' }).search(
        "vault",
        "words",
        5,
      ),
    ).rejects.toThrow("The knowledge vault refused the query: Forbidden");
    await expect(port({ body: "{}" }).notes("vault", ["n1"])).rejects.toThrow(
      "no data",
    );
  });
});

describe("the vault on this Switchboard", () => {
  const found = {
    knowledgeGraphSemanticSearch: [
      {
        node: {
          documentId: "n1",
          title: "Note n1",
          content: "Text of n1",
          topics: [],
          documentType: "bai/knowledge-note",
          status: "CANONICAL",
        },
      },
    ],
  };

  it("asks the vault's subgraph on this Switchboard without a key, and no web request", async () => {
    const { fetch, sent } = net({ body: "{}" });
    const asked: { query: string; variables: object }[] = [];
    const port = vaultPort(
      {
        // An address without a key is no other vault: this Switchboard answers.
        url: "http://localhost:7179/graphql/knowledgeGraph",
        inHost: (query, variables) => {
          asked.push({ query, variables });
          return Promise.resolve({ data: found });
        },
      },
      fetch,
    );
    expect(await port.search("vault", "x", 1)).toEqual([
      { id: "n1", title: "Note n1", topics: [], text: "Text of n1" },
    ]);
    expect(asked[0]?.query).toContain("knowledgeGraphSemanticSearch");
    expect(asked[0]?.variables).toMatchObject({ driveId: "vault", query: "x" });
    expect(sent).toHaveLength(0);
  });

  it("reads a vault on another Switchboard over the web when it has an address and a key", async () => {
    const { fetch, sent } = net({ body: JSON.stringify({ data: found }) });
    const inHost = vi.fn();
    await vaultPort(
      { url: "https://vault.example/graphql", key: "vault-key", inHost },
      fetch,
    ).search("vault", "x", 1);
    expect(inHost).not.toHaveBeenCalled();
    expect(sent).toHaveLength(1);
  });

  it("reads a Switchboard without the vault as no notes, and passes on other refusals", async () => {
    const { fetch } = net({ body: "{}" });
    const without = vaultPort(
      {
        inHost: () =>
          Promise.reject(new Error("Unknown subgraph: knowledgeGraph")),
      },
      fetch,
    );
    expect(await without.search("vault", "Northwind Tools", 3)).toEqual([]);
    expect(await without.notes("vault", ["n1"])).toEqual([]);
    const refused = vaultPort(
      { inHost: () => Promise.reject(new Error("Forbidden")) },
      fetch,
    );
    await expect(refused.search("vault", "x", 1)).rejects.toThrow("Forbidden");
  });
});

describe("the vault on this Switchboard", () => {
  const answer = { data: {} };

  it("asks under the name the installed Knowledge Note registers", async () => {
    const { KnowledgeGraphSubgraph } =
      await import("@powerhousedao/knowledge-note/subgraphs");
    expect(VAULT_SUBGRAPHS[0]).toBe(
      KnowledgeGraphSubgraph.KnowledgeGraphSubgraph.subgraphName,
    );
  });

  it("falls back to the older name only when the first is unknown", async () => {
    const asked: string[] = [];
    const old = await askVaultHere((name) => {
      asked.push(name);
      return name === "knowledgeGraph"
        ? Promise.resolve(answer)
        : Promise.reject(new Error(`Unknown subgraph: ${name}`));
    });
    expect(old).toBe(answer);
    expect(asked).toEqual(["knowledge-graph", "knowledgeGraph"]);

    asked.length = 0;
    await expect(
      askVaultHere((name) => {
        asked.push(name);
        return Promise.reject(new Error("Forbidden"));
      }),
    ).rejects.toThrow("Forbidden");
    expect(asked).toEqual(["knowledge-graph"]);
  });
});

describe("vault search variants", () => {
  it("asks the phrase, the phrase without a company form, and its useful words", () => {
    expect(searchVariants("Northwind Tools d.o.o.")).toEqual([
      { text: "Northwind Tools d.o.o.", weight: 4 },
      { text: "Northwind Tools", weight: 3 },
      { text: "Northwind", weight: 1 },
      { text: "Tools", weight: 1 },
    ]);
  });

  it("keeps long combined prompts to the useful words", () => {
    const variants = searchVariants(
      "Northwind Tools headcount brief for the Lisbon workshop",
    );
    expect(variants[0]?.text).toBe(
      "Northwind Tools headcount brief for the Lisbon workshop",
    );
    expect(variants.slice(1).map((variant) => variant.text)).toEqual(
      expect.arrayContaining([
        "Northwind",
        "headcount",
        "workshop",
        "Lisbon",
        "Tools",
        "brief",
      ]),
    );
    expect(variants.map((variant) => variant.text)).not.toContain("for");
    expect(variants.map((variant) => variant.text)).not.toContain("the");
  });

  it("asks nothing for empty or punctuation-only text", () => {
    expect(searchVariants("")).toEqual([]);
    expect(searchVariants("  ")).toEqual([]);
    expect(searchVariants("— —")).toEqual([]);
  });
});

describe("the pages adapter", () => {
  it("reads each page through the grants subgraph, and says the text is for a model", async () => {
    const asked: unknown[] = [];
    const port = pagesPort({
      query: (request) => {
        asked.push(request);
        const page = (request.variables as { page: number }).page;
        return Promise.resolve({
          data: { grantsPage: page === 2 ? null : { text: `Page ${page}` } },
        });
      },
    });
    expect(await port.read("call", "guide", 3)).toEqual([
      "Page 1",
      "",
      "Page 3",
    ]);
    expect(asked).toHaveLength(3);
    expect(asked[0]).toMatchObject({
      subgraph: "grants",
      variables: { documentId: "call", fileId: "guide", page: 1 },
    });
    expect((asked[0] as { query: string }).query).toContain("forModel: true");
    expect(await port.read("evidence", null, 0)).toEqual([]);
  });

  it("throws when the subgraph refuses a page", async () => {
    const port = pagesPort({
      query: () =>
        Promise.resolve({
          errors: [{ message: "An AI model may not read this file." }],
        }),
    });
    await expect(port.read("cv", null, 1)).rejects.toThrow(
      "Page 1 of cv can't be read: An AI model may not read this file.",
    );
  });
});

describe("the web adapter", () => {
  const PUBLIC = "93.184.216.34";
  const deps = (
    fetch: ReturnType<typeof net>["fetch"],
    hosts: Record<string, string[]> = {},
  ) => {
    const looked: string[] = [];
    const port = webPort({
      fetch,
      lookup: (host) => {
        looked.push(host);
        // As the real lookup does, an address given as numbers resolves to itself.
        const literal = /^[\d.]+$|:/.test(host) ? [host] : [PUBLIC];
        return Promise.resolve(hosts[host] ?? literal);
      },
      isPrivateAddress: (address) =>
        address.startsWith("10.") ||
        address === "127.0.0.1" ||
        address === "::1",
      decode: (bytes) => new TextDecoder().decode(bytes),
      readHtml: (html, baseUrl) => ({
        text: html.replace(/<[^>]+>/g, " ").trim(),
        links: [{ href: `${baseUrl}#seen`, text: "base" }],
      }),
    });
    return { port, looked };
  };

  it("reads a page into its text and links", async () => {
    const { fetch, sent } = net({
      body: "<p>Open calls</p>",
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
    const { port, looked } = deps(fetch);
    expect(await port.page("https://northwind.example/calls")).toEqual({
      status: 200,
      text: "Open calls",
      links: [{ href: "https://northwind.example/calls#seen", text: "base" }],
    });
    expect(looked).toEqual(["northwind.example"]);
    expect(sent[0]).toMatchObject({
      method: "GET",
      headers: { Accept: "text/html", "User-Agent": "grants-watch/1.0" },
    });
  });

  it("follows a redirect, checks the new host, and reads links against the last address", async () => {
    const { fetch, sent } = net(
      { status: 302, headers: { Location: "https://funds.example/calls/" } },
      { status: 301, headers: { location: "/en/calls" } },
      { body: "<p>Calls</p>" },
    );
    const { port, looked } = deps(fetch);
    const page = await port.page("https://northwind.example/calls");
    expect(sent.map((each) => each.url)).toEqual([
      "https://northwind.example/calls",
      "https://funds.example/calls/",
      "https://funds.example/en/calls",
    ]);
    expect(looked).toEqual([
      "northwind.example",
      "funds.example",
      "funds.example",
    ]);
    expect(page.links[0].href).toBe("https://funds.example/en/calls#seen");
  });

  it("refuses an address that points inward, at first or after a redirect", async () => {
    const inward = deps(net().fetch, { "intranet.example": ["10.0.0.5"] });
    await expect(
      inward.port.page("http://intranet.example/admin"),
    ).rejects.toThrow("points into a private network");
    await expect(inward.port.page("http://127.0.0.1:8080/")).rejects.toThrow(
      "points into a private network",
    );

    const { fetch, sent } = net({
      status: 302,
      headers: { location: "http://[::1]/secrets" },
    });
    const redirected = deps(fetch);
    await expect(
      redirected.port.page("https://northwind.example/calls"),
    ).rejects.toThrow("points into a private network");
    expect(sent).toHaveLength(1);
    expect(redirected.looked).toEqual(["northwind.example", "::1"]);
  });

  it("refuses what isn't a web address, a host that isn't found, and endless redirects", async () => {
    const { port } = deps(net().fetch, { "nowhere.example": [] });
    await expect(port.page("file:///etc/passwd")).rejects.toThrow(
      "Only http and https addresses are fetched.",
    );
    await expect(port.page("not an address")).rejects.toThrow();
    await expect(port.page("https://nowhere.example/")).rejects.toThrow(
      "couldn't be found",
    );
    const loop = net(
      ...Array.from({ length: 7 }, () => ({
        status: 302,
        headers: { location: "/again" },
      })),
    );
    await expect(
      deps(loop.fetch).port.page("https://northwind.example/"),
    ).rejects.toThrow("redirects too many times");
    expect(loop.sent).toHaveLength(6);
  });

  it("gives the status of a page that isn't served, without its body", async () => {
    const { fetch } = net(
      { status: 403, body: "<p>Forbidden</p>" },
      { status: 302 },
    );
    const { port } = deps(fetch);
    expect(await port.page("https://northwind.example/calls")).toEqual({
      status: 403,
      text: "",
      links: [],
    });
    // A redirect without a place to go is an answer like any other.
    expect(await port.page("https://northwind.example/calls")).toEqual({
      status: 302,
      text: "",
      links: [],
    });
  });

  it("refuses an answer that is too large, declared or not", async () => {
    const declared = net({
      body: "x",
      headers: { "content-length": String(MAX_PAGE_BYTES + 1) },
    });
    await expect(
      deps(declared.fetch).port.page("https://northwind.example/"),
    ).rejects.toThrow("too large");
    const silent = net({ body: new Uint8Array(MAX_PAGE_BYTES + 1) });
    await expect(
      deps(silent.fetch).port.page("https://northwind.example/"),
    ).rejects.toThrow("too large");
  });

  it("throws when the request itself fails", async () => {
    const { fetch } = net(new Error("socket hang up"));
    await expect(
      deps(fetch).port.page("https://northwind.example/"),
    ).rejects.toThrow("socket hang up");
  });

  it("posts a form in parts, each with its content type and no file name", async () => {
    const { fetch, sent } = net({ body: '{"results":[]}' });
    const answer = await deps(fetch).port.request({
      url: "https://api.example/search?text=***",
      method: "POST",
      headers: { "X-Extra": "1" },
      form: [
        { name: "query", value: '{"a":1}', contentType: "application/json" },
        { name: "languages", value: '["en"]', contentType: "application/json" },
      ],
    });
    expect(answer).toEqual({ status: 200, text: '{"results":[]}' });
    const boundary =
      /boundary=(.+)$/.exec(sent[0].headers["Content-Type"])?.[1] ?? "";
    expect(boundary).not.toBe("");
    expect(sent[0]).toMatchObject({
      method: "POST",
      headers: { "X-Extra": "1", "User-Agent": "grants-watch/1.0" },
    });
    expect(sent[0].body).toBe(
      [
        `--${boundary}`,
        'Content-Disposition: form-data; name="query"',
        "Content-Type: application/json",
        "",
        '{"a":1}',
        `--${boundary}`,
        'Content-Disposition: form-data; name="languages"',
        "Content-Type: application/json",
        "",
        '["en"]',
        `--${boundary}--`,
        "",
      ].join("\r\n"),
    );
    expect(multipart([], "b")).toBe("--b--\r\n");
  });

  it("doesn't follow a redirect of a POST, and gets by default", async () => {
    const { fetch, sent } = net(
      { status: 307, headers: { location: "https://elsewhere.example/" } },
      { body: "plain" },
    );
    const { port } = deps(fetch);
    expect(
      await port.request({ url: "https://api.example/search", method: "POST" }),
    ).toEqual({ status: 307, text: "" });
    expect(await port.request({ url: "https://api.example/status" })).toEqual({
      status: 200,
      text: "plain",
    });
    expect(sent[1]).toMatchObject({ method: "GET" });
    expect(sent[1].body).toBeUndefined();
  });
});

describe("the web adapter reads a file", () => {
  const port = (
    fetch: ReturnType<typeof net>["fetch"],
    address = "93.184.216.34",
  ) =>
    webPort({
      fetch,
      lookup: () => Promise.resolve([address]),
      isPrivateAddress: (each) => each.startsWith("10."),
      decode: (bytes) => new TextDecoder().decode(bytes),
      readHtml: (html) => ({ text: html, links: [] }),
    });

  it("gives the bytes as they came, after a redirect too", async () => {
    const bytes = Uint8Array.from([80, 75, 3, 4, 0, 255]);
    const { fetch, sent } = net(
      { status: 302, headers: { location: "https://files.example/list.zip" } },
      { body: bytes },
    );
    expect(await port(fetch).file("https://data.example/list.zip")).toEqual({
      status: 200,
      bytes,
    });
    expect(sent[1]).toMatchObject({
      url: "https://files.example/list.zip",
      method: "GET",
    });
  });

  it("gives the status and no bytes when the server refuses", async () => {
    const { fetch } = net({ status: 404, body: "Not here." });
    expect(await port(fetch).file("https://data.example/list.zip")).toEqual({
      status: 404,
      bytes: new Uint8Array(0),
    });
  });

  it("refuses a private address and a file that is too large", async () => {
    await expect(
      port(net().fetch, "10.0.0.5").file("https://inside.example/list.zip"),
    ).rejects.toThrow("private network");
    const { fetch } = net({
      body: "x",
      headers: { "content-length": String(MAX_FILE_BYTES + 1) },
    });
    await expect(
      port(fetch).file("https://data.example/list.zip"),
    ).rejects.toThrow("The answer is too large.");
    // A file may be far larger than a page.
    expect(MAX_FILE_BYTES).toBeGreaterThan(MAX_PAGE_BYTES);
  });
});

describe("the mail outbox", () => {
  const mail = { to: ["alice@northwind.example"], subject: "S", text: "T" };

  it("keeps a mail as the mail step takes it, and sends nothing", async () => {
    const outbox = mailOutbox({ mailFrom: "grants@northwind.example" });
    await outbox.port.send(mail);
    await outbox.port.send({ ...mail, subject: "Second" });
    expect(outbox.mails).toEqual([
      {
        from: "grants@northwind.example",
        to: mail.to,
        subject: "S",
        body: "T",
      },
      {
        from: "grants@northwind.example",
        to: mail.to,
        subject: "Second",
        body: "T",
      },
    ]);
  });

  it("adds the app's address as the one link", async () => {
    const outbox = mailOutbox({
      mailFrom: "grants@northwind.example",
      appUrl: " https://grants.northwind.example ",
    });
    await outbox.port.send(mail);
    expect(outbox.mails[0].body).toBe(
      "T\n\nOpen Grant Management: https://grants.northwind.example",
    );
  });

  it("refuses without a sender", async () => {
    for (const mailFrom of [undefined, null, "  "]) {
      const outbox = mailOutbox({ mailFrom });
      await expect(outbox.port.send(mail)).rejects.toThrow(
        "The reminder can't be sent: the connection names no sender. Set the reminder's sender in the grants connection.",
      );
      expect(outbox.mails).toEqual([]);
    }
  });
});

describe("the erasure adapter", () => {
  const server = {
    url: "https://switchboard.northwind.example/graphql",
    key: "admin-key",
  };
  const asked = (body: object | string, status = 200) =>
    net({
      status,
      body: typeof body === "string" ? body : JSON.stringify(body),
    });

  it("asks the server to erase one deleted document, as an admin", async () => {
    const { fetch, sent } = asked({
      data: { requestErasure: { requestId: "r1", status: "PENDING" } },
    });
    await erasurePort(server, fetch).request("evidence-1");
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      url: server.url,
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer admin-key",
      },
    });
    const body = JSON.parse(sent[0].body ?? "{}") as {
      query: string;
      variables: object;
    };
    expect(body.query).toContain("$ids: [ID!]!");
    expect(body.query).toContain("requestErasure(ids: $ids)");
    expect(body.variables).toEqual({ ids: ["evidence-1"] });
  });

  it.each([
    [{ url: undefined, key: "k" }],
    [{ url: "https://switchboard.northwind.example/graphql", key: " " }],
    [{ url: null, key: null }],
  ])("asks nobody without an address and a key: %j", async (given) => {
    const { fetch, sent } = net();
    await expect(erasurePort(given, fetch).request("e")).rejects.toThrow(
      "The connection has no erasure address and key, so an admin must ask the server to erase the document.",
    );
    expect(sent).toEqual([]);
  });

  it("says so when the server refuses or answers something else", async () => {
    await expect(
      erasurePort(server, asked("Forbidden", 403).fetch).request("e"),
    ).rejects.toThrow(
      "The server answered 403 when asked to erase a document.",
    );
    await expect(
      erasurePort(
        server,
        asked({ errors: [{ message: "Only an admin may erase." }] }).fetch,
      ).request("e"),
    ).rejects.toThrow(
      "The server refused to erase a document: Only an admin may erase.",
    );
    for (const odd of [{ data: {} }, { data: null }, { data: "?" }, {}]) {
      await expect(
        erasurePort(server, asked(odd).fetch).request("e"),
      ).rejects.toThrow(
        "The server's answer to the erasure request can't be read.",
      );
    }
    await expect(
      erasurePort(server, net(new Error("fetch failed")).fetch).request("e"),
    ).rejects.toThrow("fetch failed");
  });
});

describe("the vault intake adapter", () => {
  const access = {
    url: "https://switchboard.northwind.example/graphql",
    key: "intake-key",
  };
  const source = {
    driveId: "vault-drive",
    title: "Grant application: Storage pilots, funded",
    content: "Outcome: funded",
    description: "What a person approved to give back.",
    author: "Northwind Energy",
    publishedAt: "2027-03-01T06:00:00.000Z",
  };
  const folderMade = {
    status: 200,
    body: JSON.stringify({ id: "folder-1", name: FOLDER_NAME, created: true }),
  };
  // The folder first, then the source.
  const answered = (status: number, body: object | string) =>
    net(folderMade, {
      status,
      body: typeof body === "string" ? body : JSON.stringify(body),
    });

  it("adds one source through the vault's own route, with the key", async () => {
    const { fetch, sent } = answered(201, {
      id: "source-1",
      readBack: "confirmed",
      status: "EXTRACTING",
    });
    expect(await vaultIntakePort(access, fetch).add(source)).toEqual({
      ok: true,
      sourceId: "source-1",
      confirmed: true,
    });
    expect(sent).toHaveLength(2);
    expect(sent[0]).toMatchObject({
      url: `https://switchboard.northwind.example${FOLDER_PATH}`,
      method: "POST",
    });
    expect(JSON.parse(sent[0].body ?? "{}")).toEqual({
      drive: "vault-drive",
      name: "Grant applications",
    });
    expect(sent[1]).toMatchObject({
      url: `https://switchboard.northwind.example${INTAKE_PATH}`,
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer intake-key",
      },
    });
    // Queued, so the vault's own pipeline makes the notes; never notes from here.
    expect(JSON.parse(sent[1].body ?? "{}")).toEqual({
      drive: "vault-drive",
      title: source.title,
      content: source.content,
      sourceType: SOURCE_TYPE,
      description: source.description,
      author: "Northwind Energy",
      publishedAt: "2027-03-01T06:00:00.000Z",
      method: INTAKE_METHOD,
      tool: INTAKE_TOOL,
      queue: true,
      parentFolder: "folder-1",
    });
    expect(SOURCE_TYPE).toBe("DOCUMENTATION");
    expect(INTAKE_TOOL).toBe("@powerhousedao/grant-management");
  });

  it.each([
    ["refused", { status: 400, body: '{"error":"FOLDER_UNRESOLVED"}' }],
    ["unreadable", { status: 200, body: "not json" }],
    ["unreachable", new Error("fetch failed")],
  ] as const)(
    "still sends the source, without a folder, when the folder is %s",
    async (_, folder) => {
      const { fetch, sent } = net(folder, {
        status: 201,
        body: JSON.stringify({ id: "source-3", readBack: "confirmed" }),
      });
      expect(
        await vaultIntakePort(access, fetch).add({ ...source, author: null }),
      ).toEqual({ ok: true, sourceId: "source-3", confirmed: true });
      const body = JSON.parse(sent[1]?.body ?? "{}") as Record<string, unknown>;
      expect(body).not.toHaveProperty("parentFolder");
      expect(body).not.toHaveProperty("author");
      expect(body.queue).toBe(true);
    },
  );

  it("takes a source the vault wrote but couldn't read back, with its id", async () => {
    const { fetch } = answered(201, {
      id: "source-2",
      readBack: "unconfirmed",
    });
    expect(await vaultIntakePort(access, fetch).add(source)).toEqual({
      ok: true,
      sourceId: "source-2",
      confirmed: false,
    });
  });

  it.each([
    [
      400,
      { error: "title is required", code: "BAD_REQUEST" },
      "REFUSED",
      "title is required",
    ],
    [
      401,
      { error: "A verified bearer is required" },
      "NO_ACCESS",
      "A verified bearer is required",
    ],
    [
      403,
      { error: "No write access to vault-drive" },
      "NO_ACCESS",
      "No write access to vault-drive",
    ],
    [
      502,
      { error: "Creating the source failed" },
      "FAILED",
      "Creating the source failed",
    ],
    [500, "Internal", "FAILED", null],
  ] as const)(
    "says why the vault answered %i",
    async (status, body, why, message) => {
      const { fetch } = answered(status, body);
      expect(await vaultIntakePort(access, fetch).add(source)).toEqual({
        ok: false,
        why,
        status,
        message,
      });
    },
  );

  it("says so when the answer names no source", async () => {
    const { fetch } = answered(201, "not json");
    expect(await vaultIntakePort(access, fetch).add(source)).toMatchObject({
      ok: false,
      why: "FAILED",
      status: 201,
    });
  });

  it("says the vault couldn't be reached when the request fails", async () => {
    const { fetch } = net(new Error("fetch failed"), new Error("fetch failed"));
    expect(await vaultIntakePort(access, fetch).add(source)).toEqual({
      ok: false,
      why: "UNREACHABLE",
      status: null,
      message: null,
    });
  });

  it.each([
    [{ url: "https://switchboard.northwind.example", key: " " }],
    [{ url: "switchboard", key: "k" }],
    [{ url: null, key: null }],
  ])("asks nobody without an address and a key: %j", async (given) => {
    const { fetch, sent } = net();
    expect(await vaultIntakePort(given, fetch).add(source)).toMatchObject({
      ok: false,
      why: "NOT_SET_UP",
    });
    expect(sent).toEqual([]);
  });
});

describe("the undos adapter", () => {
  const reactor = (result: {
    data?: unknown;
    errors?: { message: string }[];
  }) => {
    const asked: unknown[] = [];
    return {
      asked,
      client: {
        query: (request: unknown) => {
          asked.push(request);
          return Promise.resolve(result);
        },
      } as Parameters<typeof undosPort>[0],
    };
  };
  const item = (over: object) => ({
    key: "UNDO:application-1:12",
    kind: "UNDO",
    what: "CONFIRM_ROW",
    documentId: "application-1",
    documentType: "grant-management/application",
    at: "2027-02-27T09:30:00.000Z",
    by: "0x00000000000000000000000000000000000000b2",
    ...over,
  });

  it("reads what was taken back in a drive from the list the Now screen shows", async () => {
    const { client, asked } = reactor({
      data: {
        grantsNow: {
          items: [
            item({}),
            item({ kind: "QUESTION", key: "QUESTION:application-1" }),
            item({
              key: "UNDO:settings:odd",
              by: null,
              documentId: "settings",
            }),
            // Without what it needs, an entry is left out.
            item({ documentId: null }),
            item({ documentType: undefined }),
            item({ at: null }),
            item({ what: null }),
          ],
        },
      },
    });
    expect(await undosPort(client).on("drive-1")).toEqual([
      {
        documentId: "application-1",
        documentType: "grant-management/application",
        actionType: "CONFIRM_ROW",
        index: 12,
        at: "2027-02-27T09:30:00.000Z",
        by: "0x00000000000000000000000000000000000000b2",
      },
      {
        documentId: "settings",
        documentType: "grant-management/application",
        actionType: "CONFIRM_ROW",
        index: 0,
        at: "2027-02-27T09:30:00.000Z",
        by: null,
      },
    ]);
    expect(asked).toEqual([
      {
        subgraph: "grants",
        query: expect.stringContaining(
          "grantsNow(driveId: $driveId)",
        ) as string,
        variables: { driveId: "drive-1" },
      },
    ]);
  });

  it("says so when the list can't be read", async () => {
    await expect(
      undosPort(reactor({ errors: [{ message: "No access." }] }).client).on(
        "drive-1",
      ),
    ).rejects.toThrow(
      "What was taken back in drive drive-1 can't be read: No access.",
    );
    await expect(
      undosPort(reactor({ data: { grantsNow: null } }).client).on("drive-1"),
    ).rejects.toThrow();
  });
});
