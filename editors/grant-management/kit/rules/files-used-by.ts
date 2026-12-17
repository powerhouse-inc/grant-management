/**
 * Which files an application uses, and how, for the deletion rule. The
 * Clean up job and the Company screen both read it here, so the screen never
 * promises a deletion day the job doesn't keep.
 */
import type { FileUse } from "./delete-on.js";
import type { RuleStage } from "./types.js";

type Cited = {
  sources?: readonly { documentId?: string | null }[] | null;
};

/** What an application holds that can point at a file. */
export type FileHolder = {
  rows: readonly {
    evidenceIds?: readonly string[] | null;
    statements?: readonly Cited[] | null;
  }[];
  judgements?: readonly Cited[] | null;
  packages?: readonly { personalFileIds?: readonly string[] | null }[] | null;
  result?: { letterId?: string | null } | null;
};

/** The stages in which an application is still being worked on. */
export const OPEN_STAGES: readonly RuleStage[] = [
  "CONSIDERING",
  "PREPARING",
  "SUBMITTED",
  "ANSWERING",
];

/** Every file an application points at: rows, the sources of statements and judgements, packages and the result's letter. */
export function filesUsedBy(application: FileHolder): Set<string> {
  const cited = [
    ...application.rows.flatMap((row) => row.statements ?? []),
    ...(application.judgements ?? []),
  ].flatMap((each) => each.sources ?? []);
  return new Set(
    [
      ...application.rows.flatMap((row) => row.evidenceIds ?? []),
      ...(application.packages ?? []).flatMap(
        (each) => each.personalFileIds ?? [],
      ),
      ...cited.map((source) => source.documentId),
      application.result?.letterId,
    ].filter((id): id is string => typeof id === "string"),
  );
}

/** How one application uses a file. It counts as open when its stage or a missing closing day says so. */
export function fileUseOf(application: {
  id: string;
  stage?: string | null;
  closedOn?: string | null;
  keepFilesUntil?: string | null;
  result?: { funded?: boolean | null } | null;
}): FileUse {
  const open =
    application.stage != null &&
    (OPEN_STAGES as readonly string[]).includes(application.stage);
  return {
    applicationId: application.id,
    closedOn: open ? null : (application.closedOn ?? null),
    funded: application.result?.funded === true,
    keepFilesUntil: application.keepFilesUntil ?? null,
  };
}
