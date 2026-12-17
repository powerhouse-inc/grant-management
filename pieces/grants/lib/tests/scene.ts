/**
 * A scene for the tests of the jobs that work on an application: one
 * invented company, one invented call that was read, and one application
 * of the company to that call. Each part can be changed by the test.
 */
import { ALICE } from "../../../../tests/support/signed.js";
import { TYPES } from "../documents.js";
import type { Ports } from "../ports.js";
import {
  APPLICATION,
  CALL,
  CALLS_DRIVE,
  COMPANY,
  COMPANY_DRIVE,
  NOW,
  REF_A,
  asAlice,
  world,
  type World,
} from "./world.js";

export const PEOPLE = [
  { address: ALICE, name: "Alice Example", mayDecide: true },
];

/** The call's one file, as its pages. Every quoted word of the call is on page 1. */
export const CALL_PAGE = [
  "Northwind Fund, call for clean energy storage pilots.",
  "1. Applicants must be registered in Slovenia or Austria.",
  "2. Applicants declare that they are not in financial difficulty.",
  "3. Applicants show a letter of support from a pilot site.",
  "A. Describe the pilot in at most 300 characters.",
  "B. Attach the extract from the business register.",
  "C. Sign the declaration of honour.",
  "D. Give the budget.",
  "Award criterion: Excellence, 50 points.",
].join("\n");

const quote = (words: string) => ({ fileId: "f1", page: 1, words });
const person = { kind: "PERSON" as const, seenAt: NOW };

export const CUT_OFF = {
  dateId: "d1",
  at: "2027-06-10T00:00:00.000Z",
  timeKnown: false,
  timeZone: "Europe/Brussels",
};

type Rule = "ALLOWED" | "DISCLOSE" | "BANNED" | "NOT_STATED";

export type SceneOptions = {
  /** The funder's rule on AI. Left out, the call's rule is not known yet. */
  callRule?: Rule | null;
  /** The country in the company's facts. Null leaves the fact out. */
  country?: string | null;
  /** How far the application has come. */
  stage?: "CONSIDERING" | "PREPARING";
  /** What a decider set on the application. */
  applicationRule?: Exclude<Rule, "NOT_STATED">;
  /** Whether the brief is written and confirmed. */
  brief?: boolean;
  /** Details of the call to set before the application is matched to it. */
  callDetails?: Parameters<typeof CALL.setCallDetails>[0];
};

/** A company with a name, a main activity and a country, all given by a person. */
export function withCompany(
  w: World,
  id = "company",
  country: string | null = "SI",
): World {
  w.put(
    TYPES.company,
    id,
    COMPANY_DRIVE,
    COMPANY.setFact({
      id: `${id}-name`,
      key: "NAME",
      value: "Northwind Storage d.o.o.",
      source: person,
    }),
    COMPANY.setFact({
      id: `${id}-activity`,
      key: "MAIN_ACTIVITY",
      value: "Battery storage systems for clean energy grids",
      source: person,
    }),
  );
  if (country !== null) {
    w.act(
      id,
      COMPANY.setFact({
        id: `${id}-country`,
        key: "COUNTRY",
        value: country,
        source: person,
      }),
    );
  }
  return w;
}

/** A call that is open, has one file with text, and was read into numbered items. */
export function withCall(
  w: World,
  id = "call",
  rule: Rule | null = "ALLOWED",
): World {
  w.put(
    TYPES.call,
    id,
    CALLS_DRIVE,
    CALL.setCallDetails({
      title: "Clean energy storage pilots",
      funder: "Northwind Fund",
      programme: "Energy Pilots",
      externalId: `NF-2027-${id}`,
      summary: "Funding for pilots of battery storage in clean energy grids.",
      url: "https://fund.example/calls/storage",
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
      url: "https://fund.example/calls/storage.pdf",
    }),
    CALL.setFileCopy({ id: "f1", copy: REF_A, pages: 1, copiedAt: NOW }),
  ).pages(id, "f1", [CALL_PAGE]);
  if (rule !== null) w.act(id, CALL.setCallAiRule({ rule }));
  return w.act(
    id,
    CALL.recordReading({
      conditions: [
        {
          id: "c1",
          number: "1",
          text: "Applicants must be registered in Slovenia or Austria.",
          appliesTo: "EVERYONE",
          checkedBy: "REGISTER",
          test: { fact: "COUNTRY", op: "ONE_OF", values: ["SI", "AT"] },
          source: quote("registered in Slovenia or Austria"),
        },
        {
          id: "c2",
          number: "2",
          text: "Applicants declare that they are not in financial difficulty.",
          appliesTo: "EVERYONE",
          checkedBy: "DECLARATION",
          source: quote("not in financial difficulty"),
        },
        {
          id: "c3",
          number: "3",
          text: "Applicants show a letter of support from a pilot site.",
          appliesTo: "EVERYONE",
          checkedBy: "DOCUMENT",
          source: quote("letter of support from a pilot site"),
        },
      ],
      requirements: [
        {
          id: "r1",
          number: "A",
          text: "Describe the pilot in at most 300 characters.",
          kind: "ANSWER",
          mandatory: true,
          limit: 300,
          limitUnit: "CHARACTERS",
          formats: [],
          source: quote("Describe the pilot"),
        },
        {
          id: "r2",
          number: "B",
          text: "Attach the extract from the business register.",
          kind: "DOCUMENT",
          mandatory: true,
          formats: [],
          source: quote("extract from the business register"),
        },
        {
          id: "r3",
          number: "C",
          text: "Sign the declaration of honour.",
          kind: "DECLARATION",
          mandatory: true,
          formats: [],
          source: quote("declaration of honour"),
        },
        {
          id: "r4",
          number: "D",
          text: "Give the budget.",
          kind: "BUDGET",
          mandatory: false,
          formats: [],
          source: quote("Give the budget"),
        },
      ],
      criteria: [
        {
          id: "k1",
          number: "I",
          name: "Excellence",
          maxPoints: 50,
          source: quote("Excellence, 50 points"),
        },
      ],
      readWith: "main-model-1",
    }),
  );
}

export const BRIEF = {
  name: "Grid battery pilot",
  problem: "Small grids lose solar power at noon.",
  work: "We install a 2 MWh battery at one site and measure it for a year.",
  result: "A tested design that other grids can copy.",
  months: 12,
};

/** The rows a refresh gives the application, by the letter of the item each answers. */
export const ROWS = { A: "row-a", B: "row-b", C: "row-c", D: "row-d" };

/**
 * A company, a call and an application of the company to the call. The
 * application is matched to the call by hand here, so a test of another job
 * doesn't depend on Refresh.
 */
export function scene(options: SceneOptions = {}): World {
  const w = withCall(
    withCompany(world(), "company", options.country),
    "call",
    options.callRule === undefined ? "ALLOWED" : options.callRule,
  );
  if (options.callDetails !== undefined) {
    w.act("call", CALL.setCallDetails(options.callDetails));
  }
  w.put(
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
  if (options.stage !== "PREPARING") return w;
  const version = w.call("call").version;
  w.act(
    "application",
    APPLICATION.syncCall({
      callVersion: version,
      requirements: [
        ["r1", ROWS.A, true],
        ["r2", ROWS.B, true],
        ["r3", ROWS.C, true],
        ["r4", ROWS.D, false],
      ].map(([id, rowId, mandatory]) => ({
        id: id as string,
        rowId: rowId as string,
        mandatory: mandatory as boolean,
        gone: false,
        changedIn: version,
      })),
      conditions: ["c1", "c2", "c3"].map((id) => ({
        id,
        gone: false,
        changedIn: version,
      })),
    }),
    asAlice(APPLICATION.confirmReading({ callVersion: version, at: NOW })),
    asAlice(APPLICATION.decide({ go: true, reason: "A good fit.", at: NOW })),
  );
  if (options.applicationRule !== undefined) {
    w.act(
      "application",
      asAlice(APPLICATION.setAiRule({ rule: options.applicationRule })),
    );
  }
  if (options.brief !== false) {
    w.act(
      "application",
      asAlice(APPLICATION.setBrief(BRIEF)),
      asAlice(APPLICATION.confirmBrief({})),
    );
  }
  return w;
}

/** A row of the application, by its id. */
export function rowOf(w: World, rowId: string, id = "application") {
  const row = w.application(id).rows.find((each) => each.id === rowId);
  if (row === undefined) throw new Error(`No row ${rowId}.`);
  return row;
}

/** Takes an application that is being prepared to submitted: every row settled, checked, packed and sent. */
export function submit(w: World, id = "application"): World {
  const person = { kind: "PERSON" as const, seenAt: NOW };
  for (const rowId of [ROWS.A, ROWS.B, ROWS.C]) {
    w.act(
      id,
      asAlice(
        APPLICATION.writeRow({
          rowId,
          statements: [{ id: `s-${rowId}`, text: "Done.", sources: [person] }],
          // The files a test put on the row stay on it.
          evidenceIds: rowOf(w, rowId, id).evidenceIds,
        }),
      ),
      asAlice(APPLICATION.confirmRow({ rowId })),
    );
  }
  return w.act(
    id,
    asAlice(APPLICATION.skipRow({ rowId: ROWS.D })),
    APPLICATION.recordChecks({ findings: [], at: NOW }),
    asAlice(
      APPLICATION.addPackage({
        id: "pkg-submit",
        purpose: "SUBMIT",
        file: { ref: REF_A, name: "package.zip", mimeType: "application/zip" },
        personalFileIds: [],
        builtAt: NOW,
        callVersion: w.application(id).callVersion,
      }),
    ),
    asAlice(
      APPLICATION.markSubmitted({
        packageId: "pkg-submit",
        at: NOW,
        reference: "REF-1",
      }),
    ),
  );
}

/** The world's ports, with a server that fails when a job writes the named operation. */
export function brokenOn(w: World, operation: string): Ports {
  return {
    ...w.ports,
    writer: {
      ...w.ports.writer,
      execute: (id, actions) =>
        actions.some((each) => each.type === operation)
          ? Promise.reject(new Error("The server is gone."))
          : w.ports.writer.execute(id, actions),
    },
  };
}
