/**
 * The public sources we know how to watch, offered as ready-made choices
 * when a person adds a source. Each has a trap worth knowing before its
 * calls are trusted; the words for it are in the strings file.
 */

export type SourceReader = "EU_PORTAL" | "WEB_PAGE" | "CORDIS";
export type SourceGives = "CALLS" | "WINNERS";

export type SourcePresetId =
  | "EU_PORTAL"
  | "NLNET"
  | "ARIS"
  | "INNOSUISSE_CALLS"
  | "INNOSUISSE_START_UP"
  | "MOZILLA"
  | "HORIZON_WINNERS";

export type SourcePreset = {
  id: SourcePresetId;
  /** The funder's own name, stored as the source's title. */
  title: string;
  url: string | null;
  /** Null for a source whose calls a person adds by hand. */
  reader: SourceReader | null;
  gives: SourceGives;
};

export const SOURCE_PRESETS: readonly SourcePreset[] = [
  {
    id: "EU_PORTAL",
    title: "EU Funding & Tenders",
    url: "https://api.tech.ec.europa.eu/search-api/prod/rest/search",
    reader: "EU_PORTAL",
    gives: "CALLS",
  },
  {
    id: "NLNET",
    title: "NLnet",
    url: "https://nlnet.nl/propose/",
    reader: "WEB_PAGE",
    gives: "CALLS",
  },
  {
    id: "ARIS",
    title: "ARIS, Slovenia",
    url: "https://www.aris-rs.si/sl/razpisi/",
    reader: "WEB_PAGE",
    gives: "CALLS",
  },
  {
    id: "INNOSUISSE_CALLS",
    title: "Innosuisse: calls for projects",
    url: "https://www.innosuisse.admin.ch/en/calls-for-projects-and-applications",
    reader: "WEB_PAGE",
    gives: "CALLS",
  },
  {
    id: "INNOSUISSE_START_UP",
    title: "Innosuisse: start-up innovation projects",
    url: "https://www.innosuisse.admin.ch/en/start-up-innovation-projects",
    reader: "WEB_PAGE",
    gives: "CALLS",
  },
  {
    id: "MOZILLA",
    title: "Mozilla",
    url: null,
    reader: null,
    gives: "CALLS",
  },
  {
    id: "HORIZON_WINNERS",
    title: "Horizon Europe winners (CORDIS)",
    url: "https://cordis.europa.eu/data/cordis-HORIZONprojects-csv.zip",
    reader: "CORDIS",
    gives: "WINNERS",
  },
];

export type SourceDraft = {
  title: string;
  url: string;
  reader: SourceReader | null;
  gives: SourceGives;
};

export type SourceDraftProblem =
  | "TITLE_MISSING"
  | "URL_INVALID"
  | "URL_MISSING"
  | "READER_GIVES_OTHER"
  | "WINNERS_NEED_READER";

/** An address a job could fetch: http or https, with a host. */
export function isWebAddress(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return (
      (url.protocol === "https:" || url.protocol === "http:") &&
      url.hostname.includes(".")
    );
  } catch {
    return false;
  }
}

/**
 * What stops a source from being saved, or null. A source with a reader
 * needs an address to read. The winners reader lists winners and the other
 * two list calls, so a mismatch would never be checked.
 */
export function sourceDraftProblem(
  draft: SourceDraft,
): SourceDraftProblem | null {
  if (!draft.title.trim()) return "TITLE_MISSING";
  const url = draft.url.trim();
  if (url && !isWebAddress(url)) return "URL_INVALID";
  if (draft.reader !== null && !url) return "URL_MISSING";
  if (draft.reader === "CORDIS" && draft.gives !== "WINNERS") {
    return "READER_GIVES_OTHER";
  }
  if (
    (draft.reader === "EU_PORTAL" || draft.reader === "WEB_PAGE") &&
    draft.gives !== "CALLS"
  ) {
    return "READER_GIVES_OTHER";
  }
  // The Results job reads every active winners source with the CORDIS
  // reader; one added by hand would be recorded unreadable every day.
  if (draft.reader === null && draft.gives === "WINNERS") {
    return "WINNERS_NEED_READER";
  }
  return null;
}

const addressKey = (url: string) =>
  url
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/+$/, "");

type Listed = { title: string | null; url: string | null };

/** A preset is on the list when a source has its address, or its title when it has no address. */
function isPreset(preset: SourcePreset, source: Listed): boolean {
  return preset.url !== null
    ? source.url !== null && addressKey(source.url) === addressKey(preset.url)
    : (source.title ?? "").trim().toLowerCase() === preset.title.toLowerCase();
}

/** The ready-made source a listed source is, so its trap stays in view after it is added. */
export function presetOf(
  source: Listed,
  presets: readonly SourcePreset[] = SOURCE_PRESETS,
): SourcePreset | undefined {
  return presets.find((preset) => isPreset(preset, source));
}

/** The ready-made sources not on the list yet. */
export function presetsNotAdded(
  presets: readonly SourcePreset[],
  sources: readonly Listed[],
): SourcePreset[] {
  return presets.filter(
    (preset) => !sources.some((source) => isPreset(preset, source)),
  );
}
