/**
 * Company profile: reads in the vault what a company builds, has done and
 * plans, and proposes it, each line with the words of the note it rests on.
 * A person confirms it before Suggest ranks calls with it (ADR 0056).
 *
 * It runs when a person asks, with `REQUEST_PROFILE`, and every morning
 * before the ranking. The morning asks a model only when the notes it would
 * read have changed since the last look and no proposal waits, and it
 * proposes only what differs from what a person confirmed.
 */
import { z } from "zod";
import { GrantCompany } from "../../../../document-models/grant-company/index.js";
import { quotesKeptText } from "../../../../editors/grant-management/kit/sensitivity/index.js";
import { askModel, type StopReason } from "../ask-model.js";
import {
  TYPES,
  read,
  settingsFor,
  type CompanyState,
  type SettingsState,
} from "../documents.js";
import { fingerprint } from "../english.js";
import { companyName } from "../facts.js";
import type { Ports, VaultNote } from "../ports.js";
import { bestNotes, noteBlock, overview, readablePlans } from "../research.js";
import { write } from "../write.js";

const NOTES_MOST = 14;
const PLANS_MOST = 5;
/** The most lines of a profile: a person reads it in a minute. */
const LINES_MOST = 20;

type Line = NonNullable<CompanyState["profile"]>["lines"][number];

export type ProfileResult = {
  /** Why no model was asked, when none was. */
  skipped?:
    "NO_COMPANY" | "NOT_ASKED" | "WAITING" | "UNCHANGED" | "NOTHING_TO_READ";
  stopped?: StopReason;
  /** The lines proposed that a person hasn't confirmed yet. */
  proposed: number;
};

const words = z.string().trim().min(1);
const Answer = z.object({
  lines: z.array(
    z
      .object({
        id: z.string().nullish(),
        kind: z.enum(["BUILDS", "DONE", "PLANS"]),
        text: words.max(400),
        sources: z.array(
          z.object({ key: words, words }).nullable().catch(null),
        ),
      })
      .nullable()
      .catch(null),
  ),
  gone: z.array(z.string()).nullish().catch(null),
});

const instructions = (held: boolean) =>
  [
    `Say what the company in "company" builds, has done and plans, to find grants that suit it.`,
    `Answer {"lines": [{"id", "kind", "text", "sources": [{"key", "words"}]}], "gone": []}, up to ${LINES_MOST} lines.`,
    `"kind" is BUILDS (a product or technology it has), DONE (finished work, or who uses it) or PLANS (work it plans or a market it is after). In a scope of work only what is marked delivered is DONE.`,
    `Give each product and each part of the technology its own line: backend, frontend, data, APIs, hosting, AI. Then finished work, then plans.`,
    `"text" is one short, plain English sentence in your own words that a stranger understands: what it is, what it does and for whom, with the specifics a funder looks for, such as open source, stablecoins or AI agents. "words" are a note's exact words that carry it, and "key" is the note's.`,
    held
      ? `"profile" holds the lines a person confirmed. Give only new lines and corrections. A correction carries the "id" of the line the notes contradict. "gone" holds the ids of lines that are no longer true.`
      : `"id" is null and "gone" is empty.`,
  ].join("\n");

/** What to look for: what it is and has, then what it did and wants. */
const searches = (name: string) => [
  ...overview(name),
  `${name} finished projects and who uses them`,
  `${name} customers and markets`,
  `${name} roadmap and planned work`,
  `${name} grant applications`,
];

/** The notes and scopes of work the profile is read from, without those a person left out. */
async function notesFor(
  ports: Pick<Ports, "vault">,
  settings: SettingsState,
  name: string,
  leftOut: readonly string[],
): Promise<VaultNote[]> {
  const vault = settings.vaultDriveId;
  if (vault == null) return [];
  const found = [
    ...(await bestNotes(
      ports,
      settings,
      searches(name),
      NOTES_MOST + leftOut.length,
    )),
    ...(await readablePlans(ports, settings)).slice(0, PLANS_MOST),
  ].filter((note) => !leftOut.includes(note.id));
  if (found.length === 0) return [];
  const replaced = new Set(
    (
      await ports.vault.notes(
        vault,
        found.map((note) => note.id),
      )
    )
      .filter((note) => note.doubt === "REPLACED")
      .map((note) => note.id),
  );
  const current = found.filter((note) => !replaced.has(note.id));
  return [
    ...current.filter((note) => note.plan !== true).slice(0, NOTES_MOST),
    ...current.filter((note) => note.plan === true),
  ];
}

/**
 * @param asked whether a person asked for it. The morning's own look is
 *   skipped when nothing changed or a proposal waits.
 */
export async function companyProfile(
  ports: Omit<Ports, "refresh" | "mail" | "erasure" | "undos" | "web">,
  companyId: string,
  { asked }: { asked: boolean },
): Promise<ProfileResult> {
  const company = await read(ports, TYPES.company, companyId);
  if (company === null) return { skipped: "NO_COMPANY", proposed: 0 };
  const { state } = company;
  if (asked && state.profileAskedAt == null) {
    return { skipped: "NOT_ASKED", proposed: 0 };
  }
  if (!asked && state.proposedProfile != null) {
    return { skipped: "WAITING", proposed: 0 };
  }
  const finish = async (
    result: Omit<ProfileResult, "proposed">,
    outcome: "NOTHING_FOUND" | "NOTHING_TO_READ" | "STOPPED",
    basis?: string,
  ): Promise<ProfileResult> => {
    // A morning that found nothing new needs only to remember what it read.
    if (asked || basis !== undefined) {
      await write(ports, {
        do: "RUN",
        on: company,
        actions: [
          GrantCompany.actions.finishProfile({
            at: ports.clock.now(),
            outcome,
            ...(result.stopped === undefined ? {} : { reason: result.stopped }),
            ...(basis === undefined ? {} : { basis }),
          }),
        ],
      });
    }
    return { ...result, proposed: 0 };
  };

  const settings = (await settingsFor(ports, company.id))?.settings.state;
  const name = companyName(company);
  const notes =
    settings === undefined || quotesKeptText(name, settings.keptFromModels)
      ? []
      : await notesFor(ports, settings, name, state.profileLeftOut ?? []);
  if (notes.length === 0) {
    return finish({ skipped: "NOTHING_TO_READ" }, "NOTHING_TO_READ");
  }
  const basis = fingerprint(
    notes
      .toSorted((a, b) => a.id.localeCompare(b.id))
      .flatMap((note) => [note.id, note.title, note.text]),
  );
  if (!asked && basis === state.profileBasis) {
    return { skipped: "UNCHANGED", proposed: 0 };
  }

  const confirmed: Line[] = state.profile?.lines ?? [];
  const reply = await askModel(ports, {
    purpose: "FIND_FACTS",
    about: company.id,
    again: true,
    instructions: instructions(confirmed.length > 0),
    material: [
      { kind: "OURS", key: "company", label: "The company", text: name },
      ...(confirmed.length === 0
        ? []
        : [
            {
              kind: "OURS",
              key: "profile",
              label: "The profile a person confirmed",
              text: confirmed
                .map((line) => `${line.id}: ${line.kind}: ${line.text}`)
                .join("\n"),
            } as const,
          ]),
      ...notes.map(noteBlock),
    ],
    shape: Answer,
    checkQuotes: (answer, onPage) => ({
      ...answer,
      lines: answer.lines.map((line) =>
        line === null
          ? null
          : {
              ...line,
              sources: line.sources.filter(
                (source) =>
                  source !== null &&
                  source.key.startsWith("note:") &&
                  onPage({ key: source.key, words: source.words }),
              ),
            },
      ),
    }),
  });
  if (!reply.ok) return finish({ stopped: reply.stopped }, "STOPPED");

  const now = ports.clock.now();
  const gone = new Set(reply.answer.gone ?? []);
  const said = new Set(confirmed.map((line) => line.text.trim().toLowerCase()));
  const corrected = new Map<string, Line>();
  const added: Line[] = [];
  const nothing = { fileId: null, url: null, page: null };
  for (const line of reply.answer.lines) {
    if (line === null) continue;
    const sources = line.sources.flatMap((source) =>
      source === null
        ? []
        : [
            {
              ...nothing,
              kind: "VAULT" as const,
              documentId: source.key.slice("note:".length),
              quote: source.words,
              seenAt: now,
            },
          ],
    );
    const text = line.text.trim();
    // A line without a note's words, or one the profile holds already, proposes nothing.
    if (sources.length === 0 || said.has(text.toLowerCase())) continue;
    said.add(text.toLowerCase());
    const held = confirmed.find((each) => each.id === line.id);
    const next = { kind: line.kind, text, sources };
    if (held !== undefined && !corrected.has(held.id)) {
      corrected.set(held.id, { id: held.id, ...next });
    } else added.push({ id: ports.ids.next(), ...next });
  }
  const lines = [
    ...confirmed.flatMap((line) =>
      gone.has(line.id) ? [] : [corrected.get(line.id) ?? line],
    ),
    ...added,
  ].slice(0, LINES_MOST);
  const changed =
    corrected.size > 0 ||
    lines.length !== confirmed.length ||
    lines.some((line, index) => line.id !== confirmed[index].id);
  if (!changed || lines.length === 0) {
    return finish({}, "NOTHING_FOUND", basis);
  }
  await write(ports, {
    do: "RUN",
    on: company,
    actions: [GrantCompany.actions.proposeProfile({ lines, basis, at: now })],
  });
  const before = new Map(confirmed.map((line) => [line.id, line.text]));
  return {
    proposed: lines.filter((line) => before.get(line.id) !== line.text).length,
  };
}
