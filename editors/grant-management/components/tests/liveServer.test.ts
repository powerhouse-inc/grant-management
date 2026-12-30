/**
 * What the app asks of the server for the open drive, counted with a stand-in
 * client, and what the page can tell of a write before the server answers.
 */
import type { GraphQLReactorClient } from "@powerhousedao/reactor-browser";
import type { PHDocument } from "document-model";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ALICE, BOB } from "../../../../tests/support/signed.js";
import { GrantSettingsV1 } from "../../../../document-models/grant-settings/index.js";
import { createLiveDrive } from "../../kit/live-drive/live-drive.js";
import { hear } from "../../from-server.js";
import {
  predicted,
  serverDriveSource,
  startLiveFeed,
} from "../serverWrites.js";

const signedIn = vi.hoisted(() => [undefined as string | undefined]);
const [BASE, DRIVE, REFUSED] = ["https://switchboard.example", "drive", "r7"];
const [FILE, APP, KEY, UPDATED] = ["file", "Connect", "did:key:z", "updated"];

vi.mock("@powerhousedao/reactor-browser", async (original) => ({
  ...(await original<object>()),
  ambientRenownSigner: () =>
    signedIn[0] && {
      user: { address: signedIn[0], networkId: APP, chainId: 1 },
      app: { name: APP, key: KEY },
    },
}));
vi.mock("../../from-server.js", () => ({ hear: vi.fn(() => () => undefined) }));

beforeEach(() => {
  signedIn[0] = ALICE;
});

/** A drive of `count` records on a stand-in server, which refuses some of them. */
function server(count: number, refused: readonly string[] = []) {
  const ids = Array.from({ length: count }, (_, i) => `r${i}`);
  const revisions = new Map([DRIVE, ...ids].map((id) => [id, 1]));
  const nodes = ids.map((id) => ({ id, name: id, kind: FILE }));
  const read = (id: string) => {
    if (refused.includes(id)) throw new Error(id);
    const global = id === DRIVE ? { nodes } : {};
    const header = { id, revision: { global: revisions.get(id) } };
    return { header, state: { global } } as unknown as PHDocument;
  };
  const client = {
    get: vi.fn(async (id: string) => read(id)),
    getMany: vi.fn(async (some: string[]) => some.map(read)),
    request: vi.fn(async (_query: string, asked: Record<string, string>) => {
      const answers = Object.values(asked).map((id, i) => {
        const scope = Object.keys({ global: 0 })[0];
        const list = [{ scope, revision: revisions.get(id) }];
        const document = { revisionsList: list };
        return [`d${i}`, refused.includes(id) ? null : { document }] as const;
      });
      const data = Object.fromEntries(answers);
      if (answers.every(([, answer]) => answer)) return data;
      // As a GraphQL client does: what could be answered comes with the error.
      throw Object.assign(new Error(APP), { response: { data } });
    }),
  };
  const source = serverDriveSource(
    BASE,
    DRIVE,
    client as unknown as GraphQLReactorClient,
  );
  /** Whole documents one by one, whole documents in batches, small questions. */
  const asked = () => [
    client.get.mock.calls.length,
    client.getMany.mock.calls.length,
    client.request.mock.calls.length,
  ];
  return { client, revisions, asked, live: createLiveDrive(DRIVE, source) };
}

describe("requests for a drive of 120 records", () => {
  it("reads it whole once, and then only asks what is newer", async () => {
    const { live, client, revisions, asked } = server(120);
    await live.refresh();
    expect(live.getSnapshot().documents).toHaveLength(120);
    expect(asked()).toEqual([1, 2, 0]);

    await live.refresh();
    expect(asked()).toEqual([1, 2, 2]);

    revisions.set(REFUSED, 2);
    await live.refresh();
    expect(asked()).toEqual([1, 3, 4]);
    expect(client.getMany).toHaveBeenLastCalledWith([REFUSED]);
  });

  it("does not read a batch one by one for a record it may not see", async () => {
    const { live, asked } = server(50, [REFUSED]);
    await live.refresh();
    expect(live.getSnapshot().documents).toHaveLength(49);
    expect(live.getSnapshot().byId.has(REFUSED)).toBe(false);
    expect(asked()).toEqual([1, 2, 1]);
    // Nor does it ask for it again and again.
    await live.refresh();
    expect(asked()).toEqual([1, 2, 2]);
  });

  it("loads a record that somebody else changed, and nothing else", async () => {
    const { live, client, revisions, asked } = server(120);
    await live.refresh();
    const onUp = vi.fn();
    startLiveFeed(BASE, live, onUp);
    const [url, onChange, up] = vi.mocked(hear).mock.calls[0];
    expect(url).toBe(`${BASE}/graphql`);
    expect(up).toBe(onUp);
    revisions.set(REFUSED, 2);
    const header = { id: REFUSED, revision: { global: 2 } };
    onChange({ type: UPDATED, documents: [{ header }] } as never);
    await vi.waitFor(() => expect(asked()).toEqual([1, 3, 0]));
    expect(client.getMany).toHaveBeenLastCalledWith([REFUSED]);
  });
});

const { actions, utils } = GrantSettingsV1;
const [P1, P2] = ["p-1", "p-2"];
const alice = { id: P1, name: P1, address: ALICE, mayDecide: true };
const bob = { id: P2, name: P2, address: BOB, mayDecide: false };

describe("a write before the server answers", () => {
  it("shows what the model makes of it for the person who is signed in", () => {
    const document = utils.createDocument();
    const next = predicted(document, [
      actions.setPerson(alice),
      actions.setPerson(bob),
    ]) as typeof document;
    expect(next.state.global.people.map(({ id }) => id)).toEqual([P1, P2]);
    expect(document.state.global.people).toEqual([]);
    // How far a document has come is for the server to say.
    expect(next.header.revision).toEqual(document.header.revision);
    expect(next.operations).toBe(document.operations);
  });

  it("shows nothing of what the model refuses, or what it cannot tell", () => {
    const team = predicted(utils.createDocument(), [
      actions.setPerson(alice),
      actions.setPerson(bob),
    ]);
    if (!team) throw new Error(P1);
    const rise = [actions.setPerson({ ...bob, mayDecide: true })];
    expect(predicted(team, rise)).toBeDefined();
    signedIn[0] = BOB;
    expect(predicted(team, rise)).toBeUndefined();
    signedIn[0] = undefined;
    expect(predicted(team, rise)).toBeUndefined();
    signedIn[0] = ALICE;
    const header = { ...team.header, documentType: APP };
    expect(predicted({ ...team, header }, rise)).toBeUndefined();
  });
});
