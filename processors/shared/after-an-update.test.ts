/**
 * What an update of this package costs and finds, on a real reactor in memory.
 * To the host a new version is a new factory: one is taken away, the other put in its place.
 */
import { ReactorBuilder, ReactorClientBuilder } from "@powerhousedao/reactor";
import { driveDocumentModelModule } from "@powerhousedao/shared/document-drive";
import type {
  IRelationalDb,
  ProcessorFactory,
} from "@powerhousedao/shared/processors";
import {
  createTestRelationalDb,
  testOperation,
} from "@powerhousedao/shared/processors/testing";
import type { Action, OperationWithContext } from "document-model";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { documentModels } from "../../document-models/document-models.js";
import { GrantCall } from "../../document-models/grant-call/index.js";
import { GrantEvidence } from "../../document-models/grant-evidence/index.js";
import { GRANTS_EDITOR_ID } from "../../editors/grant-management/kit/drive/grants-drive.js";
import { grantsFilesFactoryBuilder } from "../grants-files/factory.js";
import { GrantsFiles } from "../grants-files/processor.js";
import { grantsIndexFactoryBuilder } from "../grants-index/factory.js";
import { GrantsIndex } from "../grants-index/processor.js";
import type { DB } from "../grants-index/schema.js";

const CALL = GrantCall.documentModel.global.id;
const EVIDENCE = GrantEvidence.documentModel.global.id;
const AT = "2027-03-01T08:00:00.000Z";

let host: Awaited<ReturnType<ReactorClientBuilder["buildModule"]>>;
let db: IRelationalDb;
/** The operations handed over: document, type. */
const delivered: string[] = [];
const reads: string[] = [];
const texts = new Map<string, string>();

beforeAll(async () => {
  host = await new ReactorClientBuilder()
    .withCreateSignaturePolicy("legacy")
    .withReactorBuilder(
      new ReactorBuilder().withDocumentModelSources([
        driveDocumentModelModule,
        ...documentModels,
      ] as never),
    )
    .buildModule();
  db = createTestRelationalDb();
}, 60_000);
afterAll(async () => {
  await host.reactor.kill().completed;
  await db.destroy();
});

const processors = () => {
  const manager = host.reactorModule?.processorManager;
  if (!manager) throw new Error("no processors on this host");
  return manager;
};

/** Puts a version of the package on the host, and counts what the host hands to it. */
async function install(version: string) {
  const read = new Proxy(host.read, {
    get(target, name) {
      const value = Reflect.get(target, name) as unknown;
      if (typeof value !== "function") return value;
      return (...args: unknown[]) => {
        if (name === "get" || name === "getOperations")
          reads.push(`${name} ${String(args[0])}`);
        return (value as (...all: unknown[]) => unknown).apply(target, args);
      };
    },
  });
  const module = {
    relationalDb: db,
    read,
    dispatch: {
      execute: (id: string, branch: string, actions: Action[]) =>
        host.write.execute(id, branch, actions),
    },
    attachments: {
      downloadBlob: ({ ref }: { ref: string }) =>
        Promise.resolve({
          blob: new Blob([texts.get(ref) ?? ""], { type: "text/plain" }),
        }),
    },
  } as never;
  for (const [name, builder] of [
    ["index", grantsIndexFactoryBuilder],
    ["files", grantsFilesFactoryBuilder],
  ] as const) {
    const make = await builder(module);
    const counted: ProcessorFactory = async (header, app) => {
      const records = await make(header, app);
      for (const { processor } of records) {
        const handle = processor.onOperations.bind(processor);
        processor.onOperations = (operations: OperationWithContext[]) => {
          for (const { operation, context } of operations)
            delivered.push(`${context.documentId} ${operation.action.type}`);
          return handle(operations);
        };
      }
      return records;
    };
    await processors().registerFactory(`${name}@${version}`, counted);
  }
}
async function remove(version: string) {
  for (const name of ["index", "files"])
    await processors().unregisterFactory(`${name}@${version}`);
}

async function grantsDrive(): Promise<string> {
  const made = await host.write.drives.create({
    global: { name: "Grants" },
    preferredEditor: GRANTS_EDITOR_ID,
  });
  await made.readable;
  return made.documentId;
}
async function change(id: string, actions: Action[]) {
  await (
    await host.write.execute(id, "main", actions)
  ).readable;
}
async function document(type: string, drive: string, actions: Action[]) {
  const made = await host.write.createEmpty(type, { parentIdentifier: drive });
  await made.readable;
  if (actions.length > 0) await change(made.documentId, actions);
  return made.documentId;
}
const stored = (name: string, text: string) => {
  const ref = `attachment://v1:${name.padEnd(64, "0")}` as const;
  texts.set(ref, text);
  return ref;
};
const annex = (name: string) => [
  GrantCall.actions.addCallFile({
    id: `file-${name}`,
    name: `${name}.txt`,
    copy: stored(name, "annex"),
  }),
];
const file = (name: string, text: string) => {
  const ref = stored(name, text);
  return [
    GrantEvidence.actions.setFile({
      file: { ref, name: `${name}.txt`, mimeType: "text/plain" },
      kind: "REGISTER_EXTRACT",
      confidential: true,
      personal: false,
      at: AT,
    }),
    GrantEvidence.actions.requestFileReading({ at: AT }),
  ];
};

const index = (drive: string) => GrantsIndex.query(drive, db);
const files = (drive: string) => GrantsFiles.query(drive, db);
const ids = (rows: { document_id: string }[]) =>
  rows.map((row) => row.document_id).sort();
const callsOf = async (drive: string) =>
  ids(await index(drive).selectFrom("calls").select("document_id").execute());
const pagesOf = async (drive: string) =>
  (
    await files(drive)
      .selectFrom("pages")
      .select(["document_id", "text"])
      .where("text", "!=", "annex")
      .orderBy("document_id")
      .execute()
  ).map((row) => `${row.document_id} ${row.text}`);

it("finds what happened while no version ran, and reads nothing of the log", async () => {
  const ours = await grantsDrive();
  const theirs = await grantsDrive();
  await install("1");
  const kept = await document(CALL, ours, annex("d"));
  const dropped = await document(CALL, theirs, annex("e"));
  const read = await document(EVIDENCE, ours, file("a", "first text"));
  const other = await document(EVIDENCE, theirs, file("b", "their text"));
  await vi.waitFor(async () => {
    expect(await callsOf(ours)).toEqual([kept, dropped].sort());
    expect(await pagesOf(ours)).toEqual([`${read} first text`]);
    expect(await pagesOf(theirs)).toEqual([`${other} their text`]);
  }, 20_000);

  await remove("1");
  const made = await document(CALL, ours, annex("f"));
  const gone = await host.write.deleteDocument(dropped);
  await gone.readable;
  await change(read, file("c", "second text"));
  // More than one page of its log, and the undo is on the last.
  await change(
    other,
    Array.from({ length: 501 }, () => file("b", "")[0]),
  );
  const undone = await host.write.undo(other, "global");
  await undone.readable;
  delivered.length = 0;
  reads.length = 0;

  await install("2");
  await vi.waitFor(async () => {
    for (const drive of [ours, theirs]) {
      expect(await callsOf(drive)).toEqual([kept, made].sort());
      expect(
        ids(
          await index(drive)
            .selectFrom("undos")
            .select("document_id")
            .execute(),
        ),
      ).toEqual([other]);
    }
    expect(await pagesOf(ours)).toEqual([`${read} second text`]);
  }, 20_000);
  // What didn't change is not read, and all that came was the files' answers.
  expect(reads.filter((each) => each.includes(kept))).toEqual([]);
  await vi.waitFor(() => expect(delivered).toHaveLength(2 * 2 * 2));
  expect([...new Set(delivered)].sort()).toEqual(
    [`${made} SET_FILE_COPY`, `${read} SET_FILE_TEXT`].sort(),
  );
}, 60_000);

it("makes the rows of an older projection again, and those of a document it could not take in", async () => {
  const drive = await grantsDrive();
  await install("3");
  const old = await document(CALL, drive, annex("g"));
  const broken = await document(CALL, drive, annex("h"));
  const store = await db.createNamespace<DB>(GrantsIndex.getNamespace(drive));
  const headsOf = async () =>
    ids(await store.selectFrom("heads").select("document_id").execute());
  await vi.waitFor(async () =>
    expect(await headsOf()).toEqual(expect.arrayContaining([old, broken])),
  );
  await remove("3");
  const processor = new GrantsIndex("", {}, store, drive);
  processor.reads = host.read;
  await processor.begin();
  await processor.catchUp();
  await store.updateTable("calls").set({ title: "Old" }).execute();
  await store
    .updateTable("heads")
    .set({ projection: 0 })
    .where("document_id", "=", old)
    .execute();
  await store.deleteFrom("heads").where("document_id", "=", broken).execute();
  const refused = vi.spyOn(console, "error").mockImplementation(() => {});
  const failing = testOperation({
    documentId: broken,
    documentType: CALL,
    type: "SET_FILE_COPY",
    index: 9,
  });
  failing.context.resultingState = "{";
  await processor.onOperations([failing]);
  expect(refused).toHaveBeenCalledOnce();
  refused.mockRestore();
  expect(await headsOf()).not.toContain(broken);

  await install("4");
  await vi.waitFor(async () => {
    const rows = await store
      .selectFrom("calls")
      .select("title")
      .where("document_id", "in", [old, broken])
      .execute();
    expect(rows.map((row) => row.title)).not.toContain("Old");
    expect(rows).toHaveLength(2);
  });
}, 60_000);
