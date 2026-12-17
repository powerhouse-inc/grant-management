import { describe, expect, it } from "vitest";
import { checkApplication } from "../check-application.js";
import type { CheckInput, RuleEvidence } from "../check-application.js";
import { checkBudget } from "../check-budget.js";
import { codedFindingId } from "../finding-id.js";
import {
  FINDING_WORDS,
  findingSentence,
  isFindingCheck,
  sayFinding,
} from "../finding-text.js";
import type { FindingWords } from "../finding-text.js";

/** The sentences the checks stored before they carried values. A finding's id rests on them. */
const STORED = [
  "Item 2 holds text written by AI, and this funder bans AI.",
  "Item 2 is required and isn't confirmed.",
  "Item 2 points at a file that is gone.",
  "extract.pdf expires on 2026-12-20, before the deadline on 2027-01-03.",
  "extract.pdf has no issue date, so its age can't be checked against the 90 days allowed.",
  "extract.pdf isn't signed.",
  "extract.pdf must be one of: docx.",
  "Item 2 is 4 words long. The limit is 3.",
  "Item 2 needs 3 files and has 2.",
  "A condition was judged by AI, and this funder bans AI.",
];

const file = (over: Partial<RuleEvidence> = {}): RuleEvidence => ({
  kind: "SIGNED_FORM",
  fileName: "extract.pdf",
  issuer: "Register",
  issuedOn: null,
  validUntil: "2026-12-20T00:00:00.000Z",
  signedBy: null,
  pages: 1,
  ...over,
});

function input(evidence: Record<string, RuleEvidence>): CheckInput {
  return {
    application: {
      rows: [
        {
          id: "row-1",
          askedById: "req-2",
          mandatory: true,
          state: "DRAFTED",
          statements: [
            { id: "s", text: "One two three four.", madeBy: "MODEL" },
          ],
          evidenceIds: ["ev-1", "ev-gone", "ev-2"],
        },
      ],
      extraItems: [],
      budget: [],
      requested: null,
      judgements: [{ conditionId: "c", madeBy: "MODEL" }],
      cutOff: { at: "2027-01-03T00:00:00.000Z", timeKnown: false },
      brief: null,
    },
    call: {
      aiRule: { rule: "BANNED" },
      requirements: [
        {
          id: "req-2",
          number: "2",
          kind: "ANSWER",
          mandatory: true,
          limit: 3,
          limitUnit: "WORDS",
          copies: 3,
          maxAgeDays: 90,
          formats: ["docx"],
          gone: false,
        },
      ],
    },
    evidence,
    company: { signers: [], awards: [] },
    now: "2026-12-17T00:00:00.000Z",
  };
}

describe("the words of a coded finding", () => {
  it("stores the same English sentences as before, so ids stay as they were", () => {
    const found = checkApplication(
      input({ "ev-1": file(), "ev-2": file({ fileName: "extract.pdf" }) }),
    );
    for (const sentence of STORED) {
      expect(found.map((each) => each.text)).toContain(sentence);
    }
    const missing = found.find((each) => each.check === "row.missing");
    expect(codedFindingId(missing!)).toBe(
      codedFindingId({
        check: "row.missing",
        blocks: true,
        rowId: "row-1",
        text: "Item 2 is required and isn't confirmed.",
      }),
    );
  });

  it("never names a personal file", () => {
    const found = checkApplication(
      input({ "ev-1": file({ personal: true, fileName: "CV Ana.pdf" }) }),
    );
    const texts = found.map((each) => each.text).join(" ");
    expect(texts).not.toContain("Ana");
    expect(texts).toContain("A personal file isn't signed.");
    // The extension is still checked.
    expect(found.map((each) => each.check)).toContain("evidence.wrong-format");
  });

  it("names an item without a number as this item, and a file without a name as a file", () => {
    expect(sayFinding("row.missing", { number: null }, FINDING_WORDS)).toBe(
      "This item is required and isn't confirmed.",
    );
    expect(sayFinding("evidence.unsigned", { file: null }, FINDING_WORDS)).toBe(
      "A file isn't signed.",
    );
  });

  it("says budget findings with their amounts, as before", () => {
    const over = checkBudget({
      lines: [{ id: "a", amount: 100, eligible: true }],
      requested: 90,
      call: { fundingRate: 50, amountMax: 80, amountMin: 95 },
      projectName: "Pilot",
      awards: [{ id: "w", programme: "Fund", project: "pilot" }],
    }).findings.map((each) => each.text);
    expect(over).toEqual([
      "The request of 90.00 is over 50% of the eligible costs, which is 50.00.",
      "The request of 90.00 is over the call's maximum of 80.00.",
      "The request of 90.00 is under the call's minimum of 95.00.",
      'Fund already funded "pilot". Check that this budget asks for different work.',
    ]);
    expect(
      checkBudget({
        lines: [{ id: "a", amount: 10, eligible: true }],
        requested: 20,
        call: {},
      }).findings[0].text,
    ).toBe("The request of 20.00 is more than the eligible costs of 10.00.");
  });

  it("lets a screen say a finding in its own words, and falls back to the stored sentence", () => {
    const words: FindingWords = {
      ...FINDING_WORDS,
      sentences: {
        ...FINDING_WORDS.sentences,
        "row.over-limit": "{item}: {used} {unit}, at most {limit}.",
        "budget.over-max": "{requested} > {max}",
      },
      item: "Point {number}",
      units: { ...FINDING_WORDS.units, WORDS: "besed" },
      money: (amount) => `€${amount}`,
    };
    const [limit] = checkApplication(input({})).filter(
      (each) => each.check === "row.over-limit",
    );
    expect(findingSentence(limit, words)).toBe("Point 2: 4 besed, at most 3.");
    const [max] = checkBudget({
      lines: [{ id: "a", amount: 100, eligible: true }],
      requested: 90,
      call: { amountMax: 80 },
    }).findings;
    expect(findingSentence(max, words)).toBe("€90 > €80");
    expect(
      findingSentence({ check: "row.missing", text: "Stored." }, words),
    ).toBe("Stored.");
    expect(
      findingSentence(
        { check: "review.other", text: "From the reviewer.", params: {} },
        words,
      ),
    ).toBe("From the reviewer.");
    expect(isFindingCheck("row.missing")).toBe(true);
    expect(isFindingCheck("toString")).toBe(false);
  });
});
