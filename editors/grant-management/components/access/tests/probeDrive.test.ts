/** What asking to read a drive costs and answers, on a real reactor in memory. */
import { createRequire } from "node:module";
import { PGlite } from "@electric-sql/pglite";
import { ReactorBuilder, ReactorClientBuilder } from "@powerhousedao/reactor";
import { createSchema, ReactorSubgraph } from "@powerhousedao/reactor-api";
import { driveDocumentModelModule } from "@powerhousedao/shared/document-drive";
import type * as GraphQL from "graphql";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { probeDrive } from "../accessApi.js";

vi.mock("@powerhousedao/reactor-browser", () => ({
  ambientRenownTokenProvider: () => Promise.resolve(undefined),
}));
// The copy of graphql that the server's own schema is made with.
const { graphql } = createRequire(import.meta.url)("graphql") as typeof GraphQL;

const BASE = "https://switchboard.example";
const MEMBER = "0xmember";
const DRIVE = driveDocumentModelModule.documentModel.global.id;

let host: Awaited<ReturnType<ReactorClientBuilder["buildModule"]>>;
let caller: string | undefined;
const queries = vi.spyOn(PGlite.prototype, "query");
/** Who may read what: `drive address`. */
const grants = new Set<string>();

beforeAll(async () => {
  host = await new ReactorClientBuilder()
    .withCreateSignaturePolicy("legacy")
    .withReactorBuilder(
      new ReactorBuilder().withDocumentModelSources([
        driveDocumentModelModule,
      ] as never),
    )
    .buildModule();
  const subgraph = new ReactorSubgraph({
    readClient: host.read,
    authorizationService: {
      config: { policy: "DOCUMENT_PERMISSIONS", admins: [] },
      isSupremeAdmin: () => false,
      canRead: (id: string, address?: string) =>
        Promise.resolve(grants.has(`${id} ${address}`)),
    },
  } as never);
  const schema = createSchema(
    [driveDocumentModelModule] as never,
    subgraph.resolvers as never,
    subgraph.typeDefs,
  );
  vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
    const { query, variables } = JSON.parse(init.body) as {
      query: string;
      variables: Record<string, unknown>;
    };
    const answer = await graphql({
      schema: schema as never,
      source: query,
      variableValues: variables,
      contextValue: { user: caller && { address: caller } },
    });
    return Response.json(answer);
  });
}, 60_000);
beforeEach(() => {
  caller = MEMBER;
});
afterAll(async () => {
  vi.unstubAllGlobals();
  queries.mockRestore();
  await host.reactor.kill().completed;
});

async function drive(children: number): Promise<string> {
  const made = await host.write.drives.create({ global: { name: "Drive" } });
  await made.readable;
  const { documentId } = made;
  await Promise.all(
    Array.from({ length: children }, async () => {
      const child = await host.write.createEmpty(DRIVE, {
        parentIdentifier: documentId,
      });
      await child.readable;
    }),
  );
  grants.add(`${documentId} ${MEMBER}`);
  return documentId;
}

async function costOf(driveId: string): Promise<number> {
  const before = queries.mock.calls.length;
  expect(await probeDrive(BASE, driveId)).toEqual({ kind: "allowed" });
  return queries.mock.calls.length - before;
}

it("asks the database as often for a full drive as for an empty one", async () => {
  const empty = await drive(0);
  const full = await drive(100);
  const { results } = await host.read.getOutgoingRelationships(full, "child");
  expect(results).toHaveLength(100);
  expect([await costOf(empty), await costOf(full)]).toEqual([5, 5]);
}, 60_000);

it("lets in who may read the drive, and refuses anybody else at once", async () => {
  const id = await drive(1);
  expect(await probeDrive(BASE, id)).toEqual({ kind: "allowed" });
  for (const other of ["0xoutsider", undefined]) {
    caller = other;
    expect(await probeDrive(BASE, id)).toEqual({ kind: "unauthorized" });
  }
  caller = MEMBER;
  expect(await probeDrive(BASE, "no-such-drive")).toEqual({
    kind: "unauthorized",
  });
  grants.delete(`${id} ${MEMBER}`);
  expect(await probeDrive(BASE, id)).toEqual({ kind: "unauthorized" });
});
