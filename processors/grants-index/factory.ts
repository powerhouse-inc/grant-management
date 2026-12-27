import type {
  IProcessorHostModule,
  ProcessorFactoryBuilder,
  ProcessorFilter,
} from "@powerhousedao/reactor-browser";
import type { PHDocumentHeader } from "document-model";
import { isGrantsDrive } from "../../editors/grant-management/kit/drive/grants-drive.js";
import { GrantsIndex } from "./processor.js";

export const grantsIndexFactoryBuilder: ProcessorFactoryBuilder =
  (module: IProcessorHostModule) => async (driveHeader: PHDocumentHeader) => {
    // One for every Grant Management drive, known by its preferred editor
    // (ADR 0023). Any other drive gets none.
    if (!isGrantsDrive(driveHeader)) return [];

    // This drive's own namespace (see GrantsIndex.getNamespace).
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
    processor.reads = module.read;
    await processor.begin();
    // From here on the host keeps what happens for it.
    void processor.catchUp();

    return [
      {
        processor,
        filter,
        id: "grants-index",
        // What came before is found in the documents, not in the log.
        startFrom: "current",
      },
    ];
  };
