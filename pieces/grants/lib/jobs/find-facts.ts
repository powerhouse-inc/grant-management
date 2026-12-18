/**
 * Find facts: looks for a company's missing facts in the evidence and the
 * vault notes a model may read. It starts when a person asks, with
 * `REQUEST_FACTS`. Every fact it sets is unconfirmed and carries the page
 * and the exact words it rests on. It ends by saying how the search went, so
 * the screen can tell a person why nothing was found.
 */
import { z } from "zod";
import { GrantCompany } from "../../../../document-models/grant-company/index.js";
import { mayRead } from "../../../../editors/grant-management/kit/rules/may-read.js";
import { askModel, type Material, type StopReason } from "../ask-model.js";
import { TYPES, all, read, settingsFor } from "../documents.js";
import {
  FACT_FORMATS,
  FoundFact,
  companyName,
  factsOnPage,
  missingKeys,
  proposeFacts,
} from "../facts.js";
import type { Ports } from "../ports.js";
import { refreshWhere, type Refreshed } from "../refresh.js";
import { write } from "../write.js";

/** The most files and notes one search reads, so its cost stays bounded. */
const MOST_FILES = 12;
const MOST_NOTES = 8;

/** The kinds of evidence most likely to state a company's facts, best first. */
const USEFUL_KINDS = [
  "REGISTER_EXTRACT",
  "ACCOUNTS",
  "TAX_CERTIFICATE",
  "PAST_APPLICATION",
  "CONTRACT",
];

/** One fact in the wrong shape is dropped; the others stay. */
const Answer = z.object({
  facts: z.array(FoundFact.nullable().catch(null)),
});

export type FindFactsResult = {
  /** Why nothing was done, when nothing was. */
  skipped?: "NO_COMPANY" | "NOT_ASKED" | "NOTHING_MISSING" | "NOTHING_TO_READ";
  /** Why the model wasn't asked or its answer wasn't used. */
  stopped?: StopReason;
  set: number;
  dropped: number;
  refresh: Refreshed;
};

const NONE: Refreshed = { refreshed: [], failed: [] };

type Outcome =
  | { outcome: "FOUND"; count: number }
  | { outcome: "NOTHING_FOUND" | "NOTHING_TO_READ" | "NOTHING_MISSING" }
  | { outcome: "STOPPED"; reason: StopReason };

/** How a search ended, as the company keeps it. */
export function outcomeOf(
  result: Pick<FindFactsResult, "skipped" | "stopped" | "set">,
): Outcome {
  if (result.stopped !== undefined)
    return { outcome: "STOPPED", reason: result.stopped };
  if (result.skipped === "NOTHING_TO_READ")
    return { outcome: "NOTHING_TO_READ" };
  if (result.skipped === "NOTHING_MISSING")
    return { outcome: "NOTHING_MISSING" };
  return result.set > 0
    ? { outcome: "FOUND", count: result.set }
    : { outcome: "NOTHING_FOUND" };
}

export async function findFacts(
  ports: Ports,
  companyId: string,
): Promise<FindFactsResult> {
  const company = await read(ports, TYPES.company, companyId);
  if (company === null) {
    return { skipped: "NO_COMPANY", set: 0, dropped: 0, refresh: NONE };
  }
  // A second firing for the same request finds it already answered.
  if (company.state.factsAskedAt == null) {
    return { skipped: "NOT_ASKED", set: 0, dropped: 0, refresh: NONE };
  }
  const finish = async (result: Omit<FindFactsResult, "refresh">) => {
    await write(ports, {
      do: "RUN",
      on: company,
      actions: [
        GrantCompany.actions.finishFacts({
          at: ports.clock.now(),
          ...outcomeOf(result),
        }),
      ],
    });
    const refresh = await refreshWhere(
      ports,
      (application) => application.state.companyId === company.id,
    );
    return { ...result, refresh };
  };

  const missing = missingKeys(company.state);
  if (missing.length === 0) {
    return finish({ skipped: "NOTHING_MISSING", set: 0, dropped: 0 });
  }

  const drive = await settingsFor(ports, company.id);
  const driveId = await ports.documents.driveOf(company.id);
  const material: Material[] = [];
  if (drive !== null && driveId !== null) {
    const settings = drive.settings.state;
    const evidence = await all(ports, TYPES.evidence, driveId);
    const rank = (kind: string | null | undefined) => {
      const index = USEFUL_KINDS.indexOf(kind ?? "");
      return index === -1 ? USEFUL_KINDS.length : index;
    };
    const readable = evidence
      .filter(
        (each) =>
          (each.state.pages ?? 0) > 0 &&
          mayRead(
            {
              kind: "FILE",
              id: each.id,
              evidenceKind: each.state.kind,
              confidential: each.state.confidential,
              personal: each.state.personal,
            },
            settings,
          ).allowed,
      )
      .toSorted((a, b) => rank(a.state.kind) - rank(b.state.kind))
      .slice(0, MOST_FILES);
    for (const each of readable) {
      material.push({ kind: "EVIDENCE", documentId: each.id });
    }
    if (settings.vaultDriveId != null) {
      const notes = await ports.vault.search(
        settings.vaultDriveId,
        companyName(company),
        MOST_NOTES * 4,
      );
      const open = notes
        .filter(
          (note) =>
            mayRead(
              { kind: "NOTE", id: note.id, topics: note.topics },
              settings,
            ).allowed,
        )
        .slice(0, MOST_NOTES);
      for (const note of open) material.push({ kind: "NOTE", noteId: note.id });
    }
  }
  if (material.length === 0) {
    return finish({ skipped: "NOTHING_TO_READ", set: 0, dropped: 0 });
  }

  const asked = await askModel(ports, {
    purpose: "FIND_FACTS",
    about: company.id,
    instructions: [
      `Find facts about the company named in the block with the key "company". Use only the material. Leave out a fact the material doesn't state about that company.`,
      `We still miss these facts: ${missing.join(", ")}. Give no others.`,
      FACT_FORMATS,
      `Answer {"facts": [{"key", "year", "value", "from", "page", "words"}]}. "from" is the key of the block that states the fact, "page" its page, and "words" the exact words that state it, copied as they are. "year" is null unless the figure is for one year.`,
    ].join("\n"),
    material: [
      {
        kind: "OURS",
        key: "company",
        label: "The company",
        text: companyName(company),
      },
      ...material,
    ],
    shape: Answer,
    checkQuotes: (answer, onPage) => {
      const shaped = answer.facts.filter((fact) => fact !== null);
      return {
        // Those in the wrong shape stay as null, so they are counted.
        facts: [
          ...factsOnPage(shaped, onPage),
          ...answer.facts.filter((fact) => fact === null),
        ],
      };
    },
  });
  if (!asked.ok) return finish({ stopped: asked.stopped, set: 0, dropped: 0 });

  const wanted = asked.answer.facts.filter(
    (fact): fact is FoundFact =>
      fact !== null && missing.some((key) => key === fact.key),
  );
  const proposed = await proposeFacts(ports, company, wanted);
  return finish({
    set: proposed.set,
    dropped:
      proposed.dropped +
      asked.notOnPage +
      (asked.answer.facts.length - wanted.length),
  });
}
