import { useAttachments } from "@powerhousedao/reactor-browser";
import { Download, FileText } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { unzipFiles } from "../kit/files/zip-files.js";
import { fill } from "../lib/application/text.js";
import { layoutDocx } from "../lib/docx-view.js";
import type { DocxLayout } from "../lib/docx-view.js";
import {
  isOldOffice,
  isZipFile,
  PREVIEW_MAX_BYTES,
  PREVIEW_MAX_TEXT,
  previewKind,
  previewType,
} from "../lib/file-preview.js";
import type { PreviewKind } from "../lib/file-preview.js";
import { Button, Dialog } from "../ui/components.js";
import { strings } from "../ui/strings.js";
import { ZoomableImage } from "../ui/ZoomableImage.js";
import { DocxView } from "./DocxView.js";

const t = strings.filePreview;

type Loaded =
  | { state: "LOADING" }
  | { state: "FAILED"; reason: string }
  | { state: "TOO_LARGE" }
  | { state: "READY"; shown: Shown };

/** A file ready to show: its text, layout, problem, or address of its bytes. */
type Shown = { kind: PreviewKind; name: string } & (
  | {
      text: string;
      url?: never;
      zip?: never;
      layout?: never;
      pictureUrls?: never;
      problem?: never;
    }
  | {
      url: string;
      text?: never;
      zip?: never;
      layout?: never;
      pictureUrls?: never;
      problem?: never;
    }
  | {
      zip: Blob;
      text?: never;
      url?: never;
      layout?: never;
      pictureUrls?: never;
      problem?: never;
    }
  | {
      layout: DocxLayout;
      pictureUrls: Record<string, string>;
      text?: never;
      url?: never;
      zip?: never;
      problem?: never;
    }
  | {
      problem: string;
      text?: never;
      url?: never;
      zip?: never;
      layout?: never;
      pictureUrls?: never;
    }
);

function shownText(text: string): string {
  return text.length > PREVIEW_MAX_TEXT
    ? `${text.slice(0, PREVIEW_MAX_TEXT)}\n…`
    : text;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Turns bytes into something to show. An address is made here, where the
 * bytes arrive, and `made` keeps it so its owner revokes it on close.
 */
async function toShown(
  blob: Blob,
  kind: PreviewKind,
  name: string,
  mimeType: string | null | undefined,
  made: string[],
): Promise<Shown | null> {
  if (kind === "TEXT")
    return { kind, name, text: shownText(await blob.text()) };
  if (kind === "ZIP") return { kind, name, zip: blob };
  if (kind === "DOCX") {
    try {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      if (isOldOffice(bytes)) return { kind, name, problem: t.oldWord };
      const laidOut = layoutDocx(bytes);
      if (laidOut.layout === null)
        return { kind, name, problem: laidOut.problem || t.notShown };
      const pictureUrls: Record<string, string> = {};
      for (const [key, picture] of Object.entries(laidOut.layout.pictures)) {
        const url = URL.createObjectURL(
          new Blob([picture.bytes as BlobPart], { type: picture.type }),
        );
        made.push(url);
        pictureUrls[key] = url;
      }
      return { kind, name, layout: laidOut.layout, pictureUrls };
    } catch (error) {
      return { kind, name, problem: errorText(error) || t.notShown };
    }
  }
  if (kind !== "PDF" && kind !== "IMAGE" && kind !== "PAGE") return null;
  // The blob is retyped, so the browser shows it as this kind and nothing else.
  const url = URL.createObjectURL(
    new Blob([blob], { type: previewType(kind, name, mimeType) }),
  );
  made.push(url);
  return { kind, name, url };
}

/**
 * Shows a file the server keeps, inside the app: a PDF or an image as it is,
 * a saved web page in a sandbox with its scripts off, a Word file as pages,
 * text, Markdown, CSV or JSON as plain text, and a ZIP as the list of its
 * files, each shown the same way. Anything else is offered for download.
 */
export function FilePreviewDialog({
  documentId,
  fileRef,
  name,
  mimeType,
  onDownload,
  onClose,
}: {
  /** The document whose operation carries the file, which the server checks the read against. */
  documentId: string;
  fileRef: string;
  name: string;
  mimeType?: string | null;
  onDownload: () => void;
  onClose: () => void;
}) {
  const attachments = useAttachments();
  const kind = previewKind(name, mimeType);
  const [loaded, setLoaded] = useState<Loaded>({ state: "LOADING" });

  useEffect(() => {
    if (kind === "NONE" || !attachments) return;
    // An object, so the checker knows the clean-up below may change it.
    const run = { live: true, made: [] as string[] };
    const alive = () => run.live;
    void (async () => {
      try {
        const { blob, header } = await attachments.downloadBlob({
          documentId,
          ref: fileRef as `attachment://v${number}:${string}`,
        });
        if (!alive()) return;
        if (header.sizeBytes > PREVIEW_MAX_BYTES) {
          setLoaded({ state: "TOO_LARGE" });
          return;
        }
        const shown = await toShown(blob, kind, name, mimeType, run.made);
        if (alive() && shown) setLoaded({ state: "READY", shown });
      } catch (error) {
        if (alive()) {
          setLoaded({
            state: "FAILED",
            reason: error instanceof Error ? error.message : String(error),
          });
        }
      }
    })();
    return () => {
      run.live = false;
      for (const url of run.made) URL.revokeObjectURL(url);
    };
  }, [attachments, documentId, fileRef, kind, name, mimeType]);

  return (
    <Dialog
      title={fill(t.title, { name })}
      close={onClose}
      wide
      closeOnOutsideClick
    >
      <div className="gm-preview">
        {kind === "NONE" ? (
          <p className="gm-note">{t.notShown}</p>
        ) : loaded.state === "LOADING" ? (
          <p className="gm-note" role="status">
            {t.loading}
          </p>
        ) : loaded.state === "FAILED" ? (
          <p className="gm-note" role="alert">
            {fill(t.failed, { reason: loaded.reason })}
          </p>
        ) : loaded.state === "TOO_LARGE" ? (
          <p className="gm-note">{t.tooLarge}</p>
        ) : loaded.shown.zip ? (
          <ZipView blob={loaded.shown.zip} />
        ) : (
          <FileView shown={loaded.shown} />
        )}
        <div className="gm-actions">
          <Button onClick={onDownload}>
            <Download size={15} aria-hidden />
            {t.download}
          </Button>
          <Button kind="primary" onClick={onClose}>
            {strings.common.close}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

/** One file, shown as its kind. */
function FileView({ shown }: { shown: Shown }) {
  if (shown.problem !== undefined) {
    return (
      <p className="gm-note" role="alert">
        {shown.problem}
      </p>
    );
  }
  if (shown.text !== undefined) {
    return <pre className="gm-preview__text">{shown.text}</pre>;
  }
  if (shown.layout !== undefined) {
    return <DocxView layout={shown.layout} pictureUrls={shown.pictureUrls} />;
  }
  if (shown.url === undefined) return <p className="gm-note">{t.notShown}</p>;
  if (shown.kind === "IMAGE") {
    return <ZoomableImage url={shown.url} label={shown.name} />;
  }
  if (shown.kind === "PAGE") {
    return (
      <>
        <p className="gm-note">{t.pageNote}</p>
        {/* No allow-scripts and no allow-same-origin: the page runs nothing and reaches nothing. */}
        <iframe
          className="gm-preview__frame"
          title={shown.name}
          src={shown.url}
          sandbox=""
          referrerPolicy="no-referrer"
        />
      </>
    );
  }
  return (
    <iframe className="gm-preview__frame" title={shown.name} src={shown.url} />
  );
}

type ZipEntryView = { path: string; bytes: Uint8Array };

/** A ZIP as the list of its files; the chosen one is shown beside it. */
function ZipView({ blob }: { blob: Blob }) {
  const [entries, setEntries] = useState<
    ZipEntryView[] | { problem: string } | null
  >(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [shown, setShown] = useState<Shown | null>(null);
  // Every address made for an entry, revoked when the preview closes.
  const made = useRef<string[]>([]);
  const choice = useRef(0);

  useEffect(() => {
    const urls = made.current;
    return () => {
      for (const url of urls) URL.revokeObjectURL(url);
    };
  }, []);

  const choose = (entry: ZipEntryView) => {
    const kind = previewKind(entry.path, null);
    const asked = ++choice.current;
    setChosen(entry.path);
    setShown(null);
    if (kind === "NONE" || kind === "ZIP") return;
    void toShown(
      new Blob([entry.bytes as BlobPart]),
      kind,
      entry.path,
      null,
      made.current,
    ).then(
      (next) => {
        if (asked === choice.current) setShown(next);
      },
      (error: unknown) => {
        if (asked !== choice.current) return;
        setShown({
          kind,
          name: entry.path,
          problem: errorText(error) || t.notShown,
        });
      },
    );
  };

  useEffect(() => {
    const run = { live: true };
    void blob.arrayBuffer().then((buffer) => {
      if (!run.live) return;
      // The kit's unzip keeps its limits on size and count, here as on the server.
      const unzipped = unzipFiles(new Uint8Array(buffer), isZipFile);
      if (unzipped.problem !== null) {
        setEntries({ problem: unzipped.problem });
        return;
      }
      const files = unzipped.files
        .map((file) => ({ path: file.path, bytes: file.bytes }))
        .sort((a, b) => a.path.localeCompare(b.path));
      setEntries(files);
      const first = files.find(
        (file) => !["NONE", "ZIP"].includes(previewKind(file.path, null)),
      );
      if (first) choose(first);
    });
    return () => {
      run.live = false;
    };
    // `choose` only writes state and refs, so the blob alone decides this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blob]);

  if (entries === null) {
    return (
      <p className="gm-note" role="status">
        {t.loading}
      </p>
    );
  }
  if ("problem" in entries) return <p className="gm-note">{entries.problem}</p>;
  if (entries.length === 0) return <p className="gm-note">{t.zipEmpty}</p>;

  const chosenKind = chosen === null ? "NONE" : previewKind(chosen, null);
  return (
    <div className="gm-zip">
      <nav className="gm-zip__list" aria-label={t.zipFiles}>
        <span className="gm-note">{t.zipFiles}</span>
        {entries.map((entry) => (
          <button
            key={entry.path}
            type="button"
            className="gm-zip__entry"
            aria-current={entry.path === chosen || undefined}
            onClick={() => choose(entry)}
          >
            <FileText size={15} aria-hidden />
            <span>{entry.path}</span>
          </button>
        ))}
      </nav>
      <div className="gm-zip__view">
        {chosen === null ? (
          <p className="gm-note">{t.zipPick}</p>
        ) : chosenKind === "ZIP" ? (
          <p className="gm-note">{t.zipNested}</p>
        ) : chosenKind === "NONE" ? (
          <p className="gm-note">{t.notShown}</p>
        ) : shown === null ? (
          <p className="gm-note" role="status">
            {t.loading}
          </p>
        ) : (
          <FileView key={chosen} shown={shown} />
        )}
      </div>
    </div>
  );
}
