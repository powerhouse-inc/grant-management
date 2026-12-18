/**
 * The reader of CORDIS, the European Commission's public list of funded
 * Horizon projects. The source is one zip that holds semicolon-separated
 * tables. Two of them are read: `project.csv`, one line for each funded
 * project, and `organization.csv`, one line for each participant.
 *
 * The column names below match the real download of 4 December 2026
 * (24,628 projects, each with its amount, year and coordinator). A table
 * without the columns it needs is reported as unreadable, so a changed format
 * shows as a failed source and never as an empty list of winners.
 */
import { unzipFiles } from "../../../../editors/grant-management/kit/files/zip-files.js";
import type { Problem } from "./found.js";

/** The source's address, as the Commission publishes it. */
export const CORDIS_URL =
  "https://cordis.europa.eu/data/cordis-HORIZONprojects-csv.zip";
export const CORDIS_FUNDER = "European Commission";

/** One funded project, with the organisation that leads it. */
export type WonProject = {
  id: string;
  acronym: string | null;
  title: string | null;
  /** The topic the project answered, which is the call's own id at the funder. */
  topic: string | null;
  programme: string | null;
  year: number | null;
  /** What the funder pays for the whole project. */
  amount: number | null;
  coordinator: string | null;
  url: string;
};

/** One organisation in a funded project. */
export type Participant = {
  projectId: string;
  name: string;
  /** The participant code the Commission gives an organisation. */
  code: string | null;
  taxNumber: string | null;
  /** What the funder pays this organisation. */
  amount: number | null;
};

export type Winners =
  | { ok: true; projects: WonProject[]; participants: Participant[] }
  | { ok: false; problem: Problem; why: string };

/** The rows of a separated table. A quoted cell may hold the separator, a line break, and doubled quotes. */
export function* rowsOf(text: string, separator = ";"): Generator<string[]> {
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const end = () => {
    row.push(cell);
    cell = "";
  };
  // Some tables start with a byte order mark.
  for (let at = text.charCodeAt(0) === 0xfeff ? 1 : 0; at < text.length; at++) {
    const char = text[at];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[at + 1] === '"') {
        cell += '"';
        at++;
      } else quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === separator) end();
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[at + 1] === "\n") at++;
      end();
      if (row.length > 1 || row[0] !== "") yield row;
      row = [];
    } else cell += char;
  }
  if (cell !== "" || row.length > 0) {
    end();
    yield row;
  }
}

/** Reads a table by its column names. Null when a needed column is missing. */
function* table<const Name extends string>(
  text: string,
  needed: readonly Name[],
  optional: readonly string[] = [],
): Generator<Record<string, string> | null> {
  const rows = rowsOf(text);
  const head = rows.next();
  const names = head.done ? [] : head.value.map((name) => name.trim());
  if (needed.some((name) => !names.includes(name))) {
    yield null;
    return;
  }
  const columns = [...needed, ...optional].flatMap((name) => {
    const index = names.indexOf(name);
    return index === -1 ? [] : [[name, index] as const];
  });
  for (const row of rows) {
    yield Object.fromEntries(
      columns.map(([name, index]) => [name, (row[index] ?? "").trim()]),
    );
  }
}

const orNull = (value: string | undefined) =>
  value === undefined || value === "" ? null : value;

/** An amount as the tables write it: with a dot or a comma before the cents. */
export function amountOf(value: string | undefined): number | null {
  const text = (value ?? "").replace(/\s/g, "");
  if (text === "") return null;
  const number = Number(
    text.includes(",") && !text.includes(".") ? text.replace(",", ".") : text,
  );
  return Number.isFinite(number) ? number : null;
}

const yearOf = (...days: (string | undefined)[]) => {
  const year = Number(/\d{4}/.exec(days.find((day) => day) ?? "")?.[0]);
  return Number.isInteger(year) ? year : null;
};

const PROJECTS = /(^|\/)project\.csv$/i;
const ORGANIZATIONS = /(^|\/)organization\.csv$/i;

/**
 * The winners in a CORDIS zip.
 * @param topics the topics, in lower case, whose every participant is wanted. Of other projects only the lead is kept, so the list stays small.
 */
export function readCordis(
  zip: Uint8Array,
  topics: ReadonlySet<string>,
): Winners {
  const unreadable = (why: string) =>
    ({ ok: false, problem: "UNREADABLE", why }) as const;
  const unpacked = unzipFiles(
    zip,
    (path) => PROJECTS.test(path) || ORGANIZATIONS.test(path),
  );
  if (unpacked.problem !== null) return unreadable(unpacked.problem);
  const textOf = (name: RegExp) => {
    const file = unpacked.files.find((each) => name.test(each.path));
    return file === undefined ? null : new TextDecoder().decode(file.bytes);
  };
  const projectsText = textOf(PROJECTS);
  const organizationsText = textOf(ORGANIZATIONS);
  if (projectsText === null || organizationsText === null) {
    return unreadable("The zip doesn't hold project.csv and organization.csv.");
  }

  const projects = new Map<string, WonProject>();
  const wanted = new Set<string>();
  for (const row of table(
    projectsText,
    ["id", "title"],
    [
      "acronym",
      "topics",
      "frameworkProgramme",
      "masterCall",
      "startDate",
      "ecSignatureDate",
      "ecMaxContribution",
    ],
  )) {
    if (row === null) return unreadable("project.csv lacks its columns.");
    if (row.id === "") continue;
    const topic = orNull(row.topics);
    projects.set(row.id, {
      id: row.id,
      acronym: orNull(row.acronym),
      title: orNull(row.title),
      topic,
      programme: orNull(row.masterCall) ?? orNull(row.frameworkProgramme),
      year: yearOf(row.startDate, row.ecSignatureDate),
      amount: amountOf(row.ecMaxContribution),
      coordinator: null,
      url: `https://cordis.europa.eu/project/id/${encodeURIComponent(row.id)}`,
    });
    if (topic !== null && topics.has(topic.toLowerCase())) wanted.add(row.id);
  }
  if (projects.size === 0) {
    return {
      ok: false,
      problem: "EMPTY",
      why: "project.csv lists no project.",
    };
  }

  const participants: Participant[] = [];
  for (const row of table(
    organizationsText,
    ["projectID", "name"],
    ["organisationID", "vatNumber", "role", "ecContribution"],
  )) {
    if (row === null) return unreadable("organization.csv lacks its columns.");
    const project = projects.get(row.projectID);
    if (project === undefined || row.name === "") continue;
    if (row.role.toLowerCase() === "coordinator")
      project.coordinator = row.name;
    if (!wanted.has(row.projectID)) continue;
    participants.push({
      projectId: row.projectID,
      name: row.name,
      code: orNull(row.organisationID),
      taxNumber: orNull(row.vatNumber),
      amount: amountOf(row.ecContribution),
    });
  }
  return { ok: true, projects: [...projects.values()], participants };
}
