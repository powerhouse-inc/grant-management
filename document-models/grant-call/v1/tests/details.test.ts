import { describe, expect, it } from "vitest";
import { InvalidRange } from "../errors.js";
import { actions, guide, last, quote, run, utils } from "./fixtures.js";

/** Every detail, as a job reads it. */
const read = {
  externalId: "northwind-open-tools-3",
  sourceId: "source-northwind",
  title: "Open Tools Round 3",
  funder: "Northwind Science Fund",
  programme: "Open Tools",
  url: "https://northwind.example/calls/open-tools-3",
  summary: "Grants for young companies that build research tools.",
  languages: ["en"],
  status: "OPEN" as const,
  rolling: false,
  amountMin: 5000,
  amountMax: 50000,
  currency: "EUR",
  fundingRate: 80,
  threshold: 60,
};

/** Every detail again, each with another value. */
const corrected = {
  externalId: "northwind-ot-3",
  sourceId: "source-by-hand",
  title: "Open Tools, third round",
  funder: "Northwind Fund",
  programme: "Open Tools 2027",
  url: "https://northwind.example/open-tools",
  summary: "Grants for research tools.",
  languages: ["en", "de"],
  status: "CLOSED" as const,
  rolling: true,
  amountMin: 1000,
  amountMax: 20000,
  currency: "CHF",
  fundingRate: 50,
  threshold: 70,
};

const RULES = ["ALLOWED", "DISCLOSE", "NOT_STATED", "BANNED"] as const;

describe("Grant Call v1 details", () => {
  it("records a job's reading and leaves missing fields alone", () => {
    const first = run(actions.setCallDetails(read));
    expect(first.state.global).toMatchObject(read);
    const second = run(
      first,
      actions.setCallDetails({ title: "Open Tools Round 3 (extended)" }),
    );
    expect(second.state.global).toMatchObject({
      ...read,
      title: "Open Tools Round 3 (extended)",
    });
    expect(second.state.global.setByPerson).toStrictEqual([]);
    expect(second.state.global.version).toBe(0);
  });

  it("keeps falsy values a job reads", () => {
    const document = run(
      actions.setCallDetails({ rolling: true, amountMin: 10, fundingRate: 10 }),
      actions.setCallDetails({ rolling: false, amountMin: 0, fundingRate: 0 }),
    );
    expect(document.state.global).toMatchObject({
      rolling: false,
      amountMin: 0,
      fundingRate: 0,
    });
  });

  it("refuses a job's amounts that are no range", () => {
    const upsideDown = run(
      actions.setCallDetails({ title: "x", amountMin: 500, amountMax: 100 }),
    );
    expect(InvalidRange.is(last(upsideDown))).toBe(true);
    expect(last(upsideDown)?.error).toBe(
      "The lowest amount, 500, is above the highest, 100.",
    );
    expect(upsideDown.state.global).toStrictEqual(
      utils.createDocument().state.global,
    );

    const negative = run(actions.setCallDetails({ amountMax: -1 }));
    expect(InvalidRange.is(last(negative))).toBe(true);
    expect(last(negative)?.error).toBe("An amount can't be negative.");

    const aboveHeld = run(
      actions.setCallDetails({ amountMax: 100 }),
      actions.setCallDetails({ amountMin: 500 }),
    );
    expect(InvalidRange.is(last(aboveHeld))).toBe(true);
    expect(aboveHeld.state.global.amountMin).toBeNull();
    expect(aboveHeld.state.global.amountMax).toBe(100);
  });

  it("lets a person correct details and remembers which", () => {
    const document = run(
      actions.setCallDetails(read),
      actions.correctDetails({ funder: "Northwind Fund", amountMax: 20000 }),
      actions.correctDetails({ funder: "Northwind Fund", rolling: true }),
    );
    expect(document.state.global).toMatchObject({
      ...read,
      funder: "Northwind Fund",
      amountMax: 20000,
      rolling: true,
    });
    expect(document.state.global.setByPerson).toStrictEqual([
      "funder",
      "amountMax",
      "rolling",
    ]);
    expect(document.state.global.version).toBe(0);
  });

  it("makes a job skip every field a person set, and only those", () => {
    const byPerson = run(
      actions.setCallDetails(read),
      actions.correctDetails(corrected),
    );
    expect(byPerson.state.global.setByPerson).toHaveLength(15);
    const byJob = run(byPerson, actions.setCallDetails(read));
    expect(last(byJob)?.error).toBeUndefined();
    expect(byJob.state.global).toStrictEqual(byPerson.state.global);

    const onlyTitle = run(
      actions.correctDetails({ title: corrected.title }),
      actions.setCallDetails(read),
    );
    expect(onlyTitle.state.global).toMatchObject({
      ...read,
      title: corrected.title,
    });
  });

  it("empties a detail a person sets to null, and keeps it empty", () => {
    const document = run(
      actions.setCallDetails(read),
      actions.correctDetails({
        amountMax: null,
        summary: null,
        languages: null,
        status: null,
        rolling: null,
      }),
      actions.setCallDetails({ amountMax: 70000, summary: "Read again." }),
    );
    expect(document.state.global).toMatchObject({
      ...read,
      amountMax: null,
      summary: null,
    });
    expect(document.state.global.setByPerson).toStrictEqual([
      "summary",
      "amountMax",
    ]);
  });

  it("refuses a person's amounts that are no range", () => {
    const document = run(
      actions.setCallDetails(read),
      actions.correctDetails({ title: "Renamed", amountMin: 60000 }),
    );
    expect(InvalidRange.is(last(document))).toBe(true);
    expect(document.state.global).toMatchObject(read);
    expect(document.state.global.setByPerson).toStrictEqual([]);
  });

  it("records the first rule on AI with its source", () => {
    const words = "Proposals written with AI tools are not accepted.";
    const document = run(
      actions.addCallFile(guide),
      actions.setCallAiRule({ rule: "BANNED", source: quote(words, 9) }),
    );
    expect(document.state.global.aiRule).toStrictEqual({
      rule: "BANNED",
      source: { fileId: guide.id, page: 9, words },
    });
    expect(document.state.global.version).toBe(1);
  });

  it("keeps a source only when it quotes words", () => {
    const blank = run(
      actions.setCallAiRule({
        rule: "DISCLOSE",
        source: { fileId: guide.id, words: "  " },
      }),
    );
    expect(blank.state.global.aiRule).toStrictEqual({
      rule: "DISCLOSE",
      source: null,
    });
    const pageless = run(
      actions.correctDetails({
        aiRule: {
          rule: "DISCLOSE",
          source: { fileId: guide.id, words: "Say so." },
        },
      }),
    );
    expect(pageless.state.global.aiRule?.source).toStrictEqual({
      fileId: guide.id,
      page: null,
      words: "Say so.",
    });
  });

  it.each(
    RULES.flatMap((from, fromRank) =>
      RULES.map((to, toRank) => ({ from, to, stricter: toRank > fromRank })),
    ),
  )(
    "lets a job's quoted $to replace a quoted $from only when stricter: $stricter",
    ({ from, to, stricter }) => {
      const document = run(
        actions.setCallAiRule({ rule: from, source: quote("The old rule.") }),
        actions.setCallAiRule({ rule: to, source: quote("The new rule.") }),
      );
      expect(last(document)?.error).toBeUndefined();
      expect(document.state.global.aiRule?.rule).toBe(stricter ? to : from);
      expect(document.state.global.aiRule?.source).toStrictEqual(
        quote(stricter ? "The new rule." : "The old rule."),
      );
      expect(document.state.global.version).toBe(stricter ? 2 : 1);
    },
  );

  it.each(RULES.flatMap((from) => RULES.map((to) => ({ from, to }))))(
    "lets a quoted $to replace $from that no words proved, so a reading that missed the rule doesn't hold it",
    ({ from, to }) => {
      const document = run(
        actions.setCallAiRule({ rule: from }),
        actions.setCallAiRule({ rule: to, source: quote("The rule.") }),
      );
      expect(document.state.global.aiRule).toStrictEqual({
        rule: to,
        source: quote("The rule."),
      });
    },
  );

  it.each(RULES.flatMap((from) => RULES.map((to) => ({ from, to }))))(
    "never lets $to without words replace a quoted $from",
    ({ from, to }) => {
      const quoted = run(
        actions.setCallAiRule({ rule: from, source: quote("The rule.") }),
      );
      const after = run(quoted, actions.setCallAiRule({ rule: to }));
      expect(last(after)?.error).toBeUndefined();
      expect(after.state.global).toStrictEqual(quoted.state.global);
    },
  );

  it("still lets a stricter rule without words replace one without words", () => {
    const document = run(
      actions.setCallAiRule({ rule: "DISCLOSE" }),
      actions.setCallAiRule({ rule: "NOT_STATED" }),
    );
    expect(document.state.global.aiRule?.rule).toBe("NOT_STATED");
  });

  it("lets a person set any rule on AI, and a job's weaker reading leave it alone", () => {
    const loosened = run(
      actions.setCallAiRule({ rule: "BANNED" }),
      actions.correctDetails({ aiRule: { rule: "ALLOWED" } }),
    );
    expect(loosened.state.global.aiRule).toStrictEqual({
      rule: "ALLOWED",
      source: null,
    });
    expect(loosened.state.global.setByPerson).toStrictEqual(["aiRule"]);
    expect(loosened.state.global.version).toBe(2);

    const again = run(
      loosened,
      actions.correctDetails({ aiRule: { rule: "ALLOWED" } }),
    );
    expect(again.state.global.setByPerson).toStrictEqual(["aiRule"]);
    expect(again.state.global.version).toBe(2);

    // Both are stricter than ALLOWED, and neither is a ban.
    for (const rule of ["DISCLOSE", "NOT_STATED"] as const) {
      const byJob = run(again, actions.setCallAiRule({ rule }));
      expect(last(byJob)?.error).toBeUndefined();
      expect(byJob.state.global).toStrictEqual(again.state.global);
    }
  });

  it.each(["ALLOWED", "DISCLOSE", "NOT_STATED"] as const)(
    "lets a job's ban replace a person's %s, and drops the person's mark",
    (rule) => {
      const words = "Proposals written with AI tools are not accepted.";
      const byPerson = run(
        actions.correctDetails({
          title: "Open Tools, third round",
          aiRule: { rule, source: quote("Our own reading.") },
        }),
      );
      expect(byPerson.state.global.setByPerson).toStrictEqual([
        "title",
        "aiRule",
      ]);
      const banned = run(
        byPerson,
        actions.setCallAiRule({ rule: "BANNED", source: quote(words, 9) }),
      );
      expect(last(banned)?.error).toBeUndefined();
      expect(banned.state.global.aiRule).toStrictEqual({
        rule: "BANNED",
        source: quote(words, 9),
      });
      expect(banned.state.global.setByPerson).toStrictEqual(["title"]);
      expect(banned.state.global.version).toBe(2);

      // The rule is the job's now, so nothing weaker replaces the ban.
      for (const weaker of ["ALLOWED", "DISCLOSE", "NOT_STATED"] as const) {
        const after = run(banned, actions.setCallAiRule({ rule: weaker }));
        expect(after.state.global).toStrictEqual(banned.state.global);
      }
    },
  );

  it.each(["ALLOWED", "DISCLOSE", "NOT_STATED", "BANNED"] as const)(
    "keeps a person's ban when a job reads %s",
    (rule) => {
      const byPerson = run(
        actions.setCallAiRule({ rule: "NOT_STATED" }),
        actions.correctDetails({
          aiRule: { rule: "BANNED", source: quote("No AI, please.") },
        }),
      );
      const byJob = run(
        byPerson,
        actions.setCallAiRule({ rule, source: quote("Another passage.") }),
      );
      expect(last(byJob)?.error).toBeUndefined();
      expect(byJob.state.global).toStrictEqual(byPerson.state.global);
      expect(byJob.state.global.setByPerson).toStrictEqual(["aiRule"]);
    },
  );

  it("lets a person set the rule back after a job's ban, until a job reads the ban again", () => {
    const ban = quote("Proposals written with AI tools are not accepted.", 9);
    const corrected = run(
      actions.correctDetails({ aiRule: { rule: "ALLOWED" } }),
      actions.setCallAiRule({ rule: "BANNED", source: ban }),
      actions.correctDetails({ aiRule: { rule: "DISCLOSE" } }),
    );
    expect(corrected.state.global.aiRule?.rule).toBe("DISCLOSE");
    expect(corrected.state.global.setByPerson).toStrictEqual(["aiRule"]);
    expect(corrected.state.global.version).toBe(3);

    const readAgain = run(
      corrected,
      actions.setCallAiRule({ rule: "BANNED", source: ban }),
    );
    expect(readAgain.state.global.aiRule?.rule).toBe("BANNED");
    expect(readAgain.state.global.setByPerson).toStrictEqual([]);
    expect(readAgain.state.global.version).toBe(4);
  });

  it("keeps a person's rule against a ban no words prove: a model's guess can't overrule a person", () => {
    const byPerson = run(
      actions.correctDetails({ aiRule: { rule: "DISCLOSE" } }),
    );
    const guessed = run(byPerson, actions.setCallAiRule({ rule: "BANNED" }));
    expect(last(guessed)?.error).toBeUndefined();
    expect(guessed.state.global).toStrictEqual(byPerson.state.global);
  });

  it("raises the version when a person changes only the rule's source", () => {
    const document = run(
      actions.setCallAiRule({ rule: "BANNED" }),
      actions.correctDetails({
        aiRule: { rule: "BANNED", source: quote("No AI, please.") },
      }),
    );
    expect(document.state.global.version).toBe(2);
  });
});
