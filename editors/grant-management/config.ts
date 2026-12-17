import type { PHAppConfig } from "@powerhousedao/reactor-browser";

export const editorConfig: PHAppConfig = {
  isDragAndDropEnabled: false,
  allowedDocumentTypes: [
    "grant-management/settings",
    "grant-management/company",
    "grant-management/evidence",
    "grant-management/application",
    "grant-management/call",
    "grant-management/source",
  ],
};
