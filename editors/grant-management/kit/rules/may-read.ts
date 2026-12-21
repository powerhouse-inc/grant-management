/**
 * Whether an AI model may read a vault note or a file. A vault note is read
 * unless a person kept it from models: the vault itself decides who sees it,
 * since every read of it is made with the reader's own access (ADR 0050). A
 * file must be labelled, not confidential, not personal, and not a CV or an
 * employment form. Anything a person kept from models is refused.
 */

export type Readable =
  | { kind: "NOTE"; id: string }
  | {
      kind: "FILE";
      id: string;
      evidenceKind: string | null | undefined;
      confidential: boolean;
      personal: boolean;
    };

export type ReadSettings = {
  keptFromModels: { documentId?: string | null; text?: string | null }[];
};

export type MayRead =
  | { allowed: true }
  | {
      allowed: false;
      why:
        "KEPT_FROM_MODELS" | "ALWAYS_PRIVATE" | "CONFIDENTIAL" | "NOT_LABELLED";
    };

export function mayRead(item: Readable, settings: ReadSettings): MayRead {
  if (settings.keptFromModels.some((kept) => kept.documentId === item.id)) {
    return { allowed: false, why: "KEPT_FROM_MODELS" };
  }
  if (item.kind === "NOTE") return { allowed: true };
  if (item.evidenceKind == null) return { allowed: false, why: "NOT_LABELLED" };
  if (item.evidenceKind === "CV" || item.evidenceKind === "EMPLOYMENT_FORM") {
    return { allowed: false, why: "ALWAYS_PRIVATE" };
  }
  if (item.confidential || item.personal)
    return { allowed: false, why: "CONFIDENTIAL" };
  return { allowed: true };
}
