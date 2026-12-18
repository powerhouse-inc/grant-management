/**
 * Watch: reads each source once a day, keeps the calls up to date, and
 * records what changed and what failed. It is three steps in a workflow:
 * list the sources, watch each one as a step of its own, then have the
 * files of calls with an open application fetched again.
 *
 * A source that fails, or is suspiciously empty, is recorded as failed. It
 * never throws, so one failing source can't stop the others, and one call
 * that can't be written doesn't stop the rest of its source.
 *
 * A new call gets its source's id first, in a write of its own, so a call
 * half made is found again on the next run instead of made twice. A call
 * is closed only when a good check no longer lists it and no longer shows
 * it at all (ADR 0033). A call the reader now gives another id, such as a
 * cascade call it used to list under its EU topic's id, moves to that id
 * and is not made twice (ADR 0042).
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
import {
  webLink,
  type FoundCall,
  type Problem,
  type Reading,
} from "../sources/found.js";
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

/** What the listing still decides once a reading described the call. */
const LISTED_AFTER_READING: readonly (typeof WATCHED)[number][] = [
  "url",
  "status",
];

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

type Change = { what: string; before: string | null; after: string | null };

/**
 * The details a listing changes on a call, and the changes to record. A
 * field a person set stays, a source that gives nothing empties nothing, and
 * once the call is read its own words describe it: the listing then keeps
 * only its link and whether it is open.
 */
export function listedDetails(
  state: Pick<CallState, (typeof WATCHED)[number] | "setByPerson" | "reading">,
  given: Partial<Record<(typeof WATCHED)[number], string | null>>,
  isNew: boolean,
): {
  details: Partial<Pick<CallState, (typeof WATCHED)[number]>>;
  changes: Change[];
} {
  const details: Partial<Pick<CallState, (typeof WATCHED)[number]>> = {};
  const changes: Change[] = [];
  for (const field of WATCHED) {
    const value = given[field];
    if (value == null || value === state[field]) continue;
    if (state.setByPerson.includes(field)) continue;
    if (state.reading === "READ" && !LISTED_AFTER_READING.includes(field))
      continue;
    Object.assign(details, { [field]: value });
    if (!isNew && (field === "title" || field === "status")) {
      changes.push({ what: field, before: state[field] ?? null, after: value });
    }
  }
  return { details, changes };
}

/**
 * Brings one call in step with what the source lists. A call that never
 * was, such as one just made or one half made on an earlier run, records
 * no changes.
 * @returns whether anything changed
 */
async function update(
  ports: Ports,
  call: Doc<CallState>,
  found: FoundCall,
): Promise<boolean> {
  const { state } = call;
  const isNew = state.title == null;
  const now = ports.clock.now();
  // A link the model can't take is left out, never the call.
  const { details, changes } = listedDetails(
    state,
    { ...found, url: webLink(found.url) },
    isNew,
  );
  const dates =
    found.dates === null
      ? { set: [], changes: [] }
      : planDates(state.dates, wantedDates(found), PORTAL, () =>
          ports.ids.next(),
        );
  if (!isNew) changes.push(...dates.changes);

  const actions = [
    ...(Object.keys(details).length > 0
      ? [GrantCall.actions.setCallDetails(details)]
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

/** Whether a call is a blank one: made, and never written to. */
const isBlank = ({ state }: Doc<CallState>) =>
  state.externalId == null &&
  state.sourceId == null &&
  state.title == null &&
  state.url == null &&
  state.files.length === 0 &&
  state.dates.length === 0;

/**
 * A new call for what the source lists, its source's id written first and
 * on its own. A blank call of the same name, left by a run whose first
 * write failed, is taken up instead of making another.
 */
async function createCall(
  ports: Ports,
  driveId: string,
  sourceId: string,
  found: FoundCall,
  blanks: Doc<CallState>[],
): Promise<Doc<CallState>> {
  const left = blanks.findIndex((blank) => blank.name === found.title);
  let call: Doc<CallState> | null;
  if (left === -1) {
    const id = await write(ports, {
      do: "CREATE",
      type: TYPES.call,
      driveId,
      name: found.title,
    });
    call = await read(ports, TYPES.call, id);
    if (call === null) throw new Error(`Call ${id} was not created.`);
  } else {
    [call] = blanks.splice(left, 1);
  }
  await write(ports, {
    do: "RUN",
    on: call,
    actions: [
      GrantCall.actions.setCallDetails({
        externalId: found.externalId,
        sourceId,
      }),
    ],
  });
  return {
    ...call,
    state: { ...call.state, externalId: found.externalId, sourceId },
  };
}

/**
 * The calls held under an id the source's reader no longer gives them, each
 * with the listed call it now is (ADR 0042). A held call is taken only when
 * its link, and where several listed calls had that link its summary too,
 * picks out one listed call. Otherwise it stays as it is, and is closed once
 * no longer listed, like any other.
 */
function moved(
  calls: FoundCall[],
  held: Map<string, Doc<CallState>>,
): { found: FoundCall; call: Doc<CallState>; formerId: string }[] {
  const candidates = new Map<
    string,
    { call: Doc<CallState>; listed: FoundCall[] }
  >();
  for (const found of calls) {
    const was = found.formerly;
    if (was === undefined || held.has(found.externalId)) continue;
    const call = held.get(was.externalId);
    if (call === undefined || call.state.url !== was.url) continue;
    const entry = candidates.get(was.externalId) ?? { call, listed: [] };
    entry.listed.push(found);
    candidates.set(was.externalId, entry);
  }
  return [...candidates].flatMap(([formerId, { call, listed }]) => {
    const picked =
      listed.length === 1
        ? listed
        : listed.filter(
            (found) => found.formerly?.summary === call.state.summary,
          );
    return picked.length === 1 ? [{ found: picked[0], call, formerId }] : [];
  });
}

/** Whether Watch may close a call: it is open or coming, and no person set its status. */
const closable = ({ state }: Doc<CallState>) =>
  (state.status === "OPEN" || state.status === "UPCOMING") &&
  !state.setByPerson.includes("status");

/** Marks a call the source no longer lists as closed. */
async function close(ports: Ports, call: Doc<CallState>): Promise<boolean> {
  const { status } = call.state;
  if (!closable(call)) return false;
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
      : reading.incomplete !== undefined ||
          (lastGood >= DROP_NEEDS_AT_LEAST && calls.length * 2 < lastGood)
        ? "FAR_FEWER"
        : undefined;

  const held = new Map<string, Doc<CallState>>();
  const blanks: Doc<CallState>[] = [];
  for (const call of await all(ports, TYPES.call, driveId)) {
    if (call.state.sourceId === source.id && call.state.externalId != null) {
      held.set(call.state.externalId, call);
    } else if (isBlank(call)) {
      blanks.push(call);
    }
  }
  const touched = new Set<string>();
  const counts = { added: 0, changed: 0, failed: 0 };
  // A move that fails is tried again next time: until then, neither call is made or closed.
  const stuck = new Set<string>();
  for (const { found, call, formerId } of moved(calls, held)) {
    try {
      await write(ports, {
        do: "RUN",
        on: call,
        actions: [
          GrantCall.actions.setCallDetails({ externalId: found.externalId }),
        ],
      });
      held.delete(formerId);
      held.set(found.externalId, {
        ...call,
        state: { ...call.state, externalId: found.externalId },
      });
    } catch {
      counts.failed++;
      stuck.add(found.externalId).add(formerId);
    }
  }
  for (const found of calls) {
    if (stuck.has(found.externalId)) continue;
    try {
      const known = held.get(found.externalId);
      if (known !== undefined) {
        // A call half made on an earlier run is finished, and counts as added.
        const unfinished = known.state.title == null;
        if (await update(ports, known, found)) {
          counts[unfinished ? "added" : "changed"]++;
          touched.add(known.id);
        }
        continue;
      }
      const created = await createCall(
        ports,
        driveId,
        source.id,
        found,
        blanks,
      );
      held.set(found.externalId, created);
      await update(ports, created, found);
      counts.added++;
    } catch {
      counts.failed++;
    }
  }
  // Only a good, whole check says that a call is gone. A failing source says nothing.
  let kept = 0;
  if (problem === undefined) {
    const listed = new Set(calls.map((call) => call.externalId));
    const shown = new Set(reading.shown ?? []);
    for (const [externalId, call] of held) {
      if (listed.has(externalId) || stuck.has(externalId)) continue;
      // Still on the source, though this answer left it out.
      if (shown.has(externalId)) {
        if (closable(call)) kept++;
        continue;
      }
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
    // An answer that left out a call still shown is weak: the page is read again next time.
    fingerprint: kept > 0 ? undefined : reading.fingerprint,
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
