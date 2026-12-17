/**
 * What approving a vault topic would open to AI. A note is readable only
 * when every one of its topics is approved, so one topic rarely opens all of
 * its notes: the rest stay closed behind other topics. This works that out
 * for a decider before they approve, from the vault's list of notes.
 *
 * Whether a note is readable is always `mayRead`'s answer. Nothing here
 * decides that a second time, and nothing here holds a note's text.
 */
import { mayRead } from "../../kit/rules/may-read.js";
import type { ReadSettings } from "../../kit/rules/may-read.js";

/** A node of the vault's graph, as its query gives it. */
export type VaultNode = {
  documentId: string;
  title?: string | null;
  status?: string | null;
  noteType?: string | null;
  topics?: readonly string[] | null;
};

/** Maps of content, scopes of work and work breakdowns are not notes. */
const NOT_NOTES = ["MOC", "SCOPE", "WBS"];

/** How many titles a topic shows as examples. */
const EXAMPLES = 5;
/** How many other topics a topic names as still blocking its notes. */
const BLOCKERS = 3;

export type ApprovedTopic = {
  topic: string;
  /** Notes that carry this topic. Zero means no note has it: perhaps a typing mistake. */
  notes: number;
  /** Of those, the notes AI may read now. */
  open: number;
};

export type UnapprovedTopic = {
  topic: string;
  /** Closed notes that carry this topic. */
  notes: number;
  /** How many of them approving this topic alone would open. */
  wouldOpen: number;
  /** How many would stay closed, behind other topics. */
  stillClosed: number;
  /** The other topics that keep those closed, the most common first. */
  blockedBy: { topic: string; notes: number }[];
  /** Titles of a few notes it would open. Titles only, never text. */
  examples: string[];
};

export type TopicReport = {
  /** Every note in the vault. */
  notes: number;
  /** Notes AI may read now. */
  open: number;
  /** Notes without a topic. No approval ever opens them. */
  withoutTopics: number;
  /** Notes a person kept from models. No approval opens them either. */
  kept: number;
  approved: ApprovedTopic[];
  /** Topics that close at least one note, the ones that would open most first. */
  unapproved: UnapprovedTopic[];
};

const keyOf = (topic: string) => topic.trim().toLowerCase();

/** The nodes that are notes. */
export function notesOf(nodes: readonly VaultNode[]): VaultNode[] {
  return nodes.filter(
    (node) => !NOT_NOTES.includes((node.status ?? "").trim().toUpperCase()),
  );
}

export function topicReport(
  nodes: readonly VaultNode[],
  settings: ReadSettings,
): TopicReport {
  const notes = notesOf(nodes);
  let open = 0;
  let withoutTopics = 0;
  let kept = 0;

  const approved = new Map<string, ApprovedTopic>();
  for (const topic of settings.approvedTopics) {
    if (!approved.has(keyOf(topic))) {
      approved.set(keyOf(topic), { topic, notes: 0, open: 0 });
    }
  }

  type Closed = { note: VaultNode; blocked: string[] };
  const closedBy = new Map<string, { topic: string; closed: Closed[] }>();

  for (const note of notes) {
    const topics = [...(note.topics ?? [])];
    const answer = mayRead(
      { kind: "NOTE", id: note.documentId, topics },
      settings,
    );
    if (answer.allowed) open += 1;
    else if (answer.why === "NO_TOPICS") withoutTopics += 1;
    else if (answer.why === "KEPT_FROM_MODELS") kept += 1;

    for (const key of new Set(topics.map(keyOf))) {
      const entry = approved.get(key);
      if (entry === undefined) continue;
      entry.notes += 1;
      if (answer.allowed) entry.open += 1;
    }

    if (answer.allowed || answer.why !== "TOPIC_NOT_APPROVED") continue;
    const closed: Closed = { note, blocked: answer.topics };
    for (const topic of answer.topics) {
      const entry = closedBy.get(keyOf(topic)) ?? { topic, closed: [] };
      // A note that names a topic twice still counts once.
      if (!entry.closed.includes(closed)) entry.closed.push(closed);
      closedBy.set(keyOf(topic), entry);
    }
  }

  const unapproved = [...closedBy.values()].map(({ topic, closed }) => {
    const withThis: ReadSettings = {
      ...settings,
      approvedTopics: [...settings.approvedTopics, topic],
    };
    const opened: VaultNode[] = [];
    const others = new Map<string, { topic: string; notes: number }>();
    for (const { note } of closed) {
      const after = mayRead(
        {
          kind: "NOTE",
          id: note.documentId,
          topics: [...(note.topics ?? [])],
        },
        withThis,
      );
      if (after.allowed) {
        opened.push(note);
        continue;
      }
      if (after.why !== "TOPIC_NOT_APPROVED") continue;
      for (const key of new Set(after.topics.map(keyOf))) {
        const name = after.topics.find((each) => keyOf(each) === key) as string;
        const other = others.get(key) ?? { topic: name, notes: 0 };
        other.notes += 1;
        others.set(key, other);
      }
    }
    return {
      topic,
      notes: closed.length,
      wouldOpen: opened.length,
      stillClosed: closed.length - opened.length,
      blockedBy: [...others.values()]
        .sort((a, b) => b.notes - a.notes || a.topic.localeCompare(b.topic))
        .slice(0, BLOCKERS),
      examples: opened
        .map((note) => (note.title ?? "").trim())
        .filter((title) => title !== "")
        .slice(0, EXAMPLES),
    };
  });

  unapproved.sort(
    (a, b) =>
      b.wouldOpen - a.wouldOpen ||
      b.notes - a.notes ||
      a.topic.localeCompare(b.topic),
  );

  return {
    notes: notes.length,
    open,
    withoutTopics,
    kept,
    approved: [...approved.values()],
    unapproved,
  };
}

/** The topics whose name holds the words typed, for the list's filter. */
export function filterTopics<Topic extends { topic: string }>(
  topics: readonly Topic[],
  text: string,
): Topic[] {
  const wanted = keyOf(text);
  if (wanted === "") return [...topics];
  return topics.filter((each) => keyOf(each.topic).includes(wanted));
}
