/**
 * How one reading sends a call's files to the model. A call's page can
 * bring fifteen documents (ADR 0028), and their text together can be a
 * million characters: more than a model reads well in one ask, and more
 * than its answer survives. So a reading asks in parts of at most
 * `READING_MOST` characters each, and at most `READING_PARTS_MOST` parts,
 * so a huge call can't spend without bound (ADR 0029, ADR 0030).
 *
 * The files go in an order that puts what is about the call first:
 *
 * 0. the files a person added and the call's own page;
 * 1. the call's own explanations, guidelines and call text, on its own site;
 * 2. the other documents on its site, such as forms and sheets;
 * 3. model contracts and templates on its site;
 * 4. to 6. documents from other sites: guides, then the rest, contracts last.
 *
 * Within each, the shorter file first. The pages are packed into the parts
 * in that order, so a long file can run on from one part into the next and
 * a part starts with its own page number. What doesn't fit in the last part
 * is left out, and the reading says so.
 */

/** The most characters of call files one ask sends: about 70,000 tokens. */
export const READING_MOST = 240_000;

/** The most asks of each kind one reading makes: 1.44 million characters in all. */
export const READING_PARTS_MOST = 6;

/** What each page costs besides its text: the marks around a block of material. */
const PAGE_MARKS = 100;

export type FileToRead = {
  id: string;
  name: string;
  url?: string | null;
  /** The text of each page, as the files processor kept it. */
  pages: string[];
};

/** Some of a file's pages in one part, from `firstPage` on. */
export type PartFile = FileToRead & {
  /** The number of the first page sent, counted from 1 in the whole file. */
  firstPage: number;
};

export type LeftOut = {
  fileId: string;
  /** How many of the file's first pages were read. 0 when none were. */
  pagesRead: number;
};

export type Plan = {
  /** What each ask sends, in reading order. Never empty parts. */
  parts: PartFile[][];
  /** The files not sent whole, in the call's order. */
  leftOut: LeftOut[];
};

const cost = (page: string) => page.length + PAGE_MARKS;

/** A web address's site, such as `northwind.example` for `https://www.northwind.example/a`. */
function siteOf(url: string | null | undefined): string | null {
  if (url == null) return null;
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

/** A web address without its fragment and trailing slash, to compare two. */
function sameAddress(
  a: string | null | undefined,
  b: string | null | undefined,
) {
  const plain = (url: string) =>
    url.trim().replace(/#.*$/, "").replace(/\/$/, "");
  return a != null && b != null && plain(a) === plain(b);
}

/**
 * Words in a file's name that say what it is, in the languages calls come
 * in. A word of five letters or more also matches as the start of a word,
 * so `pojasnil` finds "Pojasnila" and `pogodb` finds "pogodbe".
 */
const CONTRACT_WORDS = [
  "pogodb",
  "vzorec",
  "contract",
  "agreement",
  "vertrag",
  "muster",
  "sample",
  "convenzione",
  "contrato",
  "convention",
  "umowa",
  "ugovor",
  "smlouva",
  "zmluva",
];
const FORM_WORDS = [
  "obrazec",
  "obrazci",
  "obrazca",
  "form",
  "forms",
  "formular",
  "formulaire",
  "formulario",
  "modulo",
  "antrag",
  "template",
  "predloga",
  "financni",
  "budget",
];
const GUIDE_WORDS = [
  "pojasnil",
  "navodil",
  "razpis",
  "guide",
  "guidelines",
  "guidance",
  "explanat",
  "instruction",
  "faq",
  "call",
  "ausschreibung",
  "leitfaden",
  "richtlinie",
  "merkblatt",
  "bando",
  "avviso",
  "convocatoria",
  "appel",
  "cahier",
  "wytyczne",
  "upute",
  "smjernice",
  "pokyny",
  "vyzva",
];

/** The words of a file's name and of the last part of its address, without accents. */
function wordsOf(file: FileToRead): string[] {
  const last =
    file.url
      ?.replace(/[?#].*$/, "")
      .split("/")
      .at(-1) ?? "";
  return `${file.name} ${last}`
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

const says = (words: string[], cues: readonly string[]) =>
  words.some((word) =>
    cues.some(
      (cue) => word === cue || (cue.length >= 5 && word.startsWith(cue)),
    ),
  );

/** 0 for a guide to the call, 1 for anything else, 2 for a model contract. */
function kindOf(file: FileToRead): number {
  const words = wordsOf(file);
  if (says(words, CONTRACT_WORDS)) return 2;
  // A form named after the call, such as "call form", is still a form.
  if (says(words, FORM_WORDS)) return 1;
  return says(words, GUIDE_WORDS) ? 0 : 1;
}

/** The files in the order a reading sends them. */
function readingOrder(
  files: FileToRead[],
  callUrl: string | null | undefined,
): FileToRead[] {
  const ownSite =
    siteOf(callUrl) ?? siteOf(files.find((file) => file.url != null)?.url);
  const rankOf = (file: FileToRead) => {
    // A person added it, or it is the call's own page.
    if (file.url == null || sameAddress(file.url, callUrl)) return 0;
    const own = ownSite !== null && siteOf(file.url) === ownSite;
    return (own ? 1 : 4) + kindOf(file);
  };
  const sizeOf = (file: FileToRead) =>
    file.pages.reduce((sum, page) => sum + cost(page), 0);
  return files
    .map((file, index) => ({
      file,
      index,
      rank: rankOf(file),
      size: sizeOf(file),
    }))
    .toSorted((a, b) => a.rank - b.rank || a.size - b.size || a.index - b.index)
    .map(({ file }) => file);
}

/**
 * Which files of a call each ask of one reading sends, and which files no
 * ask sends whole.
 * @param callUrl the address of the call's own page, if it has one
 * @param limits the most characters per ask and the most asks, for tests
 */
export function planReading(
  files: FileToRead[],
  callUrl: string | null | undefined,
  limits: { most?: number; parts?: number } = {},
): Plan {
  const most = limits.most ?? READING_MOST;
  const partsMost = limits.parts ?? READING_PARTS_MOST;
  const parts: PartFile[][] = [[]];
  let left = most;
  for (const file of readingOrder(files, callUrl)) {
    for (const [index, page] of file.pages.entries()) {
      // A page longer than a whole part never fits, and the pages after it would leave a gap.
      if (cost(page) > most) break;
      if (cost(page) > left) {
        if (parts.length >= partsMost) break;
        parts.push([]);
        left = most;
      }
      const part = parts[parts.length - 1];
      const held = part.at(-1);
      if (held?.id === file.id) held.pages.push(page);
      else part.push({ ...file, firstPage: index + 1, pages: [page] });
      left -= cost(page);
    }
  }
  const sent = parts.filter((part) => part.length > 0);
  return {
    parts: sent,
    leftOut: leftOutAfter(
      files,
      sent,
      sent.map(() => true),
    ),
  };
}

/**
 * The files a reading didn't read whole, in the call's order, given which
 * of its parts were read. A file counts its first pages read in a row: a
 * file whose middle part wasn't read is read up to that part.
 */
export function leftOutAfter(
  files: FileToRead[],
  parts: PartFile[][],
  read: readonly boolean[],
): LeftOut[] {
  return files.flatMap((file) => {
    const pages = new Set<number>();
    parts.forEach((part, index) => {
      if (!read[index]) return;
      for (const each of part) {
        if (each.id !== file.id) continue;
        each.pages.forEach((_, n) => pages.add(each.firstPage + n));
      }
    });
    let pagesRead = 0;
    while (pages.has(pagesRead + 1)) pagesRead += 1;
    return pagesRead < file.pages.length
      ? [{ fileId: file.id, pagesRead }]
      : [];
  });
}
