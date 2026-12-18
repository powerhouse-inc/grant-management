/**
 * Results: every morning, without a model, it reads the public lists of
 * winners. Then it does two things.
 *
 * It looks for our own submitted applications among the winners, and
 * proposes a result where it finds one. A person confirms or rejects it,
 * and a rejected proposal is never made again.
 *
 * It keeps on each open call the fifty past awards that are closest to it:
 * the same call first, then the same programme, then the nearest in words.
 *
 * A source that fails changes nothing. A list of past awards is replaced
 * only by another list, never by nothing, and not while one of the drive's
 * lists of winners failed, since a list from the others would be thinner.
 * A server error stops only the drive, source, application or call it
 * touches; the rest goes on, and the result names what failed (ADR 0035).
 * Everything the job writes is the same when it runs again.
 */
import { GrantApplication } from "../../../../document-models/grant-application/index.js";
import { GrantCall } from "../../../../document-models/grant-call/index.js";
import { GrantSource } from "../../../../document-models/grant-source/index.js";
import {
  TYPES,
  all,
  grantsDrives,
  type ApplicationState,
  type CallState,
  type CompanyState,
  type SourceState,
} from "../documents.js";
import type { Doc, Ports } from "../ports.js";
import {
  CORDIS_FUNDER,
  readCordis,
  type Participant,
  type WonProject,
} from "../sources/cordis.js";
import { problemOf, type Problem } from "../sources/found.js";
import { wordsOf } from "../words.js";
import { WriteRejected, write } from "../write.js";

export const MOST_PAST_AWARDS = 50;
/** Matching past awards stops after this long, so the step isn't cut off. The rest waits a day. */
export const AWARDS_TIME_MS = 5 * 60_000;

type ResultsPorts = Pick<Ports, "documents" | "writer" | "web" | "clock">;

export type ResultsResult = {
  /** The server has no Grant Management drive yet (ADR 0023). The name is older than the rule. */
  skipped?: "NO_CALLS_DRIVE";
  /** Each list of winners that was checked. */
  sources: { id: string; winners: number; problem?: Problem }[];
  /** The applications a result was proposed on. */
  proposed: string[];
  /** Calls whose past awards changed. */
  callsUpdated: number;
  /** Calls not reached before time ran out. */
  callsLeft: number;
  /**
   * What the server failed on: a drive that couldn't be read, or a source,
   * application or call that couldn't be written. Each is tried again the
   * next run. Left out when nothing failed.
   */
  failed?: string[];
};

/** The stages in which an application waits for the funder's decision. */
const SENT: readonly string[] = ["SUBMITTED", "ANSWERING"];

const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
const code = (text: string) => text.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Whether a participant is this company: by its participant code, its tax number or its name. */
export function isCompany(
  participant: Participant,
  company: Doc<CompanyState>,
): boolean {
  const fact = (key: string) =>
    company.state.facts
      .filter((each) => each.key === key)
      .map((each) => each.value);
  if (
    participant.code !== null &&
    fact("PARTICIPANT_CODE").some(
      (value) => code(value) === code(participant.code ?? ""),
    )
  ) {
    return true;
  }
  const tax = code(participant.taxNumber ?? "");
  if (tax !== "" && fact("TAX_NUMBER").some((value) => code(value) === tax)) {
    return true;
  }
  const name = plain(participant.name);
  return (
    name !== "" &&
    [...fact("NAME"), company.name].some((value) => plain(value) === name)
  );
}

/** A call's id at the funder without its year, so this year's call and last year's compare. */
const partsOf = (reference: string) =>
  reference
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((part) => part !== "" && !/^(19|20)\d{2}$/.test(part));

type CallWords = Pick<
  CallState,
  "externalId" | "programme" | "title" | "summary"
>;

/** The call's own words and the parts of its id, worked out once for all projects. */
const ownOf = (call: CallWords) => ({
  words: wordsOf(`${call.title ?? ""} ${call.summary ?? ""}`),
  parts: partsOf(call.externalId ?? ""),
});

/**
 * How close a funded project is to a call. Zero means not close at all.
 * The same call counts most, then how much of the call's id it shares,
 * then the same programme, then shared words of the titles.
 */
export function closeness(
  call: CallWords,
  project: WonProject,
  own = ownOf(call),
): number {
  const topic = project.topic ?? "";
  const sameCall =
    call.externalId != null &&
    topic !== "" &&
    topic.toLowerCase() === call.externalId.toLowerCase();
  const theirs = partsOf(topic);
  let shared = 0;
  while (
    shared < own.parts.length &&
    shared < theirs.length &&
    own.parts[shared] === theirs[shared]
  ) {
    shared++;
  }
  // One shared part is only the framework's name, which every project has.
  const family = shared >= 2 ? shared : 0;
  const programme =
    call.programme != null &&
    project.programme != null &&
    plain(call.programme) === plain(project.programme);
  if (!sameCall && family === 0 && !programme) return 0;
  let words = 0;
  for (const word of wordsOf(project.title ?? "")) {
    if (own.words.has(word)) words++;
  }
  return (
    (sameCall ? 10_000 : 0) +
    family * 1000 +
    (programme ? 500 : 0) +
    Math.min(words, 40) * 10
  );
}

type PastAward = CallState["pastAwards"][number];

/** The closest past awards of a call, closest first, then the newest. */
export function closestAwards(
  call: CallWords,
  projects: WonProject[],
): PastAward[] {
  const own = ownOf(call);
  return projects
    .flatMap((project) => {
      const close = closeness(call, project, own);
      return close > 0 && project.coordinator !== null
        ? [{ project, close, company: project.coordinator }]
        : [];
    })
    .toSorted(
      (a, b) =>
        b.close - a.close ||
        (b.project.year ?? 0) - (a.project.year ?? 0) ||
        a.project.id.localeCompare(b.project.id),
    )
    .slice(0, MOST_PAST_AWARDS)
    .map(({ project, company }) => ({
      id: `cordis-${project.id}`,
      company,
      project:
        [project.acronym, project.title].filter(Boolean).join(": ") || null,
      amount: project.amount,
      year: project.year,
      url: project.url,
      page: null,
    }));
}

type Read = {
  projects: WonProject[];
  participants: Participant[];
};

/**
 * Reads one list of winners and records the check on the source. What was
 * read is used even when the check can't be recorded.
 */
async function readSource(
  ports: ResultsPorts,
  source: Doc<SourceState>,
  topics: ReadonlySet<string>,
  failed: string[],
): Promise<{ read: Read | null; problem?: Problem }> {
  const record = async (count: number, problem?: Problem) => {
    try {
      await write(ports, {
        do: "RUN",
        on: source,
        actions: [
          GrantSource.actions.recordCheck({
            at: ports.clock.now(),
            count,
            problem,
          }),
        ],
      });
    } catch {
      failed.push(source.id);
    }
  };
  const fails = async (problem: Problem) => {
    await record(0, problem);
    return { read: null, problem };
  };
  // Only CORDIS has a reader. Another list of winners is reported, not guessed at.
  if (source.state.reader !== "CORDIS" || source.state.url == null) {
    return fails("UNREADABLE");
  }
  let file: { status: number; bytes: Uint8Array };
  try {
    file = await ports.web.file(source.state.url);
  } catch {
    return fails("UNREACHABLE");
  }
  const refused = problemOf(file.status);
  if (refused !== null) return fails(refused);
  const winners = readCordis(file.bytes, topics);
  if (!winners.ok) return fails(winners.problem);
  await record(winners.projects.length);
  return { read: winners };
}

/**
 * Reads the lists of winners of every grants drive, each drive on its own:
 * its sources, its applications, its companies and its calls. Nothing found
 * for one drive is used for another.
 */
export async function results(ports: ResultsPorts): Promise<ResultsResult> {
  const result: ResultsResult = {
    sources: [],
    proposed: [],
    callsUpdated: 0,
    callsLeft: 0,
  };
  const drives = await grantsDrives(ports);
  if (drives.length === 0) return { ...result, skipped: "NO_CALLS_DRIVE" };
  const startedAt = Date.parse(ports.clock.now());
  const failed: string[] = [];
  for (const drive of drives) {
    try {
      await resultsIn(ports, drive.id, result, startedAt, failed);
    } catch {
      failed.push(drive.id);
    }
  }
  return failed.length === 0 ? result : { ...result, failed };
}

/** Results for one grants drive. It adds what it did to `result`. */
async function resultsIn(
  ports: ResultsPorts,
  driveId: string,
  result: ResultsResult,
  startedAt: number,
  failed: string[],
): Promise<void> {
  const calls = await all(ports, TYPES.call, driveId);
  const callById = new Map(calls.map((call) => [call.id, call]));
  const companyById = new Map(
    (await all(ports, TYPES.company, driveId)).map((each) => [each.id, each]),
  );
  // The applications that wait for a decision and have no proposal yet.
  // One a person rejected holds its proposal, so it is never proposed again.
  const waiting: {
    application: Doc<ApplicationState>;
    call: Doc<CallState>;
    company: Doc<CompanyState>;
  }[] = [];
  for (const application of await all(ports, TYPES.application, driveId)) {
    const { stage, callId, companyId } = application.state;
    if (!SENT.includes(stage) || application.state.result != null) continue;
    if (application.state.proposedResult != null) continue;
    // Only a call and a company of the same drive count.
    const call = callById.get(callId ?? "");
    const company = companyById.get(companyId ?? "");
    if (!call || !company || !call.state.externalId) continue;
    waiting.push({ application, call, company });
  }
  const topics = new Set(
    waiting.map((each) => (each.call.state.externalId ?? "").toLowerCase()),
  );

  const projects: WonProject[] = [];
  const participants: Participant[] = [];
  // A source with no reader is kept by hand: nothing checks it, so it is
  // never recorded as failing. One with a reader this job can't use is.
  const sources = (await all(ports, TYPES.source, driveId)).filter(
    (source) =>
      source.state.active &&
      source.state.gives === "WINNERS" &&
      source.state.reader != null,
  );
  // True when a list this job can read failed today, so the past awards would be thinner.
  let thin = false;
  for (const source of sources) {
    const readable = source.state.reader === "CORDIS" && !!source.state.url;
    let found: Read | null = null;
    let problem: Problem | undefined;
    try {
      ({ read: found, problem } = await readSource(
        ports,
        source,
        topics,
        failed,
      ));
    } catch {
      failed.push(source.id);
      problem = "UNREADABLE";
    }
    result.sources.push({
      id: source.id,
      winners: found?.projects.length ?? 0,
      ...(problem === undefined ? {} : { problem }),
    });
    if (found === null) {
      if (readable) thin = true;
      continue;
    }
    projects.push(...found.projects);
    participants.push(...found.participants);
  }
  if (projects.length === 0) return;

  const now = ports.clock.now();
  const byId = new Map(projects.map((project) => [project.id, project]));
  for (const { application, call, company } of waiting) {
    const topic = (call.state.externalId ?? "").toLowerCase();
    const won = participants.find(
      (each) =>
        byId.get(each.projectId)?.topic?.toLowerCase() === topic &&
        isCompany(each, company),
    );
    const project = won === undefined ? undefined : byId.get(won.projectId);
    if (won === undefined || project === undefined) continue;
    try {
      await write(ports, {
        do: "RUN",
        on: application,
        actions: [
          GrantApplication.actions.proposeResult({
            company: won.name,
            amount: won.amount ?? project.amount ?? undefined,
            url: project.url,
            foundAt: now,
          }),
        ],
      });
      result.proposed.push(application.id);
    } catch (error) {
      // A rejection means a person recorded the result, or rejected a proposal, a moment ago.
      if (!(error instanceof WriteRejected)) failed.push(application.id);
    }
  }
  if (thin) return;

  const open = calls.filter(
    (call) =>
      (call.state.status === "OPEN" || call.state.status === "UPCOMING") &&
      // CORDIS lists what one funder paid for. It says nothing about another's calls.
      plain(call.state.funder ?? "") === plain(CORDIS_FUNDER),
  );
  for (const [index, call] of open.entries()) {
    if (Date.parse(ports.clock.now()) - startedAt > AWARDS_TIME_MS) {
      result.callsLeft += open.length - index;
      break;
    }
    const closest = closestAwards(call.state, projects);
    // A list is replaced by a list. Nothing found leaves what is there.
    if (closest.length === 0) continue;
    if (JSON.stringify(closest) === JSON.stringify(call.state.pastAwards)) {
      continue;
    }
    try {
      await write(ports, {
        do: "RUN",
        on: call,
        actions: [GrantCall.actions.setPastAwards({ pastAwards: closest })],
      });
      result.callsUpdated++;
    } catch {
      failed.push(call.id);
    }
  }
}
