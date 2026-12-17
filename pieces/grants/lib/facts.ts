/**
 * What Find facts and Read evidence share: the shape a model's facts must
 * have, and how they become unconfirmed facts of a company. A fact is kept
 * only when its quoted words are on the page it names, and never replaces
 * a fact the company already has.
 */
import { z } from "zod";
import { GrantCompany } from "../../../document-models/grant-company/index.js";
import type { OnPage } from "./ask-model.js";
import type { CompanyState } from "./documents.js";
import type { Doc, Ports } from "./ports.js";
import { WriteRejected, write } from "./write.js";

type FactKey = CompanyState["facts"][number]["key"];

/** The keys a model may propose. OTHER is left out: a fact nobody asked for helps nobody. */
export const FACT_KEYS = [
  "NAME",
  "TAX_NUMBER",
  "REGISTRATION_NUMBER",
  "PARTICIPANT_CODE",
  "COUNTRY",
  "REGION",
  "ADDRESS",
  "LEGAL_FORM",
  "REGISTERED_ON",
  "MAIN_ACTIVITY",
  "SIZE",
  "EMPLOYEES",
  "TURNOVER",
  "BALANCE_SHEET_TOTAL",
  "SHARE_CAPITAL",
  "RESEARCH_STAFF",
] as const satisfies readonly FactKey[];

/** How to write each kind of value, in words for the model. */
export const FACT_FORMATS = [
  "COUNTRY is two capital letters, such as SI.",
  "REGISTERED_ON is a day written YYYY-MM-DD.",
  "PARTICIPANT_CODE is nine digits.",
  "SIZE is MICRO, SMALL, MEDIUM or LARGE, and only when the material says so in those words.",
  "EMPLOYEES, RESEARCH_STAFF, TURNOVER, BALANCE_SHEET_TOTAL and SHARE_CAPITAL are plain numbers without spaces, separators or a currency, and carry the year they are for.",
].join(" ");

export const FoundFact = z.object({
  key: z.enum(FACT_KEYS),
  year: z.number().int().nullish(),
  value: z.string().min(1),
  /** The key of the data block the words were copied from. */
  from: z.string(),
  page: z.number().int().nullish(),
  words: z.string().min(1),
});
export type FoundFact = z.infer<typeof FoundFact>;

/** The facts whose words are on the page they name. */
export function factsOnPage(facts: FoundFact[], onPage: OnPage): FoundFact[] {
  return facts.filter((fact) =>
    onPage({ key: fact.from, page: fact.page, words: fact.words }),
  );
}

/** The keys the company has no fact for yet, in any year. */
export function missingKeys(company: Pick<CompanyState, "facts">): FactKey[] {
  const held = new Set(company.facts.map((fact) => fact.key));
  return FACT_KEYS.filter((key) => !held.has(key));
}

/** The company's name for a model: its NAME fact, or else the document's name. */
export function companyName(company: Doc<CompanyState>): string {
  return (
    company.state.facts.find((fact) => fact.key === "NAME")?.value ??
    company.name
  );
}

/** Where a data block came from, as a fact's source. Null for a block that is no source. */
function sourceOf(
  from: string,
): { kind: "EVIDENCE" | "VAULT"; documentId: string } | null {
  if (from.startsWith("evidence:")) {
    return { kind: "EVIDENCE", documentId: from.slice("evidence:".length) };
  }
  if (from.startsWith("note:")) {
    return { kind: "VAULT", documentId: from.slice("note:".length) };
  }
  return null;
}

export type Proposed = { set: number; dropped: number };

/**
 * Sets each fact the company doesn't have yet. One the company refuses,
 * such as a value in the wrong form, is dropped and the rest go on.
 */
export async function proposeFacts(
  ports: Pick<Ports, "writer" | "clock" | "ids">,
  company: Doc<CompanyState>,
  facts: FoundFact[],
): Promise<Proposed> {
  const result: Proposed = { set: 0, dropped: 0 };
  const held = new Set(
    company.state.facts.map((fact) => `${fact.key}|${fact.year ?? ""}`),
  );
  for (const fact of facts) {
    const subject = `${fact.key}|${fact.year ?? ""}`;
    const source = sourceOf(fact.from);
    if (held.has(subject) || source === null) {
      result.dropped++;
      continue;
    }
    try {
      await write(ports, {
        do: "RUN",
        on: company,
        actions: [
          GrantCompany.actions.setFact({
            id: ports.ids.next(),
            key: fact.key,
            year: fact.year,
            value: fact.value.trim(),
            source: {
              ...source,
              page: fact.page,
              quote: fact.words,
              seenAt: ports.clock.now(),
            },
          }),
        ],
      });
      held.add(subject);
      result.set++;
    } catch (error) {
      if (!(error instanceof WriteRejected)) throw error;
      result.dropped++;
    }
  }
  return result;
}
