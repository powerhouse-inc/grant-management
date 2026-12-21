import { createContext, useState, type ReactNode } from "react";
import type { Row } from "../../lib/application/types.js";
import type { StatementDraft } from "../../lib/application/rows.js";

export type Edit = {
  base: Row;
  drafts: (StatementDraft & { key: string })[];
  evidenceIds: string[];
};
type Draft = { edit?: Edit; answer?: { base: Row; text: string } };
type Drafts = Map<string, Draft>;
type Update = (key: string, change: Partial<Draft>) => void;

export function changedDrafts(
  before: Drafts,
  key: string,
  change: Partial<Draft>,
) {
  const next = new Map(before);
  const draft = { ...before.get(key), ...change };
  if (draft.edit || draft.answer) next.set(key, draft);
  else next.delete(key);
  return next;
}
export function draftKey(applicationId: string, rowId: string) {
  return JSON.stringify([applicationId, rowId]);
}
export const DraftContext = createContext<{ drafts: Drafts; update: Update }>({
  drafts: new Map(),
  update: () => {},
});
// Mounted above navigation and keyed by drive and signed-in person.
export function RowDrafts({ children }: { children: ReactNode }) {
  const [drafts, setDrafts] = useState<Drafts>(() => new Map());
  const update: Update = (key, change) =>
    setDrafts((before) => changedDrafts(before, key, change));
  return (
    <DraftContext.Provider value={{ drafts, update }}>
      {children}
    </DraftContext.Provider>
  );
}
