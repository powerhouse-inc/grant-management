/**
 * Suggest: every morning it finds the calls worth a person's look. In order:
 *
 * Each grants drive is a team of its own: its companies are matched only
 * with the calls of the same drive, and its settings alone rule it.
 *
 * 0. It proposes a company's profile when the vault notes behind it changed,
 *    for a person to confirm.
 * 1. It ranks the calls that are new or changed, for each company. Code
 *    scores every one from the call's conditions, the company's facts, its
 *    confirmed profile and its past awards. A model may then adjust the best of them.
 * 2. For the ten best calls nobody has read, it adds the call's page as a
 *    file and asks for a reading, paid by the drive. A request no run
 *    answered, because a restart ended the run or the model service
 *    stopped a re-reading, is asked again first (ADR 0032).
 * 3. From the calls already read, it creates applications for those that
 *    fit and fail no condition, until five wait for a decision.
 * 4. A drive whose `suggesting` is off gets none of the three.
 * 5. Last, it refreshes every open application by code.
 *
 * The score only orders calls. No sentence a model wrote is stored: the
 * reason of a fit is code's own words or a line of the profile a person
 * confirmed, so a suggestion never carries a model's text into an application.
 *
 * The step is never run again, since that would pay for the ranking twice.
 * So a server error stops only what it touches: a drive that can't be read,
 * one fit, one reading or one suggestion. The rest goes on, and the result
 * lists what failed. A suggestion is created and then tied to its call. When
 * the second write failed, the next run finishes the empty application
 * instead of making another (ADR 0035).
 */
import { z } from "zod";
import { GrantApplication } from "../../../../document-models/grant-application/index.js";
import { GrantCall } from "../../../../document-models/grant-call/index.js";
import { CLAIM_LASTS_SECONDS } from "../../../../document-models/grant-call/v1/modules/reading.js";
import { pickCutOff } from "../../../../editors/grant-management/kit/index/call-row.js";
import {
  ruledOut,
  type OtherApplication,
  type RuledOut,
} from "../../../../editors/grant-management/kit/index/rule-out.js";
import { OUR_ZONE } from "../../../../editors/grant-management/kit/rules/deadline.js";
import { decideByDefault } from "../../../../editors/grant-management/kit/rules/decide-by-default.js";
import { testCondition } from "../../../../editors/grant-management/kit/rules/test-condition.js";
import {
  appliesToRole,
  asDay,
} from "../../../../editors/grant-management/kit/rules/types.js";
import { inZone } from "../../../../editors/grant-management/kit/rules/zones.js";
import { askModel, type Material, type StopReason } from "../ask-model.js";
import {
  TYPES,
  all,
  companyDrives,
  grantsDrives,
  type ApplicationState,
  type CallState,
  type CompanyDrive,
  type CompanyState,
} from "../documents.js";
import { companyName } from "../facts.js";
import type { Doc, Ports } from "../ports.js";
import { sendable, type ProfileLine } from "../readable.js";
import { refreshWhere, type Refreshed } from "../refresh.js";
import { companyProfile } from "./company-profile.js";
import { limitReached } from "../spending.js";
import {
  callEnglish,
  companyEnglish,
  companyTexts,
  fingerprint,
} from "../english.js";
import { wordsOf } from "../words.js";
import { WriteRejected, write } from "../write.js";

/** At most this many suggestions wait for a decision in one drive. */
export const MOST_WAITING = 5;
/** At most this many readings are asked for in one drive in one run. */
export const MOST_READINGS = 10;
/**
 * A request for a reading no run has answered in this long is asked again:
 * the files a reading waits for are fetched within an hour, and a run that
 * claims it ends within its step limit (CLAIM_LASTS_SECONDS).
 */
export const STALE_REQUEST_MS = (CLAIM_LASTS_SECONDS + 3600) * 1000;

/** Whether the call's open request for a reading has gone unanswered too long. */
export function staleRequest(
  call: Pick<CallState, "readAskedAt" | "readingBy">,
  now: string,
): boolean {
  const asked = call.readAskedAt;
  if (asked == null) return false;
  const at = Date.parse(now);
  if (at - Date.parse(asked) < STALE_REQUEST_MS) return false;
  // A run that claimed it lately is still reading.
  const claimed = call.readingBy?.at ?? null;
  return (
    claimed == null || at - Date.parse(claimed) >= CLAIM_LASTS_SECONDS * 1000
  );
}

/** A model adjusts at most this many calls for one company in one run. */
export const MOST_REFINED = 40;
// Of 60 minutes leave ten for one last request with retries and five for the remaining work.
export const RANK_TIME_MS = 45 * 60_000;
const SUMMARY_CHARS = 1500;

type Role = ApplicationState["role"];
type Condition = CallState["conditions"][number];
type Fit = { fits: boolean; score: number; because: string };

export type SuggestResult = {
  /** Drives where suggesting is off. Nothing is ranked, read or suggested for them. */
  off: number;
  /** Companies a new profile was proposed for. */
  profiles?: number;
  /** Fits recorded, one for a call and a company. */
  ranked: number;
  /** Of those, the ones a model adjusted. */
  refined: number;
  /** Calls left for the next run because time ran out. */
  unranked: number;
  /** Why a model could not rank one or more calls. */
  stopped?: StopReason;
  readingsAsked: number;
  /** Why a drive had no reading asked for: it reached its spending limit. */
  noReadings?: "SPENDING_LIMIT" | "MODEL_REFUSED" | "MODEL_FAILED";
  suggested: number;
  /** Suggestions that couldn't be created. */
  failed: number;
  /** What the server failed on. The rest went on. Left out when nothing failed. */
  failures?: Failure[];
  refresh: Refreshed;
};

/**
 * One thing a server error stopped: a drive that couldn't be read, a call
 * whose fit or reading couldn't be written, or a call no suggestion could
 * be made for. Each is tried again the next day.
 */
export type Failure = {
  step: "DRIVE" | "PROFILE" | "RANK" | "READ" | "SUGGEST";
  id: string;
};

/** The name a suggestion gets in the drive. A person's application also names the company. */
const suggestionName = (call: CallState) => call.title ?? "A suggested call";

/**
 * An application this job created whose call was never set: the server
 * failed between the two writes. Nothing else can have written to it,
 * since every other operation needs the people that `setCall` brings.
 */
const isUnfinished = ({ state }: Doc<ApplicationState>) =>
  state.callId == null &&
  state.companyId == null &&
  state.people.length === 0 &&
  state.stage === "CONSIDERING";

const same = (a: string, b: string) => {
  const left = a.trim().toLowerCase();
  const right = b.trim().toLowerCase();
  return (
    left !== "" &&
    right !== "" &&
    (left === right || left.includes(right) || right.includes(left))
  );
};

/** Whether the call takes consortia: some condition holds only for a lead or only for a partner. */
const forGroups = (conditions: Condition[]) =>
  conditions.some((each) => !each.gone && each.appliesTo !== "EVERYONE");

/**
 * The role the company would best apply in, or why it can't apply at all.
 * A call for consortia is tried as lead first, then as partner.
 */
export function roleFor(
  call: Doc<CallState>,
  company: Pick<CompanyState, "facts" | "awards">,
  others: OtherApplication[],
): { role: Role } | { role: null; why: RuledOut[] } {
  const roles: Role[] = forGroups(call.state.conditions)
    ? ["LEAD", "PARTNER"]
    : ["ALONE"];
  let why: RuledOut[] = [];
  for (const role of roles) {
    const reasons = ruledOut({
      call: { id: call.id, conditions: call.state.conditions },
      company,
      others,
      role,
    });
    if (reasons.length === 0) return { role };
    if (why.length === 0) why = reasons;
  }
  return { role: null, why };
}

function whyNot(reason: RuledOut): string {
  if (reason.kind === "SAME_GROUP") {
    return "The company already applies to another call of the same group.";
  }
  return reason.kind === "PAST_AWARD"
    ? `A past award rules the company out, by condition ${reason.conditionNumber}.`
    : `The company doesn't meet condition ${reason.conditionNumber}.`;
}

/** What the company builds, has done or plans that a call is for, in the words a person confirmed. */
const becauseOf = (line: ProfileLine) =>
  `${
    {
      BUILDS: "It is for what the company builds",
      DONE: "It is for what the company has done",
      PLANS: "It is for what the company plans",
    }[line.kind]
  }: “${line.text}”`;

/** A line of the profile must share this many words with a call to link the two by code alone. */
const LINE_SHARES = 3;

/**
 * How well a call fits a company, by code alone: what the company does and
 * has won against the call's words, and the conditions code can test.
 */
export function codedFit(
  call: Doc<CallState>,
  company: Pick<CompanyState, "facts" | "awards"> & {
    english?: CompanyState["english"];
  },
  others: OtherApplication[],
  profile: readonly ProfileLine[] = [],
): Fit {
  const role = roleFor(call, company, others);
  if (role.role === null) {
    return { fits: false, score: 0, because: whyNot(role.why[0]) };
  }
  const { title, summary, programme, funder, conditions } = call.state;
  // Both sides in their own words and in English, so a call and a company
  // in different languages share words, and two in one language still do.
  const ours = wordsOf(
    [...companyTexts(company), companyEnglish(company)].join(" "),
  );
  const theirs = wordsOf(
    [title, summary, programme, ...callEnglish(call.state)].join(" "),
  );
  const shared = [...theirs].filter((word) => ours.has(word)).toSorted();
  const wonHere = company.awards.some(
    (award) =>
      same(award.programme, programme ?? "") ||
      same(award.programme, funder ?? ""),
  );
  const met = conditions.filter(
    (each) =>
      !each.gone &&
      appliesToRole(each.appliesTo, role.role) &&
      testCondition(each, company)?.outcome === "MET",
  ).length;

  const line = profile
    .map((each) => ({
      line: each,
      shared: [...wordsOf(each.text)].filter((word) => theirs.has(word)).length,
    }))
    .filter((each) => each.shared >= LINE_SHARES)
    .toSorted((a, b) => b.shared - a.shared)
    .at(0);

  const reasons = [
    ...(line === undefined ? [] : [becauseOf(line.line)]),
    ...(shared.length === 0
      ? []
      : [
          `The call and what the company does share the words: ${shared.slice(0, 5).join(", ")}.`,
        ]),
    ...(wonHere ? ["The company won from this programme before."] : []),
    ...(met === 0
      ? []
      : [`The company meets ${met} of the conditions that code can test.`]),
  ];
  const fits = line !== undefined || shared.length >= 2 || wonHere;
  return {
    fits,
    score: Math.min(
      100,
      20 +
        Math.min(40, Math.max(shared.length, line?.shared ?? 0) * 10) +
        (wonHere ? 25 : 0) +
        Math.min(15, met * 5),
    ),
    because: fits
      ? reasons.join(" ")
      : "Nothing links the call to what the company does.",
  };
}

const Ranked = z.object({
  calls: z.array(
    z
      .object({
        call: z.string(),
        fits: z.boolean(),
        score: z.number().min(0).max(100),
        line: z.string().nullish().catch(null),
      })
      .nullable()
      .catch(null),
  ),
});

const INSTRUCTIONS = [
  `Should this "company" look at this call: does it pay money for the kind of work the company does, to this kind of applicant?`,
  `Answer {"calls": [{"call", "fits", "score", "line"}]}: "call" is the block's key, "fits" true or false, "score" a whole number from 0 to 100, higher for a better match, and "line" the key of the one line about the company that this call would pay for, such as "p1", or null.`,
].join("\n");

/** A call and what the model says, mixed into the coded fit. The words stay code's. */
function refinedFit(
  coded: Fit,
  model: { fits: boolean; score: number },
  line: ProfileLine | undefined,
): Fit {
  const score = Math.round((coded.score + model.score) / 2);
  if (model.fits && line !== undefined) {
    return { fits: true, score, because: becauseOf(line) };
  }
  if (model.fits === coded.fits) return { ...coded, score };
  return {
    fits: model.fits,
    score,
    because: model.fits
      ? "A model judged that the call matches what the company does."
      : "A model judged that the call doesn't match what the company does.",
  };
}

/** A drive where suggesting is on. Its companies get only its own calls. */
type Team = CompanyDrive & {
  companies: Doc<CompanyState>[];
  applications: Doc<ApplicationState>[];
  /** Every call of the drive, by id, as the run began. */
  calls: Map<string, Doc<CallState>>;
  /** The drive's live calls once they are ranked. */
  ranked: Doc<CallState>[];
};

/** Whether people can still apply: the call is open or coming, and a deadline is ahead or there is none. */
export function isLive(call: CallState, now: string): boolean {
  if (call.status !== "OPEN" && call.status !== "UPCOMING") return false;
  return nextCutOff(call, now)?.passed !== true;
}

export function nextCutOff(call: CallState, now: string) {
  const live = call.dates
    .filter((date) => date.kind === "CUT_OFF" && !date.gone)
    .map(({ id, at, timeKnown, timeZone }) => ({ id, at, timeKnown, timeZone }))
    .toSorted((a, b) => a.at.localeCompare(b.at));
  return pickCutOff(live, { now });
}

export async function suggest(ports: Ports): Promise<SuggestResult> {
  const result: Omit<SuggestResult, "refresh"> = {
    off: 0,
    ranked: 0,
    refined: 0,
    unranked: 0,
    readingsAsked: 0,
    suggested: 0,
    failed: 0,
  };
  const failures: Failure[] = [];
  const fail = (step: Failure["step"], id: string) => {
    if (!failures.some((each) => each.step === step && each.id === id)) {
      failures.push({ step, id });
    }
  };
  const now = ports.clock.now();
  const startedAt = Date.parse(now);
  const drives = await companyDrives(ports);
  result.off = drives.filter((each) => !each.settings.state.suggesting).length;

  const teams: Team[] = [];
  for (const drive of drives) {
    if (!drive.settings.state.suggesting) continue;
    try {
      const calls = await all(ports, TYPES.call, drive.driveId);
      teams.push({
        ...drive,
        companies: await all(ports, TYPES.company, drive.driveId),
        applications: await all(ports, TYPES.application, drive.driveId),
        calls: new Map(calls.map((call) => [call.id, call])),
        ranked: [],
      });
    } catch {
      fail("DRIVE", drive.driveId);
    }
  }
  // The calls of the team's own drive that people can still apply to, as they are now.
  const liveCalls = async (team: Team) =>
    (await all(ports, TYPES.call, team.driveId)).filter((call) =>
      isLive(call.state, now),
    );

  // A company's other applications, each with the groups of its call.
  const othersOf = (team: Team, companyId: string) => {
    const others: OtherApplication[] = [];
    for (const each of team.applications) {
      const { callId, stage } = each.state;
      if (each.state.companyId !== companyId || callId == null) continue;
      const call = team.calls.get(callId);
      others.push({
        applicationId: each.id,
        callId,
        groups: (call?.state.conditions ?? []).flatMap((condition) =>
          condition.group && !condition.gone ? [condition.group] : [],
        ),
        stage,
      });
    }
    return others;
  };

  const cappedDrives = new Set<string>();
  if (teams.length > 0) {
    // 0. Propose what the vault says about each company, when it changed (ADR 0056).
    for (const company of teams.flatMap((team) => team.companies)) {
      try {
        const { proposed } = await companyProfile(ports, company.id, {
          asked: false,
        });
        if (proposed > 0) result.profiles = (result.profiles ?? 0) + 1;
      } catch {
        fail("PROFILE", company.id);
      }
    }

    // 1. Rank what is new or changed, for each team from its own calls.
    for (const team of teams) {
      const settings = team.settings.state;
      let calls: Doc<CallState>[];
      try {
        calls = await liveCalls(team);
      } catch {
        fail("DRIVE", team.driveId);
        continue;
      }

      for (const company of team.companies) {
        // A server error stops only this company's ranking. It is ranked again the next day.
        try {
          const others = othersOf(team, company.id);
          const open = await sendable(ports, company, team.driveId, settings);
          // The mark is of the profile as confirmed, so a note that is only
          // out of reach for a morning doesn't rank every call again.
          const lines = company.state.profile?.lines ?? [];
          const mark =
            lines.length === 0
              ? null
              : fingerprint(lines.flatMap((line) => [line.kind, line.text]));
          const pending = calls
            .filter((call) => {
              const held = call.state.fits.find(
                (fit) => fit.companyId === company.id,
              );
              return (
                held === undefined ||
                held.refined === false ||
                held.callVersion < call.state.version ||
                // Its English came after it was ranked (ADR 0040).
                (callEnglish(call.state).length > 0 && held.english !== true) ||
                (held.profile ?? null) !== mark
              );
            })
            .map((call) => ({
              call,
              fit: codedFit(call, company.state, others, open.profile),
              refined: false,
            }))
            .toSorted(
              (a, b) =>
                b.fit.score - a.fit.score || a.call.id.localeCompare(b.call.id),
            );

          // A call code rules out, and one kept from models, is never sent.
          const toRefine = pending
            .filter(
              (each) =>
                each.fit.score > 0 &&
                !settings.keptFromModels.some(
                  (kept) => kept.documentId === each.call.id,
                ),
            )
            .slice(0, MOST_REFINED);
          let profile: Material | undefined;
          const available = () =>
            !cappedDrives.has(team.driveId) &&
            result.stopped !== "MODEL_REFUSED" &&
            result.stopped !== "MODEL_FAILED";
          if (toRefine.length > 0 && available()) {
            profile = {
              kind: "OURS",
              key: "company",
              label: "The company",
              text: [
                companyName(company),
                ...open.facts
                  .filter((fact) => PROFILE_FACTS.includes(fact.key))
                  .map((fact) => `${fact.key}: ${fact.value}`),
                ...open.awards.map(
                  (award) => `Won before: ${award.programme}, ${award.project}`,
                ),
                ...open.profile.map(
                  (line, index) => `p${index + 1}: ${line.kind}: ${line.text}`,
                ),
              ].join("\n"),
            };
          }
          for (const [index, each] of pending.entries()) {
            if (Date.parse(ports.clock.now()) - startedAt >= RANK_TIME_MS) {
              result.unranked += pending.length - index;
              break;
            }
            // One call per request so its words cannot sway another ranking (ADR 0044).
            if (profile && available() && toRefine.includes(each)) {
              const reply = await askModel(ports, {
                purpose: "RANK",
                about: company.id,
                instructions: INSTRUCTIONS,
                material: [
                  profile,
                  {
                    kind: "CALL_FILE",
                    callId: each.call.id,
                    fileId: "c1",
                    name: "A call",
                    pages: [callText(each.call.state)],
                  },
                ],
                shape: Ranked,
                checkQuotes: (answer) => answer,
              });
              if (reply.ok) {
                const said = reply.answer.calls.find(
                  (item) => item?.call === "file:c1" || item?.call === "c1",
                );
                if (said) {
                  each.fit = refinedFit(
                    each.fit,
                    said,
                    open.profile[
                      Number(/^p(\d+)$/.exec(said.line ?? "")?.[1]) - 1
                    ],
                  );
                  each.refined = true;
                }
              } else if (reply.stopped === "SPENDING_LIMIT") {
                cappedDrives.add(team.driveId);
                result.stopped = reply.stopped;
              } else if (
                reply.stopped === "MODEL_REFUSED" ||
                reply.stopped === "MODEL_FAILED"
              ) {
                result.stopped = reply.stopped;
              } else result.stopped ??= reply.stopped;
            }
            // Keep a coded fit eligible without writing identical history every day.
            const held = each.call.state.fits.find(
              (f) => f.companyId === company.id,
            );
            if (
              !each.refined &&
              held?.refined === false &&
              held.callVersion === each.call.state.version &&
              held.english === callEnglish(each.call.state).length > 0 &&
              (held.profile ?? null) === mark &&
              held.score === each.fit.score &&
              held.fits === each.fit.fits &&
              held.because === each.fit.because
            )
              continue;
            try {
              await write(ports, {
                do: "RUN",
                on: each.call,
                actions: [
                  GrantCall.actions.setFit({
                    companyId: company.id,
                    ...each.fit,
                    refined: each.refined,
                    callVersion: each.call.state.version,
                    english: callEnglish(each.call.state).length > 0,
                    ...(mark === null ? {} : { profile: mark }),
                  }),
                ],
              });
            } catch {
              // The call changed or went away meanwhile. It is ranked again the next day.
              fail("RANK", each.call.id);
              continue;
            }
            result.ranked++;
            if (each.refined) result.refined++;
          }
        } catch {
          fail("RANK", company.id);
        }
      }
    }

    // 2. Have each team's ten best unread calls read, paid by that team's drive.
    for (const team of teams) {
      let ranked: Doc<CallState>[];
      try {
        ranked = await liveCalls(team);
      } catch {
        fail("DRIVE", team.driveId);
        continue;
      }
      team.ranked = ranked;
      const settings = team.settings.state;
      if (cappedDrives.has(team.driveId) || limitReached(settings, now)) {
        result.noReadings = "SPENDING_LIMIT";
        continue;
      }
      // Every reading would be refused the same way.
      if (
        result.stopped === "MODEL_REFUSED" ||
        result.stopped === "MODEL_FAILED"
      ) {
        result.noReadings = result.stopped;
        continue;
      }
      const watching = new Set(team.companies.map((company) => company.id));
      const best = (call: Doc<CallState>) =>
        Math.max(
          -1,
          ...call.state.fits
            .filter((fit) => fit.fits && watching.has(fit.companyId))
            .map((fit) => fit.score),
        );
      const kept = (call: Doc<CallState>) =>
        settings.keptFromModels.some((each) => each.documentId === call.id);
      // A request someone made and no run answered comes first, fit or not.
      const stale = ranked.filter(
        (call) =>
          call.state.files.length > 0 &&
          staleRequest(call.state, now) &&
          !kept(call),
      );
      const unread = [
        ...stale,
        ...ranked
          .filter(
            (call) =>
              call.state.reading === "NOT_READ" &&
              call.state.readAskedAt == null &&
              (call.state.files.length > 0 || call.state.url != null) &&
              best(call) >= 0 &&
              !kept(call),
          )
          .toSorted((a, b) => best(b) - best(a) || a.id.localeCompare(b.id)),
      ].slice(0, MOST_READINGS);
      for (const call of unread) {
        const { files, url } = call.state;
        try {
          await write(ports, {
            do: "RUN",
            on: call,
            actions: [
              ...(files.length === 0 && url != null
                ? [
                    GrantCall.actions.addCallFile({
                      id: ports.ids.next(),
                      name: "Call page",
                      url,
                    }),
                  ]
                : []),
              GrantCall.actions.requestReading({ at: now }),
            ],
          });
          result.readingsAsked++;
        } catch (error) {
          // A call that refuses was asked already, or is being read.
          if (!(error instanceof WriteRejected)) {
            fail("READ", call.id);
          }
        }
      }
    }

    // 3. Suggest from the calls already read, until five wait.
    const today = asDay(inZone(now, OUR_ZONE).day);
    for (const team of teams) {
      const people = team.settings.state.people.flatMap((person) =>
        person.address == null
          ? []
          : [
              {
                address: person.address,
                name: person.name,
                mayDecide: person.mayDecide,
              },
            ],
      );
      // An application needs someone who may decide it.
      if (!people.some((person) => person.mayDecide)) continue;
      const waiting = team.applications.filter(
        ({ state }) =>
          state.stage === "CONSIDERING" &&
          state.suggestion != null &&
          state.decision == null,
      ).length;
      const taken = new Set(
        team.applications.map((each) => each.state.callId ?? ""),
      );
      const candidates: {
        call: Doc<CallState>;
        company: Doc<CompanyState>;
        role: Role;
        fit: Fit;
      }[] = [];
      for (const call of team.ranked) {
        if (call.state.reading !== "READ" || call.state.aiRule == null)
          continue;
        if (taken.has(call.id)) continue;
        let found: (typeof candidates)[number] | undefined;
        for (const company of team.companies) {
          const fit = call.state.fits.find(
            (each) =>
              each.companyId === company.id &&
              each.fits &&
              each.callVersion === call.state.version,
          );
          if (fit === undefined) continue;
          if (found !== undefined && found.fit.score >= fit.score) continue;
          const { role } = roleFor(
            call,
            company.state,
            othersOf(team, company.id),
          );
          if (role !== null) found = { call, company, role, fit };
        }
        if (found !== undefined) candidates.push(found);
      }
      candidates.sort(
        (a, b) =>
          b.fit.score - a.fit.score || a.call.id.localeCompare(b.call.id),
      );
      const unfinished = team.applications.filter(isUnfinished);

      for (const each of candidates.slice(
        0,
        Math.max(0, MOST_WAITING - waiting),
      )) {
        const picked = nextCutOff(each.call.state, now)?.cutOff;
        const cutOff =
          picked === undefined
            ? undefined
            : {
                dateId: picked.id,
                at: picked.at,
                timeKnown: picked.timeKnown,
                timeZone: picked.timeZone,
              };
        try {
          const name = suggestionName(each.call.state);
          // One a failed run left without its call is finished, not made again.
          const left = unfinished.findIndex((one) => one.name === name);
          const id =
            left === -1
              ? await write(ports, {
                  do: "CREATE",
                  type: TYPES.application,
                  driveId: team.driveId,
                  name,
                })
              : unfinished.splice(left, 1)[0].id;
          await write(ports, {
            do: "RUN",
            on: { id, type: TYPES.application },
            actions: [
              GrantApplication.actions.setCall({
                callId: each.call.id,
                companyId: each.company.id,
                role: each.role,
                people,
                suggestion: { on: today, because: each.fit.because },
                cutOff,
                decideBy: decideByDefault(cutOff, { now }) ?? undefined,
              }),
            ],
          });
          result.suggested++;
        } catch (error) {
          result.failed++;
          if (!(error instanceof WriteRejected)) {
            fail("SUGGEST", each.call.id);
          }
        }
      }
    }
  }

  // 5. Bring every open application up to date, by code only, in case a
  // change was missed. Drive by drive, so one that can't be read stops no other.
  const refresh: Refreshed = { refreshed: [], failed: [] };
  for (const drive of await grantsDrives(ports)) {
    try {
      const done = await refreshWhere(ports, () => true, drive.id);
      refresh.refreshed.push(...done.refreshed);
      refresh.failed.push(...done.failed);
    } catch {
      fail("DRIVE", drive.id);
    }
  }
  return failures.length === 0
    ? { ...result, refresh }
    : { ...result, failures, refresh };
}

/** The facts that say what a company is and does. Numbers and addresses aren't needed to rank. */
const PROFILE_FACTS = [
  "MAIN_ACTIVITY",
  "COUNTRY",
  "REGION",
  "LEGAL_FORM",
  "SIZE",
  "EMPLOYEES",
  "REGISTERED_ON",
  "OTHER",
];

function callText(call: CallState): string {
  return [
    `Title: ${call.title ?? ""}`,
    `Funder: ${call.funder ?? ""}`,
    `Programme: ${call.programme ?? ""}`,
    `Summary: ${(call.summary ?? "").slice(0, SUMMARY_CHARS)}`,
  ].join("\n");
}
