/**
 * Builds a world for one proof case: an invented or the owner's company,
 * call and application, held in memory and run by the real reducers (the
 * jobs' own test world). The proofs then run the app's own jobs on it.
 */
import { CUT_OFF, PEOPLE } from "../pieces/grants/lib/tests/scene.js";
import {
  APPLICATION,
  CALL,
  COMPANY,
  COMPANY_DRIVE,
  NOW,
  OPEN,
  REF_A,
  asAlice,
  world,
  type World,
} from "../pieces/grants/lib/tests/world.js";
import { TYPES } from "../pieces/grants/lib/documents.js";
import type { ModelPort, Ports } from "../pieces/grants/lib/ports.js";
import { z } from "zod";

export const person = { kind: "PERSON" as const, seenAt: NOW };
const quote = (words: string) => ({ fileId: "f1", page: 1, words });

/** A fact on the company's file, as a person gave it. */
export const FactCase = z.object({
  key: z.string(),
  value: z.string(),
  year: z.number().int().optional(),
});

/** An award the company won before. */
export const AwardCase = z.object({
  programme: z.string(),
  project: z.string(),
  awardedOn: z.string(),
});

/** A file the company holds that a model may read: its kind and its pages. */
export const FileCase = z.object({
  id: z.string(),
  kind: z.string().default("OTHER"),
  pages: z.array(z.string()).min(1),
});

export const CompanyCase = z.object({
  name: z.string(),
  facts: z.array(FactCase).default([]),
  awards: z.array(AwardCase).default([]),
  files: z.array(FileCase).default([]),
});
export type CompanyCase = z.infer<typeof CompanyCase>;

/** Adds the company, as a person entered it, and its files. */
export function addCompany(w: World, company: CompanyCase): World {
  w.put(
    TYPES.company,
    "company",
    COMPANY_DRIVE,
    COMPANY.setFact({
      id: "fact-name",
      key: "NAME",
      value: company.name,
      source: person,
    }),
    ...company.facts.map((fact, index) =>
      COMPANY.setFact({
        id: `fact-${index + 1}`,
        key: fact.key as Parameters<typeof COMPANY.setFact>[0]["key"],
        value: fact.value,
        ...(fact.year === undefined ? {} : { year: fact.year }),
        source: person,
      }),
    ),
    ...company.awards.map((award, index) =>
      COMPANY.setAward({
        id: `award-${index + 1}`,
        programme: award.programme,
        project: award.project,
        // A day is stored as midnight UTC (ADR 0012).
        awardedOn:
          award.awardedOn.length === 10
            ? `${award.awardedOn}T00:00:00.000Z`
            : award.awardedOn,
        source: person,
      }),
    ),
  );
  for (const file of company.files) {
    w.file(
      file.id,
      { ...OPEN, kind: file.kind as typeof OPEN.kind },
      file.pages,
    );
  }
  return w;
}

type Reading = Parameters<typeof CALL.recordReading>[0];

export type CallCase = {
  title: string;
  funder: string;
  /** The call's text, by page. Every quoted word of the reading must be on page 1. */
  pages: string[];
  rule?: "ALLOWED" | "DISCLOSE" | "BANNED" | "NOT_STATED";
  conditions?: Reading["conditions"];
  requirements?: Reading["requirements"];
  criteria?: Reading["criteria"];
};

/** Adds the call, open, with its one file read into conditions, items and criteria. */
export function addCall(w: World, call: CallCase): World {
  w.put(
    TYPES.call,
    "call",
    COMPANY_DRIVE,
    CALL.setCallDetails({
      title: call.title,
      funder: call.funder,
      programme: call.title,
      externalId: "proof-call",
      summary: call.title,
      url: "https://funder.example/call",
      status: "OPEN",
      languages: ["en"],
    }),
    CALL.setCallDate({
      id: "d1",
      kind: "CUT_OFF",
      at: CUT_OFF.at,
      timeKnown: false,
      timeZone: CUT_OFF.timeZone,
      gone: false,
    }),
    CALL.addCallFile({
      id: "f1",
      name: "Call text",
      url: "https://funder.example/call.pdf",
    }),
    CALL.setFileCopy({
      id: "f1",
      copy: REF_A,
      pages: call.pages.length,
      copiedAt: NOW,
    }),
  ).pages("call", "f1", call.pages);
  w.act("call", CALL.setCallAiRule({ rule: call.rule ?? "ALLOWED" }));
  return w.act(
    "call",
    CALL.recordReading({
      conditions: call.conditions ?? [],
      requirements: call.requirements ?? [],
      criteria: call.criteria ?? [],
      readWith: "main-model-1",
    }),
  );
}

/** A condition of the call, quoted from page 1. */
export const conditionOf = (
  id: string,
  condition: {
    number: string;
    text: string;
    checkedBy: Reading["conditions"][number]["checkedBy"];
    test?: Reading["conditions"][number]["test"];
    words?: string;
  },
): Reading["conditions"][number] => ({
  id,
  number: condition.number,
  text: condition.text,
  appliesTo: "EVERYONE",
  checkedBy: condition.checkedBy,
  ...(condition.test == null ? {} : { test: condition.test }),
  source: quote(condition.words ?? condition.text),
});

/** An item the call asks for, quoted from page 1. */
export const requirementOf = (
  id: string,
  item: {
    number: string;
    text: string;
    kind?: Reading["requirements"][number]["kind"];
    limit?: number;
    limitUnit?: "CHARACTERS" | "WORDS" | "PAGES";
  },
): Reading["requirements"][number] => ({
  id,
  number: item.number,
  text: item.text,
  kind: item.kind ?? "ANSWER",
  mandatory: true,
  ...(item.limit === undefined ? {} : { limit: item.limit }),
  ...(item.limitUnit === undefined ? {} : { limitUnit: item.limitUnit }),
  formats: [],
  source: quote(item.text),
});

/** The company's application to the call, as it is being considered. */
export function addApplication(w: World): World {
  return w.put(
    TYPES.application,
    "application",
    COMPANY_DRIVE,
    APPLICATION.setCall({
      callId: "call",
      companyId: "company",
      role: "ALONE",
      people: PEOPLE,
      cutOff: CUT_OFF,
      decideBy: "2027-05-20T00:00:00.000Z",
    }),
  );
}

/**
 * Moves the application on to being prepared, by a person: its rows follow
 * the call's items, the reading is confirmed, the decision is go and a
 * decider allows AI.
 */
export function prepare(w: World): World {
  const call = w.call("call");
  const version = call.version;
  return w.act(
    "application",
    APPLICATION.syncCall({
      callVersion: version,
      requirements: call.requirements.map((each) => ({
        id: each.id,
        rowId: `row-${each.id}`,
        mandatory: each.mandatory,
        gone: false,
        changedIn: version,
      })),
      conditions: call.conditions.map((each) => ({
        id: each.id,
        gone: false,
        changedIn: version,
      })),
    }),
    asAlice(APPLICATION.confirmReading({ callVersion: version, at: NOW })),
    asAlice(APPLICATION.decide({ go: true, reason: "A proof case.", at: NOW })),
    asAlice(APPLICATION.setAiRule({ rule: "ALLOWED" })),
  );
}

/** The world's ports, with a real model in place of the stand-in when one is given. */
export const portsWith = (w: World, model?: ModelPort): Ports =>
  model === undefined ? w.ports : { ...w.ports, model };

export { world, type World };
