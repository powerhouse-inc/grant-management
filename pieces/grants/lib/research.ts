/**
 * How a job looks something up in the knowledge vault: several searches, the
 * best of each, and only notes a model may read. The match check, the
 * drafts and the company profile share it, so all of them see the same
 * company (ADR 0053).
 */
import { PAGE_MOST } from "../../../editors/grant-management/kit/files/split-pages.js";
import { mayRead } from "../../../editors/grant-management/kit/rules/may-read.js";
import { quotesKeptText } from "../../../editors/grant-management/kit/sensitivity/index.js";
import type { Material } from "./ask-model.js";
import { planReading } from "./call-material.js";
import type { CallState, SettingsState } from "./documents.js";
import type { Doc, Ports, VaultNote } from "./ports.js";

/** Searches the vault answers at the same time. */
const AT_ONCE = 4;
/** Notes one search gives. */
const PER_SEARCH = 20;
/** The most characters of a scope of work: its outline holds many projects. */
const PLAN_MOST = 3 * PAGE_MOST;

/** Scopes of work a model is shown to pick from. */
const PLANS_LISTED = 30;

/** Whether a model may be sent the note, its title and its text. */
const mayBeSent = (note: VaultNote, settings: SettingsState) =>
  mayRead({ kind: "NOTE", id: note.id }, settings).allowed &&
  !quotesKeptText(
    [note.title, note.from, note.text].join("\n"),
    settings.keptFromModels,
  );

/**
 * The best notes across searches: each search's own best first, so a broad
 * note found by all of them cannot crowd out what only one looks for, then
 * those that rank well across them.
 */
export async function bestNotes(
  ports: Pick<Ports, "vault">,
  settings: SettingsState,
  searches: string[],
  most: number,
): Promise<VaultNote[]> {
  const vault = settings.vaultDriveId;
  if (vault == null) return [];
  const asked = [...new Set(searches.map((each) => each.trim()))].filter(
    (each) => each !== "",
  );
  const ranked = new Map<string, { note: VaultNote; score: number }>();
  const first = new Map<string, VaultNote>();
  const failed: unknown[] = [];
  for (let start = 0; start < asked.length; start += AT_ONCE) {
    const results = await Promise.allSettled(
      asked
        .slice(start, start + AT_ONCE)
        .map((words) => ports.vault.search(vault, words, PER_SEARCH)),
    );
    for (const result of results) {
      // One search that fails takes nothing from the others.
      if (result.status === "rejected") {
        failed.push(result.reason);
        continue;
      }
      const notes = result.value;
      const seen = new Set<string>();
      let taken = false;
      for (const [index, note] of notes.entries()) {
        if (seen.has(note.id) || !mayBeSent(note, settings)) continue;
        seen.add(note.id);
        if (!taken && !first.has(note.id)) {
          first.set(note.id, note);
          taken = true;
        }
        ranked.set(note.id, {
          note,
          score: (ranked.get(note.id)?.score ?? 0) + 1 / (index + 1),
        });
      }
    }
  }
  // A vault that answers nothing at all is down, not empty.
  if (asked.length > 0 && failed.length === asked.length) throw failed[0];
  const rest = [...ranked.values()]
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.note)
    .filter((note) => !first.has(note.id));
  return [...first.values(), ...rest].slice(0, most);
}

/** The scopes of work a model may read: what the team plans and has delivered. */
export async function readablePlans(
  ports: Pick<Ports, "vault">,
  settings: SettingsState,
): Promise<VaultNote[]> {
  if (settings.vaultDriveId == null) return [];
  return (await ports.vault.plans(settings.vaultDriveId))
    .filter((plan) => mayBeSent(plan, settings))
    .slice(0, PLANS_LISTED);
}

const planKey = (index: number) => `plan-${index + 1}`;

/** The scopes of work by title and first words, for a model to pick from. */
export function planList(plans: VaultNote[]): Material[] {
  return plans.length === 0
    ? []
    : [
        {
          kind: "OURS",
          key: "plans",
          label: "The team's scopes of work",
          text: plans
            .map(
              (plan, index) =>
                `${planKey(index)}: ${plan.text.replace(/\s+/g, " ").slice(0, 400)}`,
            )
            .join("\n"),
        },
      ];
}

/** The scopes of work a model named, at most three. */
export const pickedPlans = (plans: VaultNote[], keys: string[]) =>
  plans.filter((_, index) => keys.includes(planKey(index))).slice(0, 3);

/** What to search for before a model knows which products the company has. */
export const overview = (name: string) => [
  `${name} products`,
  `${name} technology stack and architecture`,
  `${name} backend and frontend`,
  `${name} organisation identity`,
];

/** A note as a data block, cut to a bounded size. */
export const noteBlock = (note: VaultNote): Material => ({
  kind: "NOTE",
  noteId: note.id,
  maxChars: note.plan === true ? PLAN_MOST : PAGE_MOST,
});

/** The first pages of a call that fit, the ones about the call itself first. */
export async function callPages(
  ports: Pick<Ports, "pages">,
  call: Doc<CallState>,
  most: number,
): Promise<{ material: Material[]; leftOut: string[] }> {
  const files = await Promise.all(
    call.state.files
      .filter((file) => file.copy != null && (file.pages ?? 0) > 0)
      .map(async (file) => ({
        id: file.id,
        name: file.name,
        url: file.url ?? null,
        pages: await ports.pages.read(call.id, file.id, file.pages ?? 0),
      })),
  );
  const { parts, leftOut } = planReading(files, call.state.url, {
    most,
    parts: 1,
  });
  return {
    material: (parts[0] ?? []).map((file) => ({
      kind: "CALL_FILE",
      callId: call.id,
      fileId: file.id,
      name: file.name,
      firstPage: file.firstPage,
      pages: file.pages,
    })),
    leftOut: leftOut.map(
      ({ fileId }) => files.find((file) => file.id === fileId)?.name ?? fileId,
    ),
  };
}
