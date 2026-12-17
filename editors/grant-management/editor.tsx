/**
 * The Grant Management drive app root. Renders an open document's editor when
 * `children` is provided, and otherwise the Grant Management shell with its
 * screens. The layout rules are in `design-system/screens.css`.
 */
import { DefaultEditorLoader } from "@powerhousedao/design-system/connect";
import {
  useSelectedDriveId,
  useSetPHAppConfig,
} from "@powerhousedao/reactor-browser";
import type { EditorProps } from "document-model";
import { Suspense } from "react";
import { GrantManagementApp } from "./components/GrantManagementApp.js";
import { editorConfig } from "./config.js";
import { strings } from "./ui/strings.js";

/** Editor component for the Grant Management drive app */
export default function Editor({ document, children }: EditorProps) {
  useSetPHAppConfig(editorConfig);
  const selectedDriveId = useSelectedDriveId();
  const driveId = document?.header.id ?? selectedDriveId;

  return (
    <div className="grant-management">
      {children ??
        (driveId ? (
          <Suspense
            fallback={<DefaultEditorLoader message={strings.common.loading} />}
          >
            <GrantManagementApp driveId={driveId} />
          </Suspense>
        ) : (
          <DefaultEditorLoader message={strings.common.loading} />
        ))}
    </div>
  );
}
