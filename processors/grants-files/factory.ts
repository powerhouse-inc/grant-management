import type {
  IProcessorHostModule,
  ProcessorFactoryBuilder,
  ProcessorFilter,
} from "@powerhousedao/reactor-browser";
import type { PHDocumentHeader } from "document-model";
import { readFileText } from "../../editors/grant-management/kit/files/index.js";
import { GrantsFiles, type GrantsFilesPorts } from "./processor.js";

/** The slug of the drive that holds sources and calls. */
export const CALLS_DRIVE_SLUG = "grant-calls";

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
    // One copy only. The host calls this for every drive, and every drive's
    // processor would receive the documents of all drives, so each file
    // would be fetched once per drive. The one built for the Grant calls
    // drive sees the evidence of company drives too.
    if (driveHeader.slug !== CALLS_DRIVE_SLUG) return [];

    // One namespace for all drives (see GrantsFiles.getNamespace).
    const namespace = GrantsFiles.getNamespace(driveHeader.id);

    const store =
      await module.relationalDb.createNamespace<GrantsFiles>(namespace);

    // An omitted field matches every value. Only `documentId` honours "*".
    // Scope "document" carries DELETE_DOCUMENT and PURGE_DOCUMENT.
    const filter: ProcessorFilter = {
      branch: ["main"],
      documentId: ["*"],
      documentType: ["grant-management/call", "grant-management/evidence"],
      scope: ["global", "document"],
    };

    const processor = new GrantsFiles(namespace, filter, store, driveHeader.id);
    processor.ports = hostPorts(module);

    // Runs the migration. Nothing in the runtime calls this, so without it
    // the first write hits a database with no tables.
    await processor.initAndUpgrade();

    return [
      {
        processor,
        filter,
      },
    ];
  };
