import {
  DEFAULT_REQUEST_TIMEOUT_MS,
  GET_MANY_CHUNK_SIZE,
  GraphQLReactorClient,
  ambientRenownSigner,
  ambientRenownTokenProvider,
  baseDocumentModels,
} from "@powerhousedao/reactor-browser";
import {
  addFolder,
  moveNode,
  setDriveIcon,
  updateNode,
} from "@powerhousedao/shared/document-drive";
import {
  actionSignerIdentity,
  generateId,
  resolveBaseReducerVersion,
  setName,
  type Action,
  type PHDocument,
} from "document-model";
import { hear } from "../from-server.js";
import { documentModels } from "../../../document-models/document-models.js";
import { graphqlUrlOf } from "../lib/server.js";
import {
  rejectedActions,
  type DriveSource,
  type LiveDrive,
  type Predict,
  type Revisions,
} from "../kit/live-drive/live-drive.js";

/**
 * Writes that go straight to a drive's server instead of through Connect's
 * copy of it. Grant Management never keeps a local copy of a drive.
 */
const clients = new Map<string, GraphQLReactorClient>();

/**
 * The server's client, signed with the person's Renown identity. It is kept
 * apart from `lib/server.ts`'s client because the drive's reads have no
 * request deadline (a large drive takes longer than one), but it finds the
 * same server: the one that holds the drive, which `lib/server.ts` is told.
 */
export function serverClient(base: string): GraphQLReactorClient {
  let client = clients.get(base);
  if (!client) {
    client = new GraphQLReactorClient({
      url: graphqlUrlOf(base),
      tokenProvider: ambientRenownTokenProvider,
      signer: ambientRenownSigner,
      documentModels: [...baseDocumentModels, ...documentModels],
      realtime: false,
    });
    clients.set(base, client);
  }
  return client;
}

/** Deletes a record on its drive's server, which takes it out of the drive and deletes it. */
export async function deleteOnServer(
  base: string,
  documentId: string,
  client: GraphQLReactorClient = serverClient(base),
): Promise<void> {
  await client.deleteDocument(documentId);
}

/** Creates a document in the drive on its server, in `folderId` (top level when absent); returns its id. */
export async function createOnServer(
  base: string,
  driveId: string,
  name: string,
  documentType: string,
  folderId?: string,
  client: GraphQLReactorClient = serverClient(base),
): Promise<string> {
  const document = await client.newDocument(documentType, {
    parentIdentifier: driveId,
  });
  document.header.name = name;
  const created = await client.create(document, driveId);
  const id = created.header.id;
  if (folderId)
    await client.execute(driveId, "main", [
      moveNode({ srcFolder: id, targetParentFolder: folderId }),
    ]);
  return id;
}

/** Adds one folder at the drive's top level on its server; returns its id. */
export async function addFolderOnServer(
  base: string,
  driveId: string,
  name: string,
  client: GraphQLReactorClient = serverClient(base),
): Promise<string> {
  const id = generateId();
  await client.execute(driveId, "main", [
    addFolder({ id, name, parentFolder: null }),
  ]);
  return id;
}

/** Adds folders at the drive's top level on its server, in one change. */
export async function addFoldersOnServer(
  base: string,
  driveId: string,
  names: readonly string[],
  client: GraphQLReactorClient = serverClient(base),
): Promise<void> {
  await client.execute(
    driveId,
    "main",
    names.map((name) =>
      addFolder({ id: generateId(), name, parentFolder: null }),
    ),
  );
}

/** Sets the drive's icon on its server. */
export async function setIconOnServer(
  base: string,
  driveId: string,
  icon: string,
  client: GraphQLReactorClient = serverClient(base),
): Promise<void> {
  await client.execute(driveId, "main", [setDriveIcon({ icon })]);
}

type RevisionAnswers = Record<
  string,
  {
    document?: { revisionsList?: { scope: string; revision: number }[] };
  } | null
>;

/** How far these documents have come: one small question for each batch of them. */
async function revisionsOnServer(
  client: GraphQLReactorClient,
  ids: readonly string[],
): Promise<Map<string, Revisions>> {
  const out = new Map<string, Revisions>();
  for (let from = 0; from < ids.length; from += GET_MANY_CHUNK_SIZE) {
    const some = ids.slice(from, from + GET_MANY_CHUNK_SIZE);
    const asked = client.request<RevisionAnswers>(
      `query WhatIsNewer(${some.map((_, i) => `$i${i}: String!`).join(", ")}) { ${some
        .map(
          (_, i) =>
            `d${i}: document(idOrSlug: $i${i}) { document { revisionsList { scope revision } } }`,
        )
        .join(" ")} }`,
      Object.fromEntries(some.map((id, i) => ["i" + String(i), id])),
    );
    // One refused record fails the question, but the answer on the others is with it.
    const answers = await asked.catch((error: unknown) => {
      const { response } = error as { response?: { data?: unknown } };
      if (!response?.data) throw error;
      return response.data as RevisionAnswers;
    });
    const told = some.map((id, i) => [id, answers["d" + String(i)]] as const);
    for (const [id, answer] of told) {
      const list = answer?.document?.revisionsList;
      if (list)
        out.set(id, Object.fromEntries(list.map((r) => [r.scope, r.revision])));
    }
  }
  return out;
}

/** The drive's server as the live copy reads and writes it. */
export function serverDriveSource(
  base: string,
  driveId: string,
  client: GraphQLReactorClient = serverClient(base),
): DriveSource {
  const one = (id: string) => client.get<PHDocument>(id);
  const revisions = (ids: readonly string[]) => revisionsOnServer(client, ids);
  const some = async (ids: readonly string[]): Promise<PHDocument[]> => {
    try {
      return await client.getMany<PHDocument>([...ids]);
    } catch {
      // One refused or missing record fails a batch: ask which there are, and read those.
      const there = await revisions(ids);
      const rest = ids.filter((id) => there.has(id));
      if (rest.length === 0) return [];
      if (rest.length < ids.length) return some(rest);
      const settled = await Promise.allSettled(rest.map(one));
      return settled.flatMap((s) =>
        s.status === "fulfilled" ? [s.value] : [],
      );
    }
  };
  return {
    getDrive: () => one(driveId),
    getMany: async (ids) => {
      const out: PHDocument[] = [];
      for (let i = 0; i < ids.length; i += GET_MANY_CHUNK_SIZE)
        out.push(...(await some(ids.slice(i, i + GET_MANY_CHUNK_SIZE))));
      return out;
    },
    revisions,
    // Nothing waits in the page for a lost connection: after a while it has failed.
    execute: (id, actions) =>
      client.execute<PHDocument>(
        id,
        "main",
        [...actions],
        AbortSignal.timeout(DEFAULT_REQUEST_TIMEOUT_MS),
      ),
  };
}

/**
 * What a document becomes with these actions of the person who is signed in,
 * told by the reducer of its model, as the server will run it. The revision
 * stays: only the server counts.
 */
export const predicted: Predict = (document, actions) => {
  const model = documentModels.find(
    (each) => each.documentModel.global.id === document.header.documentType,
  );
  const signer = ambientRenownSigner();
  if (!model || !signer?.user) return undefined;
  const reducer = model.reducer as unknown as (
    document: PHDocument,
    action: Action,
    dispatch: undefined,
    options: { protocolVersion: number },
  ) => PHDocument;
  const { protocolVersions, revision } = document.header;
  const protocolVersion = resolveBaseReducerVersion(protocolVersions) ?? 2;
  const context = {
    signer: { ...actionSignerIdentity(signer), signatures: [] },
  };
  try {
    let next = document;
    for (const action of actions)
      next = reducer(next, { ...action, context }, undefined, {
        protocolVersion,
      });
    if (rejectedActions(next, actions).length > 0) return undefined;
    return {
      ...next,
      header: { ...next.header, revision },
      operations: document.operations,
    };
  } catch {
    return undefined;
  }
};

/** Renames a record and its entry in the drive, on the server. */
export async function renameOnServer(
  base: string,
  driveId: string,
  id: string,
  name: string,
  client: GraphQLReactorClient = serverClient(base),
): Promise<void> {
  await client.execute(id, "main", [setName({ name })]);
  await client.execute(driveId, "main", [updateNode({ id, name })]);
}

/**
 * Listens to what changes on the server and hands it to the drive's live copy:
 * ids and revisions only, whatever the document. It connects again by itself;
 * `onUp` runs each time it is connected.
 */
export function startLiveFeed(
  base: string,
  live: LiveDrive,
  onUp: () => void,
): () => void {
  return hear(
    graphqlUrlOf(base),
    ({ type, documents, context }) => {
      void live.change({
        type,
        documents: documents.map(({ header }) => ({
          id: header.id,
          revision: header.revision,
        })),
        parentId: context?.parentId,
      });
    },
    onUp,
  );
}
