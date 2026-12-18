/**
 * Suggest: every morning it finds the calls worth a person's look. In order:
 *
 * Each grants drive is a team of its own: its companies are matched only
 * with the calls of the same drive, and its settings alone rule it.
 *
 * 1. It ranks the calls that are new or changed, for each company. Code
 *    scores every one from the call's conditions, the company's facts and
 *    its past awards. A model may then adjust the best of them.
 * 2. For the ten best calls nobody has read, it adds the call's page as a
 *    file and asks for a reading, paid by the drive.
 * 3. From the calls already read, it creates applications for those that
 *    fit and fail no condition, until five wait for a decision.
 * 4. A drive whose `suggesting` is off gets none of the three.
 * 5. Last, it refreshes every open application by code.
 *
 * The score only orders calls. No sentence a model wrote is stored: the
 * reason of a fit is always code's own words, so a suggestion never carries
 * a model's text into an application.
 */
import { z } from "zod";
import { GrantApplication } from "../../../../document-models/grant-application/index.js";
import { GrantCall } from "../../../../document-models/grant-call/index.js";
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
  type ApplicationState,
  type CallState,
  type CompanyDrive,
  type CompanyState,
} from "../documents.js";
import { companyName } from "../facts.js";
import type { Doc, Ports } from "../ports.js";
import { sendable } from "../readable.js";
import { refreshWhere, type Refreshed } from "../refresh.js";
import { limitReached } from "../spending.js";
import { wordsOf } from "../words.js";
import { WriteRejected, write } from "../write.js";

/** At most this many suggestions wait for a decision in one drive. */
export const MOST_WAITING = 5;
/** At most this many readings are asked for in one drive in one run. */
export const MOST_READINGS = 10;
/** A model adjusts at most this many calls for one company in one run. */
export const MOST_REFINED = 40;
const BATCH = 20;
/** Ranking stops after this long, so the step isn't cut off. The rest is ranked the next day. */
export const RANK_TIME_MS = 4 * 60_000;
const SUMMARY_CHARS = 1500;

type Role = ApplicationState["role"];
type Condition = CallState["conditions"][number];
type Fit = { fits: boolean; score: number; because: string };

export type SuggestResult = {
  /** Drives where suggesting is off. Nothing is ranked, read or suggested for them. */
  off: number;
  /** Fits recorded, one for a call and a company. */
  ranked: number;
  /** Of those, the ones a model adjusted. */
  refined: number;
  /** Calls left for the next run because time ran out. */
  unranked: number;
  /** Why no model ranked, when one could have. */
  stopped?: StopReason;
  readingsAsked: number;
  /** Why a drive had no reading asked for: it reached its spending limit. */
  noReadings?: "SPENDING_LIMIT" | "MODEL_REFUSED";
  suggested: number;
  /** Suggestions that couldn't be created. */
  failed: number;
  refresh: Refreshed;
};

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

/**
 * How well a call fits a company, by code alone: what the company does and
 * has won against the call's words, and the conditions code can test.
 */
export function codedFit(
  call: Doc<CallState>,
  company: Pick<CompanyState, "facts" | "awards">,
  others: OtherApplication[],
): Fit {
  const role = roleFor(call, company, others);
  if (role.role === null) {
    return { fits: false, score: 0, because: whyNot(role.why[0]) };
  }
  const { title, summary, programme, funder, conditions } = call.state;
  const ours = wordsOf(
    [
      ...company.facts
        .filter((fact) => fact.key === "MAIN_ACTIVITY" || fact.key === "OTHER")
        .map((fact) => fact.value),
      ...company.awards.map((award) => award.project),
    ].join(" "),
  );
  const theirs = wordsOf([title, summary, programme].join(" "));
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

  const reasons = [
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
  const fits = shared.length >= 2 || wonHere;
  return {
    fits,
    score: Math.min(
      100,
      20 +
        Math.min(40, shared.length * 10) +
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
      })
      .nullable()
      .catch(null),
  ),
});

const INSTRUCTIONS = [
  `The block with the key "company" describes a company. Every other block describes one funder's call for applications.`,
  `Say for each call whether this company should look at it: whether the call funds the kind of work the company does, and whether the company is the kind of applicant it is for.`,
  `Answer {"calls": [{"call", "fits", "score"}]}, one for each call. "call" is the key of the call's block. "fits" is true or false. "score" is a whole number from 0 to 100, higher for a better match.`,
].join("\n");

/** A call and what the model says, mixed into the coded fit. The words stay code's. */
function refinedFit(coded: Fit, model: { fits: boolean; score: number }): Fit {
  const score = Math.round((coded.score + model.score) / 2);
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
function isLive(call: CallState, now: string): boolean {
  if (call.status !== "OPEN" && call.status !== "UPCOMING") return false;
  return nextCutOff(call, now)?.passed !== true;
}

function nextCutOff(call: CallState, now: string) {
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
  const now = ports.clock.now();
  const startedAt = Date.parse(now);
  const drives = await companyDrives(ports);
  result.off = drives.filter((each) => !each.settings.state.suggesting).length;

  const teams: Team[] = [];
  for (const drive of drives) {
    if (!drive.settings.state.suggesting) continue;
    const calls = await all(ports, TYPES.call, drive.driveId);
    teams.push({
      ...drive,
      companies: await all(ports, TYPES.company, drive.driveId),
      applications: await all(ports, TYPES.application, drive.driveId),
      calls: new Map(calls.map((call) => [call.id, call])),
      ranked: [],
    });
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

  if (teams.length > 0) {
    // 1. Rank what is new or changed, for each team from its own calls.
    for (const team of teams) {
      const settings = team.settings.state;
      const calls = await liveCalls(team);
      for (const company of team.companies) {
        const others = othersOf(team, company.id);
        const pending = calls
          .filter((call) => {
            const held = call.state.fits.find(
              (fit) => fit.companyId === company.id,
            );
            return held === undefined || held.callVersion < call.state.version;
          })
          .map((call) => ({
            call,
            fit: codedFit(call, company.state, others),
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
        if (toRefine.length > 0 && result.stopped === undefined) {
          const open = await sendable(ports, company, team.driveId, settings);
          const profile: Material = {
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
            ].join("\n"),
          };
          for (let at = 0; at < toRefine.length; at += BATCH) {
            if (Date.parse(ports.clock.now()) - startedAt > RANK_TIME_MS) break;
            const batch = toRefine.slice(at, at + BATCH);
            const reply = await askModel(ports, {
              purpose: "RANK",
              about: company.id,
              instructions: INSTRUCTIONS,
              material: [
                profile,
                ...batch.map((each, index): Material => ({
                  kind: "CALL_FILE",
                  callId: each.call.id,
                  fileId: `c${index + 1}`,
                  name: "A call",
                  pages: [callText(each.call.state)],
                })),
              ],
              shape: Ranked,
              // A ranking quotes nothing.
              checkQuotes: (answer) => answer,
            });
            if (!reply.ok) {
              result.stopped = reply.stopped;
              break;
            }
            for (const said of reply.answer.calls) {
              const found = /^file:c(\d+)$/.exec(said?.call ?? "");
              const each =
                found === null ? undefined : batch[Number(found[1]) - 1];
              // An answer for a call that wasn't asked about, or a second one, is dropped.
              if (said === null || each === undefined || each.refined) continue;
              each.fit = refinedFit(each.fit, said);
              each.refined = true;
            }
          }
        }

        for (const [index, each] of pending.entries()) {
          if (Date.parse(ports.clock.now()) - startedAt > RANK_TIME_MS) {
            result.unranked += pending.length - index;
            break;
          }
          await write(ports, {
            do: "RUN",
            on: each.call,
            actions: [
              GrantCall.actions.setFit({
                companyId: company.id,
                ...each.fit,
                callVersion: each.call.state.version,
              }),
            ],
          });
          result.ranked++;
          if (each.refined) result.refined++;
        }
      }
    }

    // 2. Have each team's ten best unread calls read, paid by that team's drive.
    for (const team of teams) {
      const ranked = await liveCalls(team);
      team.ranked = ranked;
      const settings = team.settings.state;
      if (limitReached(settings, now)) {
        result.noReadings = "SPENDING_LIMIT";
        continue;
      }
      // Every reading would be refused the same way.
      if (result.stopped === "MODEL_REFUSED") {
        result.noReadings = "MODEL_REFUSED";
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
      const unread = ranked
        .filter(
          (call) =>
            call.state.reading === "NOT_READ" &&
            call.state.readAskedAt == null &&
            (call.state.files.length > 0 || call.state.url != null) &&
            best(call) >= 0 &&
            !settings.keptFromModels.some(
              (kept) => kept.documentId === call.id,
            ),
        )
        .toSorted((a, b) => best(b) - best(a) || a.id.localeCompare(b.id))
        .slice(0, MOST_READINGS);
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
          if (!(error instanceof WriteRejected)) throw error;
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
          const id = await write(ports, {
            do: "CREATE",
            type: TYPES.application,
            driveId: team.driveId,
            name: each.call.state.title ?? "A suggested call",
          });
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
          if (!(error instanceof WriteRejected)) throw error;
          result.failed++;
        }
      }
    }
  }

  // 5. Bring every open application up to date, by code only, in case a change was missed.
  const refresh = await refreshWhere(ports, () => true, undefined, {
    byCode: true,
  });
  return { ...result, refresh };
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
