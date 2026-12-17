/**
 * What the Grant Call tests share: the version under test, a way to run
 * several actions, and an invented call. Nothing here is a real funder.
 */
import { GrantCallV1 } from "../../index.js";

export const { actions, reducer, utils } = GrantCallV1;
export type Doc = ReturnType<typeof utils.createDocument>;
type AnyAction = Parameters<typeof reducer>[1];

/** Applies the actions in order to a document, a new one by default. */
export function run(first: Doc | AnyAction, ...rest: AnyAction[]): Doc {
  const [document, list] =
    "header" in first
      ? [first, rest]
      : [utils.createDocument(), [first, ...rest]];
  return list.reduce((each, action) => reducer(each, action), document);
}

export const last = (document: Doc) => document.operations.global.at(-1);

export const COPY_A = `attachment://v1:${"a".repeat(64)}` as const;
export const COPY_B = `attachment://v1:${"b".repeat(64)}` as const;

export const MONDAY = "2027-03-01T09:00:00.000Z";
export const TUESDAY = "2027-03-02T09:00:00.000Z";
export const WEDNESDAY = "2027-03-03T09:00:00.000Z";

/** The call's text, as a file with a link. */
export const guide = {
  id: "file-guide",
  name: "Open Tools Round 3: guide for applicants",
  url: "https://northwind.example/calls/open-tools-3/guide.pdf",
};

export function quote(words: string, page = 4) {
  return { fileId: guide.id, page, words };
}

export function condition(number: string, text = `Condition ${number}`) {
  return {
    id: `condition-${number}`,
    number,
    text,
    appliesTo: "EVERYONE" as const,
    checkedBy: "REGISTER" as const,
    source: quote(text),
  };
}

export function requirement(number: string, text = `Required item ${number}`) {
  return {
    id: `requirement-${number}`,
    number,
    text,
    kind: "ANSWER" as const,
    mandatory: true,
    formats: [],
    source: quote(text),
  };
}

export function criterion(number: string, name = `Criterion ${number}`) {
  return {
    id: `criterion-${number}`,
    number,
    name,
    source: quote(name),
  };
}

/** A reading with nothing in it, to build on. */
export const nothingRead = {
  conditions: [],
  requirements: [],
  criteria: [],
  readWith: "reader-model-1",
};

/** A call that has its guide and one reading of two items in each list. */
export function readCall(): Doc {
  return run(
    actions.addCallFile(guide),
    actions.setFileCopy({
      id: guide.id,
      copy: COPY_A,
      pages: 12,
      copiedAt: MONDAY,
    }),
    actions.requestReading({ at: MONDAY }),
    actions.recordReading({
      conditions: [condition("1.1"), condition("1.2")],
      requirements: [requirement("2.1"), requirement("2.2")],
      criteria: [criterion("3.1"), criterion("3.2")],
      readWith: "reader-model-1",
    }),
  );
}
