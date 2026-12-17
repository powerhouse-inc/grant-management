import type {
  IProcessorHostModule,
  ProcessorFactoryBuilder,
  ProcessorFilter,
} from "@powerhousedao/reactor-browser";
import type { PHDocumentHeader } from "document-model";
import { GrantsIndex } from "./processor.js";

/** The slug of the single Grant Management drive. */
export const CALLS_DRIVE_SLUG = "grant-management";

export const grantsIndexFactoryBuilder: ProcessorFactoryBuilder =
  (module: IProcessorHostModule) => async (driveHeader: PHDocumentHeader) => {
    // One copy only. The host calls this for every drive, and every drive's
    // processor would receive the documents of all drives. The one built for
    // the Grant Management drive sees company drives too.
    if (driveHeader.slug !== CALLS_DRIVE_SLUG) return [];

    // One namespace for all drives (see GrantsIndex.getNamespace).
    const namespace = GrantsIndex.getNamespace(driveHeader.id);

    const store =
      await module.relationalDb.createNamespace<GrantsIndex>(namespace);

    // An omitted field matches every value. Only `documentId` honours "*".
    // Scope "document" carries DELETE_DOCUMENT and PURGE_DOCUMENT.
    // Companies and applications decide what is ruled out. Evidence and
    // settings are here only so their undos are seen.
    const filter: ProcessorFilter = {
      branch: ["main"],
      documentId: ["*"],
      documentType: [
        "grant-management/call",
        "grant-management/source",
        "grant-management/company",
        "grant-management/application",
        "grant-management/evidence",
        "grant-management/settings",
      ],
      scope: ["global", "document"],
    };

    const processor = new GrantsIndex(namespace, filter, store, driveHeader.id);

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
