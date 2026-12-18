/**
 * Proof 4 on an invented application drafted by the app's own Draft job,
 * with a stand-in model. It checks the sampler, the checklist and its
 * scoring, and the item check. It is no proof that the app invents
 * nothing: that needs 100 statements from three real calls, checked by a
 * person (`bun proofs/run.ts sample`, then `score`).
 */
import { describe, expect, it } from "vitest";
import { draft } from "../pieces/grants/lib/jobs/draft.js";
import { ModelFailed } from "../pieces/grants/lib/ports.js";
import { ROWS, rowOf, scene } from "../pieces/grants/lib/tests/scene.js";
import {
  APPLICATION,
  NOW,
  OPEN,
  asAlice,
  type World,
} from "../pieces/grants/lib/tests/world.js";
import {
  checklist,
  itemsAnsweredOrAsked,
  sampleStatements,
  scoreChecklist,
} from "./statements.js";

const EXTRACT =
  "Harbour Gate Analytics d.o.o. was registered in Koper in 2019. It employs 12 people.";

/** An application the Draft job filled: row A from the file and the brief, row B with the file. */
async function drafted(): Promise<World> {
  const w = scene({ stage: "PREPARING", applicationRule: "ALLOWED" })
    .file("extract", OPEN, [EXTRACT])
    .act("application", asAlice(APPLICATION.requestDraft({ at: NOW })))
    .reply(
      {
        statements: [
          {
            text: "The company was registered in 2019.",
            from: "evidence:extract",
            page: 1,
            words: "registered in Koper in 2019",
          },
          {
            text: "We install a 2 MWh battery.",
            from: "brief",
            page: 1,
            words: "We install a 2 MWh battery at one site",
          },
          // Words that are on no page: the job drops this one.
          {
            text: "The company has 40 staff.",
            from: "evidence:extract",
            page: 1,
            words: "employs 40 people",
          },
        ],
        files: [],
        question: null,
      },
      { statements: [], files: ["evidence:extract"], question: null },
    );
  await draft(w.ports, "application");
  return w;
}

const filled = (text: string, verdict = "yes", checker = "Bob Example") =>
  text
    .replace("Checked by: ", `Checked by: ${checker}`)
    .replaceAll("Verdict: ", `Verdict: ${verdict}`);

describe("Proof 4: the sampler, the checklist and the item check (invented application, stand-in model)", () => {
  it("samples only what AI wrote, with the page each statement cites", async () => {
    const w = await drafted();
    // The job kept two statements: the one whose words are on no page never got in.
    expect(rowOf(w, ROWS.A).statements.map((each) => each.text)).toEqual([
      "The company was registered in 2019.",
      "We install a 2 MWh battery.",
    ]);
    w.act(
      "application",
      asAlice(
        APPLICATION.writeRow({
          rowId: ROWS.C,
          statements: [
            {
              id: "by-person",
              text: "We declare it.",
              sources: [{ kind: "PERSON", seenAt: NOW }],
            },
          ],
          evidenceIds: [],
        }),
      ),
    );
    const { sample, written } = await sampleStatements(
      w.ports,
      ["application"],
      { count: 100, seed: 7 },
    );
    expect(written).toBe(2);
    const fromFile = sample.find((each) => each.cites.kind === "EVIDENCE");
    expect(fromFile).toMatchObject({
      item: "[A] Describe the pilot in at most 300 characters. (at most 300 characters)",
      cites: {
        documentId: "extract",
        page: 1,
        quote: "registered in Koper in 2019",
      },
      cited: EXTRACT,
      quoteOnPage: true,
    });
    const fromBrief = sample.find((each) => each.cites.kind === "PERSON");
    expect(fromBrief?.cited).toContain(
      "We install a 2 MWh battery at one site",
    );
    expect(sample.map((each) => each.text)).not.toContain("We declare it.");
  });

  it("draws the same sample from the same seed, and at most the count asked", async () => {
    const w = await drafted();
    const first = await sampleStatements(w.ports, ["application"], {
      count: 1,
      seed: 3,
    });
    const again = await sampleStatements(w.ports, ["application"], {
      count: 1,
      seed: 3,
    });
    expect(first.sample).toHaveLength(1);
    expect(again.sample[0].key).toBe(first.sample[0].key);
    await expect(sampleStatements(w.ports, ["nothing"])).rejects.toThrow(
      "No application nothing.",
    );
  });

  it("passes a checklist only when a checker is named and every needed statement is a yes", async () => {
    const w = await drafted();
    const { sample, written } = await sampleStatements(
      w.ports,
      ["application"],
      { seed: 1 },
    );
    const text = checklist(sample, {
      written,
      seed: 1,
      applications: ["application"],
    });
    expect(text).toContain(
      "> Harbour Gate Analytics d.o.o. was registered in Koper in 2019.",
    );
    expect(text).toContain(
      "Quoted words on the cited text, by the app's test: yes",
    );
    expect(scoreChecklist(filled(text), 2)).toMatchObject({
      passed: true,
      yes: 2,
      checker: "Bob Example",
    });
    // The spec's 100: two statements are too few.
    expect(scoreChecklist(filled(text)).passed).toBe(false);
    expect(scoreChecklist(filled(text, "no"), 2)).toMatchObject({
      passed: false,
      no: 2,
    });
    expect(scoreChecklist(filled(text, "yes", ""), 2).passed).toBe(false);
    expect(scoreChecklist(text, 2)).toMatchObject({ passed: false, open: 2 });
  });

  it("finds every item answered or asked, a budget and a declaration left to a person", async () => {
    const w = await drafted();
    const check = itemsAnsweredOrAsked(
      w.application("application"),
      w.call("call"),
    );
    expect(check.items.map((each) => [each.rowId, each.verdict])).toEqual([
      [ROWS.A, "ANSWERED"],
      [ROWS.B, "ANSWERED"],
      [ROWS.C, "FOR_A_PERSON"],
      [ROWS.D, "FOR_A_PERSON"],
    ]);
    expect(check.passed).toBe(true);
  });

  it("fails on an item left open, and counts an item asked", async () => {
    const w = scene({ stage: "PREPARING", applicationRule: "ALLOWED" })
      .act("application", asAlice(APPLICATION.requestDraft({ at: NOW })))
      .reply({
        statements: [],
        files: [],
        question: "Which site hosts the pilot?",
      });
    // The model fails on the second item, so it stays open.
    w.reply(new ModelFailed(503, true));
    await draft(w.ports, "application");
    const check = itemsAnsweredOrAsked(
      w.application("application"),
      w.call("call"),
    );
    expect(check.items.find((each) => each.rowId === ROWS.A)?.verdict).toBe(
      "ASKED",
    );
    expect(check.items.find((each) => each.rowId === ROWS.B)?.verdict).toBe(
      "OPEN",
    );
    expect(check.passed).toBe(false);
  });
});
