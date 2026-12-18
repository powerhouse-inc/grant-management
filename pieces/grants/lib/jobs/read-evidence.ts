/**
 * Read evidence: proposes a file's details, and the facts it states about
 * one of our companies. It starts when the files processor has split the
 * file into pages, with `SET_FILE_TEXT`. It stops before anything is opened
 * when the file is confidential, personal, a CV, an employment form or not
 * labelled yet.
 *
 * It reads each file once: the details it proposes record the file's ref, so
 * an event the runtime hands over again, after its day of dedupe, asks no
 * model. A run that stopped records nothing, so the next event reads.
 */
import { z } from "zod";
import { GrantEvidence } from "../../../../document-models/grant-evidence/index.js";
import { mayRead } from "../../../../editors/grant-management/kit/rules/may-read.js";
import { askModel, type StopReason } from "../ask-model.js";
import {
  TYPES,
  all,
  read,
  settingsFor,
  type EvidenceState,
} from "../documents.js";
import {
  FACT_FORMATS,
  FACT_KEYS,
  FoundFact,
  companyName,
  factsOnPage,
  proposeFacts,
} from "../facts.js";
import type { Doc, Ports } from "../ports.js";
import { refreshWhere, type Refreshed } from "../refresh.js";
import { isDay, midnightUtc } from "../time.js";
import { WriteRejected, write } from "../write.js";

/** A detail with the place it was read from. */
const Quoted = z.object({
  value: z.string().min(1),
  page: z.number().int().nullish(),
  words: z.string().min(1),
});

/** One malformed detail or fact is dropped; the rest of the answer stays. */
const Answer = z.object({
  /** A short name for the file. We give it, so it needs no quote. */
  title: z.string().nullish().catch(null),
  issuer: Quoted.nullish().catch(null),
  issuedOn: Quoted.nullish().catch(null),
  validUntil: Quoted.nullish().catch(null),
  signedBy: Quoted.nullish().catch(null),
  /** The key of the one company the file is about, from the block "companies". */
  company: z.string().nullish(),
  facts: z.array(FoundFact.nullable().catch(null)),
});

export type ReadEvidenceResult = {
  /** READ_ALREADY: a model read this file before, and its event came again. */
  skipped?: "NO_EVIDENCE" | "NO_TEXT" | "READ_ALREADY";
  stopped?: StopReason;
  /** The detail fields that were proposed. */
  proposed: string[];
  facts: number;
  dropped: number;
  refresh: Refreshed;
};

const nothing = (over: Partial<ReadEvidenceResult>): ReadEvidenceResult => ({
  proposed: [],
  facts: 0,
  dropped: 0,
  refresh: { refreshed: [], failed: [] },
  ...over,
});

type Details = {
  title?: string;
  issuer?: string;
  issuedOn?: string;
  validUntil?: string;
  signedBy?: string;
};

/**
 * Proposes the details, and records that the file was read. If the dates
 * contradict each other or a person's, it proposes the rest.
 */
async function proposeDetails(
  ports: Pick<Ports, "writer">,
  evidence: Doc<EvidenceState>,
  details: Details,
  readFrom: string,
): Promise<string[]> {
  const without = { ...details };
  delete without.issuedOn;
  delete without.validUntil;
  for (const attempt of [details, without]) {
    try {
      await write(ports, {
        do: "RUN",
        on: evidence,
        actions: [
          GrantEvidence.actions.proposeDetails({ ...attempt, readFrom }),
        ],
      });
      return Object.keys(attempt);
    } catch (error) {
      if (!(error instanceof WriteRejected)) throw error;
    }
  }
  return [];
}

export async function readEvidence(
  ports: Ports,
  evidenceId: string,
): Promise<ReadEvidenceResult> {
  const evidence = await read(ports, TYPES.evidence, evidenceId);
  if (evidence === null) return nothing({ skipped: "NO_EVIDENCE" });
  const { kind, confidential, personal, pages } = evidence.state;

  const drive = await settingsFor(ports, evidence.id);
  const allowed =
    drive !== null &&
    mayRead(
      {
        kind: "FILE",
        id: evidence.id,
        evidenceKind: kind,
        confidential,
        personal,
      },
      drive.settings.state,
    ).allowed;
  // The job stops here for a private file. `askModel` would refuse it too.
  if (!allowed) return nothing({ stopped: "NOT_READABLE" });
  const ref = evidence.state.file?.ref ?? null;
  if ((pages ?? 0) === 0 || ref === null) {
    return nothing({ skipped: "NO_TEXT" });
  }
  if (evidence.state.detailsReadFrom === ref) {
    return nothing({ skipped: "READ_ALREADY" });
  }

  const driveId = await ports.documents.driveOf(evidence.id);
  const companies =
    driveId === null ? [] : await all(ports, TYPES.company, driveId);
  const key = `evidence:${evidence.id}`;

  const asked = await askModel(ports, {
    purpose: "READ_EVIDENCE",
    about: evidence.id,
    instructions: [
      `Read the file in the block with the key "${key}". Say who issued it, the day it was issued, the day it stops being valid, and who signed it. Give each as {"value", "page", "words"}, where "words" are the exact words of the file that say so, copied as they are. Write a day as YYYY-MM-DD. Give null for what the file doesn't say.`,
      `"title" is a short name for the file in English, such as "Register extract, May 2026".`,
      `The block with the key "companies" lists our companies, one per line, as key: name. If the file is about exactly one of them, give its key as "company" and the facts the file states about it. Otherwise give null and no facts.`,
      `A fact is {"key", "year", "value", "from", "page", "words"}. "key" is one of ${FACT_KEYS.join(", ")}. "from" is "${key}". "year" is null unless the figure is for one year. ${FACT_FORMATS}`,
      `Answer {"title", "issuer", "issuedOn", "validUntil", "signedBy", "company", "facts"}.`,
    ].join("\n"),
    material: [
      {
        kind: "OURS",
        key: "companies",
        label: "Our companies",
        text: companies
          .map((company) => `${company.id}: ${companyName(company)}`)
          .join("\n"),
      },
      { kind: "EVIDENCE", documentId: evidence.id },
    ],
    shape: Answer,
    checkQuotes: (answer, onPage) => {
      const kept = (quoted: z.infer<typeof Quoted> | null | undefined) =>
        quoted != null &&
        onPage({ key, page: quoted.page, words: quoted.words })
          ? quoted
          : null;
      return {
        ...answer,
        issuer: kept(answer.issuer),
        issuedOn: kept(answer.issuedOn),
        validUntil: kept(answer.validUntil),
        signedBy: kept(answer.signedBy),
        facts: factsOnPage(
          answer.facts.filter(
            (fact): fact is FoundFact => fact !== null && fact.from === key,
          ),
          onPage,
        ),
      };
    },
  });
  if (!asked.ok) return nothing({ stopped: asked.stopped });
  const { answer } = asked;

  const day = (quoted: z.infer<typeof Quoted> | null | undefined) =>
    quoted != null && isDay(quoted.value) ? midnightUtc(quoted.value) : null;
  const details: Details = {};
  const title = answer.title?.trim();
  if (title) details.title = title;
  if (answer.issuer != null) details.issuer = answer.issuer.value;
  if (answer.signedBy != null) details.signedBy = answer.signedBy.value;
  const issuedOn = day(answer.issuedOn);
  if (issuedOn !== null) details.issuedOn = issuedOn;
  const validUntil = day(answer.validUntil);
  if (validUntil !== null) details.validUntil = validUntil;

  // The facts go first: the details record that the file was read, so a
  // failed write before them leaves the next attempt to read it again.
  const found = answer.facts.filter((fact): fact is FoundFact => fact !== null);
  const company = companies.find((each) => each.id === answer.company);
  const facts =
    company === undefined
      ? { set: 0, dropped: found.length }
      : await proposeFacts(ports, company, found);
  const proposed = await proposeDetails(ports, evidence, details, ref);

  const refresh = await refreshWhere(
    ports,
    (application) =>
      (facts.set > 0 && application.state.companyId === company?.id) ||
      application.state.rows.some((row) =>
        row.evidenceIds.includes(evidence.id),
      ),
    driveId ?? undefined,
  );
  return {
    proposed,
    facts: facts.set,
    dropped: facts.dropped + asked.notOnPage,
    refresh,
  };
}
