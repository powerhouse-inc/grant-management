/**
 * The vault port: reads notes of the knowledge vault over GraphQL. It holds
 * only fixed read queries and no mutation, so it has no way to change the
 * vault. Without a vault address in the connection, it finds nothing.
 *
 * A vault indexes more than its notes: maps of content, research claims,
 * tensions, observations, scopes and work breakdowns live in the same graph.
 * Every record this port returns has passed `isVaultNote`, so a job can never
 * offer a draft, an archived note, a claim or another record to a model as a
 * vault note.
 *
 * Search asks by meaning first, then by words. A vault without embeddings
 * falls back inside its own server to a literal whole-phrase substring
 * search, which finds nothing for a legal name with a suffix ("Northwind
 * Tools d.o.o.") or for a question combined with a brief name. So the port
 * also asks for the cleaned phrase and its useful words in the same request,
 * and ranks what comes back: phrase matches first, then notes matching more
 * of the asked words.
 */
import { z } from "zod";
import {
  VAULT_PLAN_STATUS,
  isVaultNote,
  isVaultPlan,
} from "../../../../editors/grant-management/kit/rules/vault-note.js";
import type { VaultNote, VaultPort } from "../ports.js";
import type { Fetch } from "./http.js";

/** Notes asked about in one request at most. */
const BATCH = 25;

const FIELDS = "documentId title content topics documentType status";

const Node = z.object({
  documentId: z.string(),
  title: z.string().nullish(),
  content: z.string().nullish(),
  topics: z.array(z.string()).nullish(),
  documentType: z.string().nullish(),
  status: z.string().nullish(),
  createdAt: z.string().nullish(),
});

type GraphNode = z.infer<typeof Node>;

const Answer = z.object({
  data: z.record(z.string(), z.unknown()).nullish(),
  errors: z.array(z.object({ message: z.string() })).nullish(),
});

const toNote = (node: GraphNode): VaultNote => ({
  id: node.documentId,
  title: node.title ?? "",
  topics: node.topics ?? [],
  text: node.content ?? "",
  ...(isVaultPlan(node) ? { plan: true } : {}),
});

const eligible = (node: GraphNode): boolean => isVaultNote(node);

const Link = z.object({
  linkType: z.string().nullish(),
  targetDocumentId: z.string().nullish(),
  targetTitle: z.string().nullish(),
});

/**
 * The source a note was derived from: its id and the title the link carries.
 * A vault indexes notes, not sources, so a link to a source usually comes
 * with no title; `sourceTitles` then names it.
 */
function derivedFrom(links: unknown): {
  id: string | null;
  title: string | null;
} {
  const parsed = z.array(Link).safeParse(links);
  const link = parsed.success
    ? parsed.data.find((each) => each.linkType === "DERIVED_FROM")
    : undefined;
  const title = link?.targetTitle?.trim() ?? "";
  const id = link?.targetDocumentId?.trim() ?? "";
  return { id: id === "" ? null : id, title: title === "" ? null : title };
}

/** What other notes say about this one, from the links into it and out of it. */
function doubtOf(into: unknown, out: unknown): VaultNote["doubt"] {
  const types = (links: unknown) => {
    const parsed = z.array(Link).safeParse(links);
    return parsed.success ? parsed.data.map((each) => each.linkType) : [];
  };
  const [back, forward] = [types(into), types(out)];
  if (back.includes("SUPERSEDES")) return "REPLACED";
  // Either side of a contradiction is disputed.
  return [...back, ...forward].includes("CONTRADICTS") ? "DISPUTED" : null;
}

const SourceRows = z.array(
  z.object({ documentId: z.string(), title: z.string().nullish() }),
);

const readNodes = (value: unknown): GraphNode[] => {
  const nodes = z.array(Node).nullish().parse(value);
  return (nodes ?? []).filter(eligible);
};

/** A GraphQL answer, from the vault over HTTP or from this Switchboard. */
type VaultAnswer = {
  data?: Record<string, unknown> | null;
  errors?: { message: string }[];
};

/**
 * How the jobs reach the knowledge vault. With an address and a key: over
 * HTTP, a vault on another Switchboard. Otherwise through `inHost`: the
 * vault's subgraph on this Switchboard, asked as the run's user, so no key
 * is needed. Neither: no job reads vault notes.
 */
export type VaultAccess = {
  url?: string | null;
  key?: string | null;
  inHost?: (
    query: string,
    variables: Record<string, string | number>,
  ) => Promise<VaultAnswer>;
};

/** The vault's subgraph, as the Switchboard registers it: the name today, then the one before Knowledge Note 1.0.55. */
export const VAULT_SUBGRAPHS = ["knowledge-graph", "knowledgeGraph"] as const;

/** A Switchboard without the vault installed: read as no vault, not as a failure. */
const NO_VAULT_HERE = /unknown subgraph|is not registered|has no handler/i;

/** Asks the vault on this Switchboard under each name it has had, until one answers. */
export function askVaultHere(
  ask: (subgraph: string) => Promise<VaultAnswer>,
): Promise<VaultAnswer> {
  const [today, before] = VAULT_SUBGRAPHS;
  return ask(today).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    if (!NO_VAULT_HERE.test(message)) throw error;
    return ask(before);
  });
}

/** Words that say nothing about which note matches. */
const STOPWORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "been",
  "being",
  "but",
  "by",
  "can",
  "could",
  "did",
  "do",
  "does",
  "doing",
  "for",
  "from",
  "had",
  "has",
  "have",
  "having",
  "he",
  "her",
  "here",
  "hers",
  "him",
  "his",
  "how",
  "i",
  "if",
  "in",
  "into",
  "is",
  "it",
  "its",
  "itself",
  "just",
  "me",
  "more",
  "most",
  "my",
  "no",
  "nor",
  "not",
  "now",
  "of",
  "off",
  "on",
  "once",
  "only",
  "or",
  "other",
  "our",
  "ours",
  "out",
  "over",
  "own",
  "same",
  "she",
  "should",
  "so",
  "some",
  "such",
  "than",
  "that",
  "the",
  "their",
  "theirs",
  "them",
  "then",
  "there",
  "these",
  "they",
  "this",
  "those",
  "through",
  "to",
  "too",
  "under",
  "until",
  "up",
  "very",
  "was",
  "we",
  "were",
  "what",
  "when",
  "where",
  "which",
  "while",
  "who",
  "whom",
  "why",
  "will",
  "with",
  "would",
  "you",
  "your",
  "yours",
  "describe",
  "explain",
  "outline",
  "please",
  "question",
  "answer",
]);

/**
 * Company forms that are not part of the trading name. A note titled
 * "Northwind Tools headcount" should still be found for "Northwind Tools
 * d.o.o.", even though the vault's substring search wants the whole phrase.
 */
const LEGAL_SUFFIX_WORDS = new Set([
  "ag",
  "ab",
  "aps",
  "bv",
  "co",
  "company",
  "corp",
  "corporation",
  "dd",
  "doo",
  "gmbh",
  "inc",
  "incorporated",
  "kk",
  "limited",
  "llc",
  "ltd",
  "nv",
  "oy",
  "plc",
  "pty",
  "sa",
  "sl",
  "spa",
  "srl",
]);

/** How a company form is written when the dots are still separate words. */
const LEGAL_SUFFIX_SEQUENCES = [
  ["d", "o", "o"],
  ["d", "d"],
  ["s", "r", "l"],
  ["s", "p", "a"],
  ["s", "a"],
  ["s", "l"],
  ["b", "v"],
  ["n", "v"],
  ["p", "l", "c"],
  ["pty", "ltd"],
  ["pty"],
  ["ltd"],
  ["limited"],
  ["llc"],
  ["inc"],
  ["incorporated"],
  ["corp"],
  ["corporation"],
  ["plc"],
  ["gmbh"],
  ["ag"],
  ["ab"],
  ["oy"],
  ["aps"],
  ["kk"],
  ["co"],
  ["company"],
  ["srl"],
  ["spa"],
  ["sa"],
  ["sl"],
  ["bv"],
  ["nv"],
  ["doo"],
  ["dd"],
] as const;

/** The most word queries one search sends, after the phrase and cleaned phrase. */
const MOST_WORDS = 12;

/** One way of asking the vault's full-text search, and how much its hits count. */
type Variant = { text: string; weight: number };

/** Splits words preserving their spelling, for queries the vault folds anyway. */
function wordsOf(text: string): string[] {
  return text.match(/[\p{L}\p{N}]+/gu) ?? [];
}

/** The words of `raw` with trailing company forms removed. */
function withoutLegalSuffix(raw: readonly string[]): string[] {
  let end = raw.length;
  let changed = true;
  while (changed && end > 0) {
    changed = false;
    for (const suffix of LEGAL_SUFFIX_SEQUENCES) {
      if (suffix.length > end) continue;
      const tail = raw.slice(end - suffix.length, end);
      if (tail.every((word, at) => word.toLowerCase() === suffix[at])) {
        end -= suffix.length;
        changed = true;
        break;
      }
    }
  }
  return raw.slice(0, end);
}

/**
 * The phrase the old literal search would get, the same phrase without a
 * trailing legal form, and its useful words. At most `MOST_WORDS` words, the
 * longer (usually more distinctive) ones first, so a long prompt still asks
 * about the company or subject words at its end.
 */
export function searchVariants(text: string): Variant[] {
  const phrase = text.trim().replace(/\s+/g, " ");
  if (phrase === "") return [];
  const raw = wordsOf(phrase);
  if (raw.length === 0) return [];
  const folded = raw.map((word) => word.toLowerCase());
  const stripped = withoutLegalSuffix(raw);
  const cleaned = stripped.join(" ");

  const seen = new Set<string>();
  const variants: Variant[] = [];
  const add = (value: string, weight: number) => {
    const normalized = value.trim().replace(/\s+/g, " ");
    const key = normalized.toLowerCase();
    if (normalized === "" || seen.has(key)) return;
    seen.add(key);
    variants.push({ text: normalized, weight });
  };

  add(phrase, 4);
  if (cleaned.toLowerCase() !== phrase.toLowerCase()) add(cleaned, 3);

  const words = new Map<string, string>();
  for (let at = 0; at < folded.length; at += 1) {
    const key = folded[at];
    const word = raw[at];
    if (
      key.length < 2 ||
      STOPWORDS.has(key) ||
      LEGAL_SUFFIX_WORDS.has(key) ||
      words.has(key)
    ) {
      continue;
    }
    words.set(key, word);
  }
  const ranked = [...words.values()].sort(
    (a, b) =>
      b.length - a.length || a.toLowerCase().localeCompare(b.toLowerCase()),
  );
  for (const word of ranked.slice(0, MOST_WORDS)) add(word, 1);
  return variants;
}

export function vaultPort(access: VaultAccess, fetch: Fetch): VaultPort {
  const url = access.url?.trim() ?? "";
  const key = access.key?.trim() ?? "";
  // Another Switchboard's vault needs its address and a key; without both,
  // the vault on this Switchboard answers.
  const remote = url !== "" && key !== "";
  const inHost = remote ? undefined : access.inHost;
  const enabled = remote || inHost !== undefined || url !== "";
  /** Set once this Switchboard turns out to have no vault. */
  let absent = false;

  async function rawAsk(
    query: string,
    variables: Record<string, string | number>,
  ) {
    if (inHost !== undefined) {
      try {
        return Answer.parse(await inHost(query, variables));
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (!NO_VAULT_HERE.test(message)) throw error;
        absent = true;
        return Answer.parse({ data: null });
      }
    }
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(key === "" ? {} : { Authorization: `Bearer ${key}` }),
      },
      body: JSON.stringify({ query, variables }),
    });
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`The knowledge vault answered ${response.status}.`);
    }
    return Answer.parse(JSON.parse(await response.text()));
  }

  async function ask(
    query: string,
    variables: Record<string, string | number>,
  ): Promise<Record<string, unknown>> {
    const answer = await rawAsk(query, variables);
    if (absent) return {};
    const refused = answer.errors?.at(0);
    if (refused !== undefined || answer.data == null) {
      throw new Error(
        `The knowledge vault refused the query: ${refused?.message ?? "no data"}`,
      );
    }
    return answer.data;
  }

  /**
   * Every source's title, by id. A vault older than its source list, or one
   * that refuses it, names no sources: the notes still count, without them.
   */
  async function sourceTitles(driveId: string): Promise<Map<string, string>> {
    try {
      const data = await ask(
        `query GrantsVaultSources($driveId: ID!) {
  knowledgeGraphSources(driveId: $driveId) { documentId title }
}`,
        { driveId },
      );
      const rows = SourceRows.parse(data.knowledgeGraphSources ?? []);
      return new Map(
        rows.flatMap((row) => {
          const title = row.title?.trim() ?? "";
          return title === "" ? [] : [[row.documentId, title] as const];
        }),
      );
    } catch {
      return new Map();
    }
  }

  /** The semantic search, or no hits when this vault's schema predates it. */
  async function semantic(
    driveId: string,
    words: string,
    limit: number,
  ): Promise<VaultNote[]> {
    const answer = await rawAsk(
      `query GrantsVaultSemanticSearch($driveId: ID!, $query: String!, $limit: Int) {
  knowledgeGraphSemanticSearch(driveId: $driveId, query: $query, mode: SEMANTIC, limit: $limit) {
    node { ${FIELDS} }
  }
}`,
      { driveId, query: words, limit },
    );
    const refused = answer.errors?.at(0);
    if (refused !== undefined) {
      // A vault from before semantic search refuses only the field; an auth
      // refusal or another answer is the vault's own, and is reported.
      if (/knowledgeGraphSemanticSearch/i.test(refused.message)) return [];
      throw new Error(
        `The knowledge vault refused the query: ${refused.message}`,
      );
    }
    if (answer.data == null) return [];
    const rows = z
      .array(z.object({ node: Node }))
      .nullish()
      .parse(answer.data.knowledgeGraphSemanticSearch);
    return (rows ?? [])
      .map((row) => row.node)
      .filter(eligible)
      .map(toNote)
      .slice(0, limit);
  }

  /** Asks several phrase/word searches in one read request, best matches first. */
  async function keyword(
    driveId: string,
    variants: readonly Variant[],
    limit: number,
  ): Promise<VaultNote[]> {
    if (variants.length === 0) return [];
    const aliases = variants.map((_, at) => `q${at}`);
    const params = variants.map((_, at) => `$q${at}: String!`).join(", ");
    const fields = variants
      .map(
        (_, at) =>
          `  q${at}: knowledgeGraphFullSearch(driveId: $driveId, query: $q${at}, limit: $limit) { ${FIELDS} }`,
      )
      .join("\n");
    const data = await ask(
      `query GrantsVaultSearch($driveId: ID!, $limit: Int, ${params}) {
${fields}
}`,
      {
        driveId,
        limit,
        ...Object.fromEntries(
          variants.map((variant, at) => [`q${at}`, variant.text]),
        ),
      },
    );

    type Ranked = {
      note: VaultNote;
      title: number;
      score: number;
      best: number;
      order: number;
    };
    const ranked = new Map<string, Ranked>();
    let order = 0;
    for (let at = 0; at < variants.length; at += 1) {
      const variant = variants[at];
      const alias = aliases[at];
      const nodes = readNodes(data[alias]);
      for (let rank = 0; rank < nodes.length; rank += 1) {
        const note = toNote(nodes[rank]);
        const entry = ranked.get(note.id) ?? {
          note,
          title: 0,
          score: 0,
          best: Number.POSITIVE_INFINITY,
          order: order++,
        };
        if (note.title.toLowerCase().includes(variant.text.toLowerCase())) {
          entry.title += variant.weight;
        }
        entry.score += variant.weight / (rank + 1);
        entry.best = Math.min(entry.best, rank);
        ranked.set(note.id, entry);
      }
    }
    return [...ranked.values()]
      .sort(
        (a, b) =>
          b.title - a.title ||
          b.score - a.score ||
          a.best - b.best ||
          a.order - b.order,
      )
      .map((entry) => entry.note);
  }

  return {
    async search(driveId, words, limit) {
      if (!enabled || words.trim() === "" || limit <= 0) return [];
      const semanticHits = await semantic(driveId, words, limit);
      if (semanticHits.length >= limit) return semanticHits.slice(0, limit);
      const variants = searchVariants(words);
      if (variants.length === 0) return semanticHits.slice(0, limit);
      const keywordHits = await keyword(driveId, variants, limit);
      const found = [...semanticHits];
      const seen = new Set(found.map((note) => note.id));
      for (const note of keywordHits) {
        if (seen.has(note.id)) continue;
        seen.add(note.id);
        found.push(note);
        if (found.length >= limit) break;
      }
      return found.slice(0, limit);
    },
    async plans(driveId) {
      if (!enabled) return [];
      const answer = await rawAsk(
        `query GrantsVaultPlans($driveId: ID!) {
  knowledgeGraphNodesByStatus(driveId: $driveId, status: "${VAULT_PLAN_STATUS}") { ${FIELDS} }
}`,
        { driveId },
      );
      // A vault that indexes no scopes, or refuses the field, plans nothing here.
      const nodes = z
        .array(Node)
        .nullish()
        .catch(null)
        .parse(answer.data?.knowledgeGraphNodesByStatus);
      return (nodes ?? []).filter(isVaultPlan).map(toNote);
    },
    async notes(driveId, ids) {
      if (!enabled) return [];
      const notes: VaultNote[] = [];
      const untitled: { note: VaultNote; sourceId: string }[] = [];
      for (let start = 0; start < ids.length; start += BATCH) {
        const batch = ids.slice(start, start + BATCH);
        // Three aliases per note, the note and its links each way, so a batch is one request.
        const data = await ask(
          `query GrantsVaultNotes($driveId: ID!, ${batch.map((_, i) => `$n${i}: String!`).join(", ")}) {
${batch.map((_, i) => `  n${i}: knowledgeGraphNodeByDocumentId(driveId: $driveId, documentId: $n${i}) { ${FIELDS} createdAt }\n  l${i}: knowledgeGraphForwardLinks(driveId: $driveId, documentId: $n${i}) { linkType targetDocumentId targetTitle }\n  b${i}: knowledgeGraphBacklinks(driveId: $driveId, documentId: $n${i}) { linkType }`).join("\n")}
}`,
          {
            driveId,
            ...Object.fromEntries(batch.map((id, i) => [`n${i}`, id])),
          },
        );
        batch.forEach((_, i) => {
          const node = data[`n${i}`];
          if (node == null) return;
          const parsed = Node.parse(node);
          if (!eligible(parsed) && !isVaultPlan(parsed)) return;
          const source = derivedFrom(data[`l${i}`]);
          const note: VaultNote = {
            ...toNote(parsed),
            from: source.title,
            writtenOn: /^\d{4}-\d{2}-\d{2}/.exec(parsed.createdAt ?? "")?.[0],
            doubt: doubtOf(data[`b${i}`], data[`l${i}`]),
          };
          notes.push(note);
          if (source.title === null && source.id !== null) {
            untitled.push({ note, sourceId: source.id });
          }
        });
      }
      if (untitled.length > 0) {
        const titles = await sourceTitles(driveId);
        for (const { note, sourceId } of untitled) {
          note.from = titles.get(sourceId) ?? null;
        }
      }
      return notes;
    },
  };
}
