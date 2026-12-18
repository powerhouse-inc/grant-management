/**
 * Watch: reads each source once a day, keeps the calls up to date, and
 * records what changed and what failed. It is three steps in a workflow:
 * list the sources, watch each one as a step of its own, then have the
 * files of calls with an open application fetched again.
 *
 * A source that fails, or is suspiciously empty, is recorded as failed. It
 * never throws, so one failing source can't stop the others.
 */
import { GrantCall } from "../../../../document-models/grant-call/index.js";
import { GrantSource } from "../../../../document-models/grant-source/index.js";
import { PORTAL, planDates, type WantedDate } from "../dates.js";
import {
  TYPES,
  all,
  grantsDriveOf,
  inGrantsDrives,
  openApplications,
  read,
  type CallState,
  type SourceState,
} from "../documents.js";
import type { Doc, Ports } from "../ports.js";
import { refreshWhere, type Refreshed } from "../refresh.js";
import { readEuPortal } from "../sources/eu-portal.js";
import type { FoundCall, Problem, Reading } from "../sources/found.js";
import { readWebPage } from "../sources/web-page.js";
import { midnightUtc } from "../time.js";
import { write } from "../write.js";

/** A count below half of the last good one, when that was at least this, is a sudden drop. */
const DROP_NEEDS_AT_LEAST = 10;

/** The details Watch keeps in step with the source. */
const WATCHED = [
  "title",
  "funder",
  "programme",
  "url",
  "summary",
  "status",
] as const;

/**
 * The sources Watch reads: active ones that list calls and have a reader, in
 * every grants drive.
 */
export async function listSources(ports: Ports): Promise<string[]> {
  const sources = await inGrantsDrives(ports, TYPES.source);
  return sources
    .filter(
      ({ state }) =>
        state.active && state.reader != null && state.gives === "CALLS",
    )
    .map((source) => source.id);
}

export type WatchSourceResult = {
  skipped?: "NO_SOURCE" | "NOT_WATCHED";
  /** The source failed, and this was recorded on it. */
  problem?: Problem;
  /** The model wasn't asked, so nothing was recorded. */
  stopped?: string;
  /** Something went wrong that isn't the source's fault. */
  error?: string;
  found: number;
  added: number;
  changed: number;
  /** Calls that couldn't be written. The others were. */
  failed: number;
  refresh: Refreshed;
};

const result = (over: Partial<WatchSourceResult>): WatchSourceResult => ({
  found: 0,
  added: 0,
  changed: 0,
  failed: 0,
  refresh: { refreshed: [], failed: [] },
  ...over,
});

function readSource(ports: Ports, source: Doc<SourceState>): Promise<Reading> {
  switch (source.state.reader) {
    case "EU_PORTAL":
      return readEuPortal(ports);
    case "WEB_PAGE":
      return readWebPage(ports, source);
    default:
      return Promise.resolve({
        ok: false,
        problem: "UNREADABLE",
        why: "This reader lists winners, not calls.",
      });
  }
}

const wantedDates = (found: FoundCall): WantedDate[] =>
  (found.dates ?? []).map((date) => ({
    kind: date.kind,
    at: midnightUtc(date.day),
    timeKnown: false,
    timeZone: date.timeZone,
    source: null,
  }));

/**
 * Brings one call in step with what the source lists.
 * @param newFrom the source's id when the call was just created, or null
 * @returns whether anything changed
 */
async function update(
  ports: Ports,
  call: Doc<CallState>,
  found: FoundCall,
  newFrom: string | null,
): Promise<boolean> {
  const { state } = call;
  const isNew = newFrom !== null;
  const now = ports.clock.now();
  const details: Partial<Pick<CallState, (typeof WATCHED)[number]>> = {};
  const changes: {
    what: string;
    before: string | null;
    after: string | null;
  }[] = [];
  for (const field of WATCHED) {
    const value = found[field];
    // A field a person set stays, and a source that gives nothing empties nothing.
    if (value == null || value === state[field]) continue;
    if (state.setByPerson.includes(field)) continue;
    Object.assign(details, { [field]: value });
    if (!isNew && (field === "title" || field === "status")) {
      changes.push({ what: field, before: state[field] ?? null, after: value });
    }
  }
  const dates =
    found.dates === null
      ? { set: [], changes: [] }
      : planDates(state.dates, wantedDates(found), PORTAL, () =>
          ports.ids.next(),
        );
  if (!isNew) changes.push(...dates.changes);

  const actions = [
    ...(isNew || Object.keys(details).length > 0
      ? [
          GrantCall.actions.setCallDetails({
            ...details,
            ...(isNew
              ? { externalId: found.externalId, sourceId: newFrom }
              : {}),
          }),
        ]
      : []),
    ...dates.set.map((date) => GrantCall.actions.setCallDate(date)),
    ...changes.map((change) =>
      GrantCall.actions.recordChange({
        id: ports.ids.next(),
        at: now,
        ...change,
      }),
    ),
  ];
  await write(ports, { do: "RUN", on: call, actions });
  return actions.length > 0;
}

/** Marks a call the source no longer lists as closed. */
async function close(ports: Ports, call: Doc<CallState>): Promise<boolean> {
  const { status, setByPerson } = call.state;
  if (
    (status !== "OPEN" && status !== "UPCOMING") ||
    setByPerson.includes("status")
  ) {
    return false;
  }
  await write(ports, {
    do: "RUN",
    on: call,
    actions: [
      GrantCall.actions.setCallDetails({ status: "CLOSED" }),
      GrantCall.actions.recordChange({
        id: ports.ids.next(),
        at: ports.clock.now(),
        what: "status",
        before: status,
        after: "CLOSED",
      }),
    ],
  });
  return true;
}

async function watch(
  ports: Ports,
  source: Doc<SourceState>,
  driveId: string,
): Promise<WatchSourceResult> {
  const at = ports.clock.now();
  const record = (check: {
    count: number;
    fingerprint?: string;
    problem?: Problem;
  }) =>
    write(ports, {
      do: "RUN",
      on: source,
      actions: [GrantSource.actions.recordCheck({ at, ...check })],
    });

  let reading: Reading;
  try {
    reading = await readSource(ports, source);
  } catch (error) {
    // The request itself failed: no answer at all.
    await record({ count: 0, problem: "UNREACHABLE" });
    return result({ problem: "UNREACHABLE", error: String(error) });
  }
  if (!reading.ok) {
    if ("stopped" in reading) return result({ stopped: reading.stopped });
    await record({ count: 0, problem: reading.problem });
    return result({ problem: reading.problem });
  }
  if ("unchanged" in reading) {
    await record({
      count: source.state.lastGoodCount ?? 0,
      fingerprint: reading.fingerprint,
    });
    return result({ found: source.state.lastGoodCount ?? 0 });
  }

  const { calls } = reading;
  const lastGood = source.state.lastGoodCount ?? 0;
  const problem: Problem | undefined =
    calls.length === 0
      ? "EMPTY"
      : lastGood >= DROP_NEEDS_AT_LEAST && calls.length * 2 < lastGood
        ? "FAR_FEWER"
        : undefined;

  const held = new Map<string, Doc<CallState>>();
  for (const call of await all(ports, TYPES.call, driveId)) {
    if (call.state.sourceId === source.id && call.state.externalId != null) {
      held.set(call.state.externalId, call);
    }
  }
  const touched = new Set<string>();
  const counts = { added: 0, changed: 0, failed: 0 };
  for (const found of calls) {
    try {
      const known = held.get(found.externalId);
      if (known !== undefined) {
        if (await update(ports, known, found, null)) {
          counts.changed++;
          touched.add(known.id);
        }
        continue;
      }
      const id = await write(ports, {
        do: "CREATE",
        type: TYPES.call,
        driveId,
        name: found.title,
      });
      const created = await read(ports, TYPES.call, id);
      if (created === null) throw new Error(`Call ${id} was not created.`);
      await update(ports, created, found, source.id);
      counts.added++;
    } catch {
      counts.failed++;
    }
  }
  // Only a good check says that a call is gone. A failing source says nothing.
  if (problem === undefined) {
    const listed = new Set(calls.map((call) => call.externalId));
    for (const [externalId, call] of held) {
      if (listed.has(externalId)) continue;
      try {
        if (await close(ports, call)) {
          counts.changed++;
          touched.add(call.id);
        }
      } catch {
        counts.failed++;
      }
    }
  }

  await record({
    count: calls.length,
    fingerprint: reading.fingerprint,
    problem,
  });
  const refresh = await refreshWhere(
    ports,
    (application) => touched.has(application.state.callId ?? ""),
    driveId,
  );
  return result({ problem, found: calls.length, ...counts, refresh });
}

/**
 * Watches one source, and keeps its calls in the source's own drive. A
 * source outside every grants drive isn't watched. It reports what went
 * wrong and never throws.
 */
export async function watchSource(
  ports: Ports,
  sourceId: string,
): Promise<WatchSourceResult> {
  try {
    const source = await read(ports, TYPES.source, sourceId);
    if (source === null) return result({ skipped: "NO_SOURCE" });
    const driveId = await grantsDriveOf(ports, source.id);
    const { active, reader, gives } = source.state;
    if (driveId === null || !active || reader == null || gives !== "CALLS") {
      return result({ skipped: "NOT_WATCHED" });
    }
    return await watch(ports, source, driveId);
  } catch (error) {
    return result({ error: String(error) });
  }
}

export type RefetchResult = { asked: string[]; failed: string[] };

/**
 * Has the files of every call with an open application fetched again, even
 * a call a person added by hand, so a changed text is noticed.
 */
export async function refetchOpenCalls(ports: Ports): Promise<RefetchResult> {
  const applications = await openApplications(ports);
  const callIds = new Set(
    applications.flatMap((each) => each.state.callId ?? []),
  );
  const outcome: RefetchResult = { asked: [], failed: [] };
  for (const callId of callIds) {
    try {
      const call = await read(ports, TYPES.call, callId);
      // Only a file with a link can be fetched again.
      if (call === null || !call.state.files.some((file) => file.url != null)) {
        continue;
      }
      await write(ports, {
        do: "RUN",
        on: call,
        actions: [GrantCall.actions.requestFetch({ at: ports.clock.now() })],
      });
      outcome.asked.push(callId);
    } catch {
      outcome.failed.push(callId);
    }
  }
  return outcome;
}
