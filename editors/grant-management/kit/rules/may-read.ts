/**
 * Whether an AI model may read a vault note or a file. A note needs every
 * one of its topics approved, and a note without topics is never read. A file
 * must be labelled, not confidential, not personal, and not a CV or an
 * employment form. Anything a person kept from models is refused.
 */

export type Readable =
  | { kind: "NOTE"; id: string; topics: string[] }
  | {
      kind: "FILE";
      id: string;
      evidenceKind: string | null | undefined;
      confidential: boolean;
      personal: boolean;
    };

export type ReadSettings = {
  approvedTopics: string[];
  keptFromModels: { documentId?: string | null; text?: string | null }[];
};

export type MayRead =
  | { allowed: true }
  | { allowed: false; why: "TOPIC_NOT_APPROVED"; topics: string[] }
  | {
      allowed: false;
      why:
        | "NO_TOPICS"
        | "KEPT_FROM_MODELS"
        | "ALWAYS_PRIVATE"
        | "CONFIDENTIAL"
        | "NOT_LABELLED";
    };

const topic = (name: string) => name.trim().toLowerCase();

export function mayRead(item: Readable, settings: ReadSettings): MayRead {
  if (settings.keptFromModels.some((kept) => kept.documentId === item.id)) {
    return { allowed: false, why: "KEPT_FROM_MODELS" };
  }
  if (item.kind === "NOTE") {
    if (item.topics.length === 0) return { allowed: false, why: "NO_TOPICS" };
    const approved = new Set(settings.approvedTopics.map(topic));
    const blocked = item.topics.filter((each) => !approved.has(topic(each)));
    return blocked.length === 0
      ? { allowed: true }
      : { allowed: false, why: "TOPIC_NOT_APPROVED", topics: blocked };
  }
  if (item.evidenceKind == null) return { allowed: false, why: "NOT_LABELLED" };
  if (item.evidenceKind === "CV" || item.evidenceKind === "EMPLOYMENT_FORM") {
    return { allowed: false, why: "ALWAYS_PRIVATE" };
  }
  if (item.confidential || item.personal)
    return { allowed: false, why: "CONFIDENTIAL" };
  return { allowed: true };
}
