import { useEditorFileDrop } from "@powerhousedao/reactor-browser";
import { Upload, X } from "lucide-react";
import { useRef, useState } from "react";
import { acceptsFile, Button } from "./components.js";
import { strings } from "./strings.js";

function sizeOf(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Where a person drops or chooses files. It takes files dropped on it or
 * chosen with the button, lists them, and shows each one's upload progress
 * (0 to 100) when given. Connect's own drop zone leaves drops on it alone.
 */
export function FileDrop({
  accept,
  multiple = false,
  files,
  onFiles,
  disabled = false,
  progress,
}: {
  /** File kinds with the dot, comma-separated, as an input's `accept`. */
  accept: string;
  multiple?: boolean;
  files: File[];
  onFiles: (files: File[]) => void;
  disabled?: boolean;
  /** Upload progress by file name, 0 to 100. */
  progress?: Record<string, number>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [leftOut, setLeftOut] = useState<string[]>([]);
  const t = strings.fileDrop;

  const take = (chosen: File[]) => {
    if (disabled || chosen.length === 0) return;
    const fits = chosen.filter((file) => acceptsFile(accept, file.name));
    setLeftOut(
      chosen
        .filter((file) => !acceptsFile(accept, file.name))
        .map((file) => file.name),
    );
    if (fits.length === 0) return;
    if (!multiple) {
      onFiles(fits.slice(0, 1));
      return;
    }
    const same = (a: File, b: File) => a.name === b.name && a.size === b.size;
    onFiles([
      ...files,
      ...fits.filter((file) => !files.some((had) => same(had, file))),
    ]);
  };

  // No `accept` here: a file of another kind is reported, not silently dropped.
  const { dragProps, isDragOver } = useEditorFileDrop({ onFiles: take });

  return (
    <div className="gm-file-drop" data-disabled={disabled || undefined}>
      <div
        {...dragProps}
        className="gm-file-drop__zone"
        data-over={isDragOver || undefined}
      >
        <Upload size={20} aria-hidden="true" />
        <span>
          {isDragOver ? t.dropNow : multiple ? t.drop : t.dropOne}
          {!isDragOver && (
            <>
              {" "}
              {t.or}{" "}
              <button
                type="button"
                className="gm-link-button"
                disabled={disabled}
                onClick={() => input.current?.click()}
              >
                {multiple ? t.choose : t.chooseOne}
              </button>
            </>
          )}
        </span>
        <input
          ref={input}
          type="file"
          hidden
          multiple={multiple}
          accept={accept}
          disabled={disabled}
          onChange={(event) => {
            take(Array.from(event.target.files ?? []));
            event.target.value = "";
          }}
        />
      </div>
      {leftOut.length > 0 && (
        <p className="gm-note" role="status">
          {strings.fileDrop.notAccepted.replace("{names}", leftOut.join(", "))}
        </p>
      )}
      {files.length > 0 && (
        <ul className="gm-file-drop__list" aria-label={t.chosen}>
          {files.map((file) => {
            const done = progress?.[file.name];
            return (
              <li key={`${file.name}-${file.size}`}>
                <span className="gm-file-drop__name">{file.name}</span>
                <span className="gm-note">{sizeOf(file.size)}</span>
                {done !== undefined ? (
                  <progress max={100} value={done} aria-label={file.name} />
                ) : (
                  <Button
                    kind="quiet"
                    iconOnly
                    disabled={disabled}
                    aria-label={t.remove.replace("{name}", file.name)}
                    onClick={() => onFiles(files.filter((had) => had !== file))}
                  >
                    <X size={16} aria-hidden="true" />
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
