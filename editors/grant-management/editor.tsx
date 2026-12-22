/**
 * The Grant Management drive app root. Renders an open document's editor when
 * `children` is provided, and otherwise the Grant Management shell with its
 * screens. The layout rules are in `design-system/screens.css`.
 */
import { DefaultEditorLoader } from "@powerhousedao/design-system/connect";
import { useSetPHAppConfig } from "@powerhousedao/reactor-browser";
import type { EditorProps } from "document-model";
import { Suspense, useEffect } from "react";
import { AccessGate } from "./components/access/AccessGate.js";
import { DriveDataProvider } from "./components/data/driveData.js";
import { GrantManagementApp } from "./components/GrantManagementApp.js";
import { editorConfig } from "./config.js";
import { startDriveAppInstall } from "./lib/drive-app-install.js";
import { strings } from "./ui/strings.js";

/** Editor component for the Grant Management drive app */
export default function Editor({ document, children }: EditorProps) {
  useSetPHAppConfig(editorConfig);
  // The browser installs this app under its own name and icon, not as Connect.
  useEffect(() => startDriveAppInstall(), []);
  if (!document) return null;
  const driveId = document.header.id;

  return (
    <div className="grant-management">
      <AccessGate driveId={driveId}>
        <DriveDataProvider driveId={driveId}>
          <Suspense
            fallback={<DefaultEditorLoader message={strings.drive.loading} />}
          >
            {children ?? <GrantManagementApp driveId={driveId} />}
          </Suspense>
        </DriveDataProvider>
      </AccessGate>
    </div>
  );
}
