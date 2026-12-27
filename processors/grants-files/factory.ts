import type {
  IProcessorHostModule,
  ProcessorFactoryBuilder,
  ProcessorFilter,
} from "@powerhousedao/reactor-browser";
import type { PHDocumentHeader } from "document-model";
import { isGrantsDrive } from "../../editors/grant-management/kit/drive/grants-drive.js";
import { readFileText } from "../../editors/grant-management/kit/files/index.js";
import {
  CALL_TYPE,
  DRIVE_TYPE,
  EVIDENCE_TYPE,
  GrantsFiles,
  type DriveReads,
  type GrantsFilesPorts,
} from "./processor.js";

/** Which drives hold a document: the sources of its `child` relationships. */
export function hostDrives(
  module: Pick<IProcessorHostModule, "read">,
): DriveReads {
  return {
    holdersOf: async (documentId) => {
      const holders: string[] = [];
      let page = await module.read.getIncomingRelationshipEdges(
        documentId,
        "child",
      );
      for (;;) {
        holders.push(...page.results.map((edge) => edge.sourceId));
        if (page.next === undefined) return holders;
        page = await page.next();
      }
    },
  };
}

/** The host's network, attachment store and write path, as the work needs them. */
export function hostPorts(
  module: Pick<IProcessorHostModule, "attachments" | "dispatch">,
): GrantsFilesPorts {
  return {
    fetch: (url, init) => fetch(url, init),
    lookup: async (host) => {
      // Loaded when first used, so nothing outside the server pulls it in.
      const { lookup } = await import("node:dns/promises");
      const found = await lookup(host, { all: true });
      return found.map((each) => each.address);
    },
    storeAttachment: async ({ documentId, bytes, name, mimeType }) => {
      const type = mimeType ?? "application/octet-stream";
      const stored = await module.attachments.upload({
        file: new Blob([bytes as Uint8Array<ArrayBuffer>], { type }),
        fileName: name,
        mimeType: type,
        documentId,
      });
      return stored.ref;
    },
    readAttachment: async ({ documentId, ref }) => {
      const { blob } = await module.attachments.downloadBlob({
        documentId,
        ref: ref as `attachment://v1:${string}`,
      });
      return {
        bytes: new Uint8Array(await blob.arrayBuffer()),
        mimeType: blob.type === "" ? null : blob.type,
      };
    },
    dispatch: async (documentId, actions) => {
      await module.dispatch.execute(documentId, "main", actions);
    },
    readFileText,
    now: () => new Date().toISOString(),
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  };
}

export const grantsFilesFactoryBuilder: ProcessorFactoryBuilder =
  (module: IProcessorHostModule) => async (driveHeader: PHDocumentHeader) => {
    // One for every Grant Management drive, known by its preferred editor
    // (ADR 0023). Any other drive gets none. Each acts only for the
    // documents its own drive holds, so a file is fetched once.
    if (!isGrantsDrive(driveHeader)) return [];

    // This drive's own namespace (see GrantsFiles.getNamespace).
    const namespace = GrantsFiles.getNamespace(driveHeader.id);

    const store =
      await module.relationalDb.createNamespace<GrantsFiles>(namespace);

    // An omitted field matches every value. Only `documentId` honours "*".
    // Scope "document" carries DELETE_DOCUMENT and PURGE_DOCUMENT, and the
    // `child` relationships. Drives are here for the operations that add a
    // document to this drive, so a document that waited for it is handled.
    const filter: ProcessorFilter = {
      branch: ["main"],
      documentId: ["*"],
      documentType: [CALL_TYPE, EVIDENCE_TYPE, DRIVE_TYPE],
      scope: ["global", "document"],
    };

    const processor = new GrantsFiles(namespace, filter, store, driveHeader.id);
    processor.ports = hostPorts(module);
    processor.drives = hostDrives(module);
    processor.reads = module.read;

    // Runs the migration. Nothing in the runtime calls this, so without it
    // the first write hits a database with no tables.
    await processor.initAndUpgrade();
    await processor.begin();
    // From here on the host keeps what happens for it.
    void processor.catchUp();

    return [
      {
        processor,
        filter,
        id: "grants-files",
        // What came before is found in the documents, not in the log.
        startFrom: "current",
      },
    ];
  };
