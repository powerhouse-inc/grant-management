/** How a stored file is shown in the app, from its type or, failing that, its name. */
export type PreviewKind =
  "PDF" | "IMAGE" | "PAGE" | "DOCX" | "TEXT" | "ZIP" | "NONE";

const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const DOTX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.template";
const DOC_MIME = "application/msword";

/** How an old Word or Office file begins. It can't be shown, only downloaded. */
const OLD_OFFICE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

export function isOldOffice(bytes: Uint8Array): boolean {
  return OLD_OFFICE.every((byte, at) => bytes[at] === byte);
}

/** Files larger than this are offered for download only. */
export const PREVIEW_MAX_BYTES = 40 * 1024 * 1024;
/** Text beyond this is cut, so a huge CSV doesn't stall the page. */
export const PREVIEW_MAX_TEXT = 400_000;

const BY_EXTENSION: Record<string, PreviewKind> = {
  pdf: "PDF",
  png: "IMAGE",
  jpg: "IMAGE",
  jpeg: "IMAGE",
  gif: "IMAGE",
  webp: "IMAGE",
  html: "PAGE",
  htm: "PAGE",
  docx: "DOCX",
  dotx: "DOCX",
  // Many `.doc` downloads are a DOCX inside. An old one says so when opened.
  doc: "DOCX",
  dot: "DOCX",
  txt: "TEXT",
  text: "TEXT",
  md: "TEXT",
  markdown: "TEXT",
  csv: "TEXT",
  tsv: "TEXT",
  json: "TEXT",
  zip: "ZIP",
};

/** Entries of a ZIP that are a person's files, not folders or what an operating system adds. */
export function isZipFile(path: string): boolean {
  if (path.endsWith("/")) return false;
  return !path
    .split(/[\\/]/)
    .some(
      (part) => part.startsWith(".") || /^(__MACOSX|Thumbs\.db)$/i.test(part),
    );
}

export function previewKind(
  name: string,
  mimeType: string | null | undefined,
): PreviewKind {
  const type = (mimeType ?? "").toLowerCase().split(";")[0].trim();
  if (type === "application/pdf") return "PDF";
  // SVG can carry scripts: it is never shown inline.
  if (type.startsWith("image/") && type !== "image/svg+xml") return "IMAGE";
  if (type === "text/html" || type === "application/xhtml+xml") return "PAGE";
  if (type === DOCX_MIME || type === DOTX_MIME || type === DOC_MIME)
    return "DOCX";
  if (type.startsWith("text/") || type === "application/json") return "TEXT";
  if (type === "application/zip" || type === "application/x-zip-compressed")
    return "ZIP";
  const extension = name.toLowerCase().split(".").at(-1) ?? "";
  return BY_EXTENSION[extension] ?? "NONE";
}

/** The type a preview's blob is given, so the browser shows it and runs nothing. */
const IMAGE_TYPES: Partial<Record<string, string>> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
};

/**
 * The type a preview's blob is given, so the browser shows it as this kind
 * and nothing else. An image keeps its own type, from its name or the stored
 * one, because a browser won't draw an image typed as plain bytes.
 */
export function previewType(
  kind: PreviewKind,
  name = "",
  mimeType?: string | null,
): string {
  switch (kind) {
    case "IMAGE": {
      const stored = mimeType?.split(";")[0]?.trim().toLowerCase() ?? "";
      if (stored.startsWith("image/") && stored !== "image/svg+xml")
        return stored;
      const extension = name.split(".").pop()?.toLowerCase() ?? "";
      return IMAGE_TYPES[extension] ?? "application/octet-stream";
    }
    case "PDF":
      return "application/pdf";
    case "PAGE":
      return "text/html";
    case "DOCX":
      return DOCX_MIME;
    case "TEXT":
      return "text/plain";
    default:
      return "application/octet-stream";
  }
}
