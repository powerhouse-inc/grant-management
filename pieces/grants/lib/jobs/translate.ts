/**
 * Translate: every morning, before Suggest ranks, it finds what ranking
 * compares that isn't in English and has a model translate it (ADR 0040).
 * Ranking compares words, so a call in Slovenian, German or French shares
 * none with a company described in English, and would never come up.
 *
 * 1. For each drive where suggesting is on, it takes the live calls whose
 *    title and summary don't read as English and have no translation of
 *    their present words, soonest deadline first, and has them translated
 *    ten at a time. A call kept from models is never sent.
 * 2. It does the same for what each company does and the projects it has
 *    done, sending only the facts and projects a model may read.
 *
 * A model's "en" is stored too, so a text is asked about once. The English
 * is used only by code, to compare words; nothing shows it and no model is
 * sent it. A stop for the spending limit or a missing model ends the run;
 * a batch the model answered badly is tried one call at a time.
 */
import { z } from "zod";
import { GrantCall } from "../../../../document-models/grant-call/index.js";
import { GrantCompany } from "../../../../document-models/grant-company/index.js";
import { askModel, type Material, type StopReason } from "../ask-model.js";
import {
  TYPES,
  all,
  companyDrives,
  type CallState,
  type CompanyState,
} from "../documents.js";
import {
  callTexts,
  companyTexts,
  fingerprint,
  readsAsEnglish,
  RANKED_FACTS,
} from "../english.js";
import type { Doc, Ports } from "../ports.js";
import { sendable } from "../readable.js";
import { write } from "../write.js";
import { isLive, nextCutOff } from "./suggest.js";

/** At most this many calls are translated in one run. The rest wait a day. */
export const MOST_TRANSLATED = 60;
const BATCH = 10;
/** Translating stops after this long, so Suggest still has its time. */
export const TRANSLATE_TIME_MS = 3 * 60_000;
const TITLE_CHARS = 500;
const SUMMARY_CHARS = 3000;
const COMPANY_CHARS = 4000;

/** Stops that end the run: no answer will come today. */
const ENDS_RUN: readonly StopReason[] = [
  "SPENDING_LIMIT",
  "SAME_MODEL",
  "MODEL_FAILED",
  "MODEL_REFUSED",
];

export type TranslateResult = {
  /** Drives with suggesting off, where nothing is translated. */
  off: number;
  calls: number;
  companies: number;
  /** Calls left for the next run, by the limit or the time. */
  left: number;
  /** What couldn't be translated or written, by id. */
  failed: string[];
  stopped?: StopReason;
};

const LANGUAGE = /^[a-z]{2,3}$/;

const CallsAnswer = z.object({
  calls: z.array(
    z
      .object({
        call: z.string(),
        language: z.string(),
        title: z.string().nullable().optional(),
        summary: z.string().nullable().optional(),
      })
      .nullable()
      .catch(null),
  ),
});

const CompanyAnswer = z.object({
  language: z.string(),
  text: z.string().nullable().optional(),
});

const CALL_INSTRUCTIONS = [
  `Every block holds the title and the summary of one funder's call for applications, as the funder wrote them.`,
  `For each block, say which language it is written in, as a two-letter code such as "sl", "de" or "fr", and translate its title and its summary into plain English. Keep the names of programmes, funds, places and organisations as they are. Translate only: add nothing and leave nothing out.`,
  `When a block is in English already, its language is "en", and its title and summary are null.`,
  `Answer {"calls": [{"call", "language", "title", "summary"}]}, one for each block. "call" is the key of the block.`,
].join("\n");

const COMPANY_INSTRUCTIONS = [
  `The block with the key "company" says what a company does and names projects it has done.`,
  `Say which language it is written in, as a two-letter code such as "sl", "de" or "fr", and translate it into plain English, one line for each line. Keep names as they are. Translate only: add nothing and leave nothing out.`,
  `When it is in English already, its language is "en" and "text" is null.`,
  `Answer {"language", "text"}.`,
].join("\n");

const cut = (text: string | null | undefined, most: number) =>
  text == null || text.trim() === "" ? null : text.slice(0, most);

/** Whether a call's title and summary need a translation they don't have. */
function needsEnglish(call: CallState): boolean {
  const texts = callTexts(call);
  if (texts.every((text) => text === null || text.trim() === "")) return false;
  if (call.english?.basis === fingerprint(texts)) return false;
  return !readsAsEnglish(texts.filter((text) => text !== null).join("\n"));
}

export async function translate(ports: Ports): Promise<TranslateResult> {
  const result: TranslateResult = {
    off: 0,
    calls: 0,
    companies: 0,
    left: 0,
    failed: [],
  };
  const now = ports.clock.now();
  const startedAt = Date.parse(now);
  const outOfTime = () =>
    Date.parse(ports.clock.now()) - startedAt > TRANSLATE_TIME_MS;
  const fail = (id: string) => {
    if (!result.failed.includes(id)) result.failed.push(id);
  };

  for (const drive of await companyDrives(ports)) {
    const settings = drive.settings.state;
    if (!settings.suggesting) {
      result.off++;
      continue;
    }
    let calls: Doc<CallState>[];
    let companies: Doc<CompanyState>[];
    try {
      calls = await all(ports, TYPES.call, drive.driveId);
      companies = await all(ports, TYPES.company, drive.driveId);
    } catch {
      fail(drive.driveId);
      continue;
    }

    // 1. The calls, soonest deadline first; a call with none comes last.
    const due = (call: Doc<CallState>) =>
      nextCutOff(call.state, now)?.cutOff.at ?? "9999";
    const waiting = calls
      .filter(
        (call) =>
          isLive(call.state, now) &&
          needsEnglish(call.state) &&
          !settings.keptFromModels.some((kept) => kept.documentId === call.id),
      )
      .toSorted(
        (a, b) => due(a).localeCompare(due(b)) || a.id.localeCompare(b.id),
      );
    const room = Math.max(0, MOST_TRANSLATED - result.calls);
    result.left += Math.max(0, waiting.length - room);
    const queue = waiting.slice(0, room);

    const sendCalls = async (batch: Doc<CallState>[]) => {
      const reply = await askModel(ports, {
        purpose: "TRANSLATE",
        about: batch[0].id,
        instructions: CALL_INSTRUCTIONS,
        material: batch.map((call, index): Material => ({
          kind: "CALL_FILE",
          callId: call.id,
          fileId: `c${index + 1}`,
          name: "A call",
          pages: [
            [
              `Title: ${call.state.title ?? ""}`,
              `Summary: ${call.state.summary ?? ""}`,
            ].join("\n"),
          ],
        })),
        shape: CallsAnswer,
        // A translation quotes nothing.
        checkQuotes: (answer) => answer,
      });
      if (!reply.ok) return reply;
      const done = new Set<string>();
      for (const said of reply.answer.calls) {
        const found = /^file:c(\d+)$/.exec(said?.call ?? "");
        const call = found === null ? undefined : batch[Number(found[1]) - 1];
        const language = said?.language.trim().toLowerCase() ?? "";
        // An answer for a call not asked about, a second one, or no language, is dropped.
        if (
          said == null ||
          call === undefined ||
          done.has(call.id) ||
          !LANGUAGE.test(language)
        )
          continue;
        done.add(call.id);
        try {
          await write(ports, {
            do: "RUN",
            on: call,
            actions: [
              GrantCall.actions.setCallEnglish({
                from: language,
                title: language === "en" ? null : cut(said.title, TITLE_CHARS),
                summary:
                  language === "en" ? null : cut(said.summary, SUMMARY_CHARS),
                basis: fingerprint(callTexts(call.state)),
                at: ports.clock.now(),
              }),
            ],
          });
          result.calls++;
        } catch {
          // The call changed meanwhile. It is translated again the next day.
          fail(call.id);
        }
      }
      for (const call of batch) if (!done.has(call.id)) fail(call.id);
      return reply;
    };

    for (let at = 0; at < queue.length; at += BATCH) {
      if (outOfTime()) {
        result.left += queue.length - at;
        break;
      }
      const batch = queue.slice(at, at + BATCH);
      const reply = await sendCalls(batch);
      if (reply.ok) continue;
      if (ENDS_RUN.includes(reply.stopped)) {
        result.stopped = reply.stopped;
        return result;
      }
      // One call can spoil a batch: try each alone.
      if (batch.length === 1) {
        fail(batch[0].id);
        continue;
      }
      for (const call of batch) {
        const alone = await sendCalls([call]);
        if (alone.ok) continue;
        fail(call.id);
        if (ENDS_RUN.includes(alone.stopped)) {
          result.stopped = alone.stopped;
          return result;
        }
      }
    }

    // 2. What each company does.
    for (const company of companies) {
      if (outOfTime()) break;
      const texts = companyTexts(company.state);
      const basis = fingerprint(texts);
      if (texts.length === 0 || company.state.english?.basis === basis)
        continue;
      if (readsAsEnglish(texts.join("\n"))) continue;
      const open = await sendable(ports, company, drive.driveId, settings);
      const lines = [
        ...open.facts
          .filter((fact) => RANKED_FACTS.includes(fact.key))
          .map((fact) => fact.value),
        ...open.awards.map((award) => award.project),
      ];
      // Nothing a model may read: there is nothing to translate.
      if (lines.length === 0) continue;
      const reply = await askModel(ports, {
        purpose: "TRANSLATE",
        about: company.id,
        instructions: COMPANY_INSTRUCTIONS,
        material: [
          {
            kind: "OURS",
            key: "company",
            label: "The company",
            text: lines.join("\n"),
          },
        ],
        shape: CompanyAnswer,
        checkQuotes: (answer) => answer,
      });
      if (!reply.ok) {
        fail(company.id);
        if (ENDS_RUN.includes(reply.stopped)) {
          result.stopped = reply.stopped;
          return result;
        }
        continue;
      }
      const language = reply.answer.language.trim().toLowerCase();
      if (!LANGUAGE.test(language)) {
        fail(company.id);
        continue;
      }
      try {
        await write(ports, {
          do: "RUN",
          on: company,
          actions: [
            GrantCompany.actions.setCompanyEnglish({
              from: language,
              text:
                language === "en"
                  ? ""
                  : (cut(reply.answer.text, COMPANY_CHARS) ?? ""),
              basis,
              at: ports.clock.now(),
            }),
          ],
        });
        result.companies++;
      } catch {
        fail(company.id);
      }
    }
  }
  return result;
}
