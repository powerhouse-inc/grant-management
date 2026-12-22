/**
 * What a person reviews when a job proposes a company's profile: every line
 * with what would change about it. What they confirm is the lines they kept,
 * in their own wording where they changed it.
 */
import type { CompanyDocument } from "./companies.js";

type CompanyState = CompanyDocument["state"]["global"];
export type Profile = NonNullable<CompanyState["profile"]>;
export type ProfileLine = Profile["lines"][number];
export type ProfileKind = ProfileLine["kind"];

/** The order a person reads them in. */
export const PROFILE_KINDS: readonly ProfileKind[] = [
  "BUILDS",
  "DONE",
  "PLANS",
];

export type DraftLine = {
  line: ProfileLine;
  text: string;
  keep: boolean;
  /** GONE: a confirmed line the proposal leaves out. */
  change: "NEW" | "CHANGED" | "GONE" | "SAME";
  /** What a changed line said before. */
  before: string | null;
};

/** The lines to review: what changes first, then what stays. */
export function draftOf(
  confirmed: readonly ProfileLine[],
  proposed: readonly ProfileLine[],
): DraftLine[] {
  const before = new Map(confirmed.map((line) => [line.id, line]));
  const after = new Set(proposed.map((line) => line.id));
  const drafts = proposed.map((line): DraftLine => {
    const held = before.get(line.id);
    const change =
      held === undefined
        ? "NEW"
        : held.text === line.text && held.kind === line.kind
          ? "SAME"
          : "CHANGED";
    return {
      line,
      text: line.text,
      keep: true,
      change,
      before: change === "CHANGED" && held !== undefined ? held.text : null,
    };
  });
  const gone = confirmed
    .filter((line) => !after.has(line.id))
    .map((line): DraftLine => ({
      line,
      text: line.text,
      keep: false,
      change: "GONE",
      before: null,
    }));
  const all = [...drafts, ...gone];
  return [
    ...all.filter((each) => each.change !== "SAME"),
    ...all.filter((each) => each.change === "SAME"),
  ];
}

/** The lines a person confirms: the ones they kept that still say something. */
export function linesOf(drafts: readonly DraftLine[]): ProfileLine[] {
  return PROFILE_KINDS.flatMap((kind) =>
    drafts
      .filter(
        (each) =>
          each.keep && each.line.kind === kind && each.text.trim() !== "",
      )
      .map((each) => ({ ...each.line, text: each.text.trim() })),
  );
}

/** A line a person writes themselves: they are its source. */
export function ownLine(
  id: string,
  kind: ProfileKind,
  seenAt: string,
): DraftLine {
  return {
    line: {
      id,
      kind,
      text: "",
      sources: [
        {
          kind: "PERSON",
          documentId: null,
          fileId: null,
          url: null,
          page: null,
          quote: null,
          seenAt,
        },
      ],
    },
    text: "",
    keep: true,
    change: "NEW",
    before: null,
  };
}
