/**
 * The documents and writer ports, on the reactor client a workflow step is
 * given. Every call acts as the run's user. The writer is used by
 * `write.ts` alone.
 */
import type {
  ReactorClient,
  ReactorReadClient,
} from "@powerhousedao/pieces-framework";
import type { Doc, DocumentsPort, Drive, WriterPort } from "../ports.js";

const DRIVE_TYPE = "powerhouse/document-drive";

/** As much of a stored document as the ports need. The global state is its own scope beside the base ones. */
type Stored = {
  header: {
    id: string;
    documentType: string;
    name: string;
    slug: string;
    meta?: { preferredEditor?: string | null } | null;
  };
  state: object;
};

type Page<T> = { results: T[]; next?: () => Promise<Page<T>> };

async function everyPage<T>(first: Page<T>): Promise<T[]> {
  const all = [...first.results];
  let page = first;
  while (page.next !== undefined) {
    page = await page.next();
    all.push(...page.results);
  }
  return all;
}

const toDoc = ({ header, state }: Stored): Doc => ({
  id: header.id,
  type: header.documentType,
  name: header.name,
  state: "global" in state ? state.global : undefined,
});

export function documentsPort(reactor: ReactorReadClient): DocumentsPort {
  return {
    // A search by id answers with nothing for a missing document, where `get` throws.
    async get(id) {
      const found: Stored[] = await everyPage(
        await reactor.find({ ids: [id] }),
      );
      const first = found.at(0);
      return first === undefined ? null : toDoc(first);
    },
    async find({ type, driveId }) {
      const found: Stored[] = await everyPage(
        await reactor.find(
          driveId === undefined ? { type } : { type, parentId: driveId },
        ),
      );
      return found.map(toDoc);
    },
    async drives() {
      const found: Stored[] = await everyPage(
        await reactor.find({ type: DRIVE_TYPE }),
      );
      return found.map(({ header }): Drive => ({
        id: header.id,
        slug: header.slug,
        name: header.name,
        preferredEditor: header.meta?.preferredEditor ?? null,
      }));
    },
    async driveOf(documentId) {
      const parents: Stored[] = await everyPage(
        await reactor.getIncomingRelationships(documentId, "child"),
      );
      return (
        parents.find((parent) => parent.header.documentType === DRIVE_TYPE)
          ?.header.id ?? null
      );
    },
  };
}

export function writerPort(reactor: ReactorClient): WriterPort {
  return {
    async execute(documentId, actions) {
      const handle = await reactor.write.execute(documentId, "main", actions);
      const receipt = await handle.readable;
      const typeOf = new Map(actions.map((action) => [action.id, action.type]));
      // A reducer's refusal doesn't fail the job. It shows only here.
      return (receipt.job.result?.actions ?? []).flatMap((outcome) =>
        outcome.kind === "applied"
          ? []
          : [
              {
                type: typeOf.get(outcome.actionId) ?? "UNKNOWN",
                message:
                  outcome.kind === "denied" ? outcome.reason : outcome.message,
              },
            ],
      );
    },
    async create(type, driveId, name) {
      const document = await reactor.newDocument(type, { name });
      const handle = await reactor.write.drives.addFile(driveId, document);
      await handle.readable;
      return handle.documentId;
    },
    async remove(documentId) {
      const handle = await reactor.write.deleteDocument(documentId);
      await handle.readable;
    },
  };
}
