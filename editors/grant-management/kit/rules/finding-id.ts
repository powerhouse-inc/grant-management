import type { CodeFinding } from "./check-budget.js";
/** A short, stable fingerprint of a text (FNV-1a, 32 bits). Not a secret. */
function fingerprint(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

/**
 * The id of a coded finding. The same fault on the same row gets the same
 * id on every run, so a finding that a person dismissed stays dismissed
 * when the checks run again. The text is part of it, because the text names
 * the file or the amount the fault is about.
 */
export function codedFindingId(finding: CodeFinding): string {
  const row = finding.rowId ?? "all";
  return `code-${finding.check}-${row}-${fingerprint(finding.text)}`;
}

export type CheckFindingInput = {
  id: string;
  check: string;
  blocks: boolean;
  rowId?: string | null;
  text: string;
};

/**
 * The findings of a run, as `recordChecks` takes them. Two findings that
 * would share an id, such as two files with the same name and the same
 * fault, get a counter so that neither is lost.
 */
export function toCheckFindings(
  findings: readonly CodeFinding[],
): CheckFindingInput[] {
  const seen = new Map<string, number>();
  return findings.map((finding) => {
    const base = codedFindingId(finding);
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    return {
      id: count === 1 ? base : `${base}-${count}`,
      check: finding.check,
      blocks: finding.blocks,
      rowId: finding.rowId,
      text: finding.text,
    };
  });
}
