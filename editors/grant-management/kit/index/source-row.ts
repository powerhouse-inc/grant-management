/**
 * What the index keeps of a source. A source has failed while it is active
 * and its last check left a problem. A check that found nothing is a
 * problem too: an empty list usually means the page changed, not that the
 * funder has no calls.
 */

export type IndexSourceState = {
  title?: string | null;
  url?: string | null;
  reader?: string | null;
  gives: string;
  active: boolean;
  lastCheckAt?: string | null;
  lastGoodAt?: string | null;
  lastGoodCount?: number | null;
  problem?: string | null;
};

export type SourceRow = {
  title: string | null;
  url: string | null;
  reader: string | null;
  gives: string;
  active: boolean;
  lastCheckAt: string | null;
  lastGoodAt: string | null;
  lastGoodCount: number | null;
  problem: string | null;
  failed: boolean;
};

export function sourceRow(state: IndexSourceState): SourceRow {
  const problem = state.problem ?? null;
  return {
    title: state.title ?? null,
    url: state.url ?? null,
    reader: state.reader ?? null,
    gives: state.gives,
    active: state.active,
    lastCheckAt: state.lastCheckAt ?? null,
    lastGoodAt: state.lastGoodAt ?? null,
    lastGoodCount: state.lastGoodCount ?? null,
    problem,
    failed: state.active && problem !== null,
  };
}
