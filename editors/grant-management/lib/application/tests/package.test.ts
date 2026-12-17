import { describe, expect, it } from "vitest";
import { unzipFiles, zipFiles } from "../../../kit/files/index.js";
import { askedItems } from "../call.js";
import {
  CONTENTS_PATH,
  MANIFEST_PATH,
  buildPackage,
  canBuild,
  isSettled,
  neededEvidence,
  packageFileName,
  packagePreconditions,
  packageRows,
  planPackage,
  unsettledFor,
  withPersonalFiles,
} from "../package.js";
import type { PackageLabels, PackageManifest } from "../package.js";
import type { ApplicationState, CallView } from "../types.js";
import {
  aCall,
  aRequest,
  anApplication,
  evidence,
  requirement,
  row,
  statement,
} from "./fixtures.js";

const labels: PackageLabels = {
  purpose: { REVIEW: "To review", SUBMIT: "To submit", ANSWER: "To answer" },
  heading: "{purpose} · {title}",
  built: "Built {builtAt} · call version {version}",
  item: "Item {number}",
  extraItem: "Extra item",
  confirmed: "confirmed",
  notConfirmed: "not confirmed",
  answer: "{file} ({characters} characters, {words} words)",
  limit: "Limit: {limit} {unit}.",
  units: { CHARACTERS: "characters", WORDS: "words", PAGES: "pages" },
  personal: "Personal files listed, not included: {count}",
  missing: "Evidence without a file: {count}",
  budget: "total {total}, requested {requested}",
  notSet: "not set",
  budgetColumns: ["Category", "Description", "Amount", "Eligible"],
  eligible: "yes",
  notEligible: "no",
  disclosureHeading: "Use of AI",
  disclosureNone: "No statement was written by AI.",
  disclosureRow: "{item}: {written} of {total} by AI, {edited} edited",
  disclosureUses: "Uses:",
  disclosureUse: "{at} · {purpose} · {model}",
  aiPurposes: {
    JUDGE: "Judging the conditions",
    DRAFT: "Drafting answers",
    REVIEW: "Reviewing the package",
  },
};

const BUILT_AT = "2026-10-20T10:30:00.000Z";
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
const bytes = (value: string) => new TextEncoder().encode(value);

const call: CallView = aCall({
  requirements: [
    requirement("req-a", {
      number: "2.1",
      text: "Describe the project.",
      limit: 2000,
      limitUnit: "CHARACTERS",
    }),
    requirement("req-b", {
      number: "3",
      text: "The team's CVs and the tax certificate.",
      kind: "DOCUMENT",
    }),
    requirement("req-c", { number: "4", mandatory: false }),
  ],
});

const files = [
  evidence("tax", { file: fileOf("tax", "certificate.pdf") }),
  evidence("cv", {
    kind: "CV",
    personal: true,
    file: fileOf("cv", "cv-mira-example.pdf"),
  }),
  evidence("form", {
    kind: "EMPLOYMENT_FORM",
    personal: false,
    file: fileOf("form", "employment.pdf"),
  }),
  evidence("nofile", { file: null }),
];

function fileOf(id: string, name: string) {
  return {
    ref: `attachment://v1:${id}` as const,
    name,
    mimeType: "application/pdf",
  };
}

function settled(changes: Partial<ApplicationState> = {}): ApplicationState {
  return anApplication({
    rows: [
      row("a", {
        state: "CONFIRMED",
        statements: [
          statement("s1", "We build a pilot line.", {
            madeBy: "MODEL",
            edited: true,
          }),
          statement("s2", "It runs for twelve months."),
        ],
      }),
      row("b", {
        state: "CONFIRMED",
        evidenceIds: ["tax", "cv", "form", "nofile", "lost"],
      }),
      row("c", { state: "NOT_NEEDED", mandatory: false }),
    ],
    budget: [
      {
        id: "l1",
        category: "Staff",
        description: 'Two engineers, "senior"',
        amount: 30000,
        eligible: true,
      },
      {
        id: "l2",
        category: "Travel",
        description: "",
        amount: 1500.5,
        eligible: false,
      },
    ],
    requested: 21000,
    ...changes,
  });
}

function plan(
  state: ApplicationState,
  purpose: "REVIEW" | "SUBMIT" | "ANSWER" = "SUBMIT",
  theCall: CallView = call,
) {
  return planPackage({
    purpose,
    applicationId: "app-1",
    state,
    call: theCall,
    items: askedItems(state, theCall),
    evidence: files,
    builtAt: BUILT_AT,
    labels,
  });
}

describe("what settled means", () => {
  it("is a row that is confirmed or not needed", () => {
    expect(isSettled(row("a", { state: "CONFIRMED" }))).toBe(true);
    expect(isSettled(row("a", { state: "NOT_NEEDED" }))).toBe(true);
    expect(isSettled(row("a", { state: "DRAFTED" }))).toBe(false);
    expect(isSettled(row("a", { state: "ASKED" }))).toBe(false);
    expect(isSettled(row("a"))).toBe(false);
  });

  it("to submit, waits for every mandatory row and for no optional one", () => {
    const state = anApplication({
      rows: [
        row("a", { state: "CONFIRMED" }),
        row("b", { state: "DRAFTED" }),
        row("c", { mandatory: false }),
        row("d"),
      ],
    });
    expect(unsettledFor(state, "SUBMIT").map((each) => each.id)).toEqual([
      "b",
      "d",
    ]);
  });

  it("to answer, waits for every row an open request names, mandatory or not", () => {
    const state = anApplication({
      stage: "ANSWERING",
      requests: [
        aRequest("r1", { rowIds: ["c", "a"] }),
        aRequest("r2", {
          rowIds: ["d"],
          answeredAt: "2026-11-10T10:00:00.000Z",
        }),
      ],
      rows: [
        row("a", { state: "CONFIRMED" }),
        row("b"),
        row("c", { mandatory: false }),
        row("d"),
      ],
    });
    expect(unsettledFor(state, "ANSWER").map((each) => each.id)).toEqual(["c"]);
  });

  it("a review package waits for nothing", () => {
    expect(unsettledFor(anApplication({ rows: [row("a")] }), "REVIEW")).toEqual(
      [],
    );
  });
});

describe("packagePreconditions", () => {
  const live = { callLoaded: true, blockers: 0 };

  it("asks nothing of a review package", () => {
    const none = packagePreconditions(anApplication(), "REVIEW", live);
    expect(none).toEqual([]);
    expect(canBuild(none)).toBe(true);
  });

  it("to submit: the stage, the call, the rows and no blocking finding", () => {
    const ready = packagePreconditions(settled(), "SUBMIT", live);
    expect(ready.map((each) => each.key)).toEqual([
      "STAGE",
      "CALL",
      "ROWS",
      "BLOCKERS",
    ]);
    expect(canBuild(ready)).toBe(true);
  });

  it("says how many rows and blocking findings are in the way", () => {
    const state = anApplication({ rows: [row("a"), row("b")] });
    const blocked = packagePreconditions(state, "SUBMIT", {
      callLoaded: true,
      blockers: 3,
    });
    expect(blocked.find((each) => each.key === "ROWS")).toEqual({
      key: "ROWS",
      met: false,
      count: 2,
    });
    expect(blocked.find((each) => each.key === "BLOCKERS")).toEqual({
      key: "BLOCKERS",
      met: false,
      count: 3,
    });
    expect(canBuild(blocked)).toBe(false);
  });

  it("can't promise a package to submit while the call isn't loaded", () => {
    const waiting = packagePreconditions(settled(), "SUBMIT", {
      callLoaded: false,
      blockers: 0,
    });
    expect(waiting.find((each) => each.key === "CALL")?.met).toBe(false);
    expect(waiting.find((each) => each.key === "BLOCKERS")?.met).toBe(false);
  });

  it("allows a package to submit after a missed deadline, and not once submitted", () => {
    const stageOf = (stage: ApplicationState["stage"]) =>
      packagePreconditions(settled({ stage }), "SUBMIT", live).find(
        (each) => each.key === "STAGE",
      )?.met;
    expect(stageOf("PREPARING")).toBe(true);
    expect(stageOf("MISSED")).toBe(true);
    expect(stageOf("SUBMITTED")).toBe(false);
    expect(stageOf("CONSIDERING")).toBe(false);
  });

  it("to answer: the funder's open request and its rows", () => {
    const state = anApplication({
      stage: "ANSWERING",
      requests: [aRequest("r1", { rowIds: ["a"] })],
      rows: [row("a"), row("b")],
    });
    expect(packagePreconditions(state, "ANSWER", live)).toEqual([
      { key: "STAGE", met: true, count: 0 },
      { key: "ROWS", met: false, count: 1 },
    ]);
    expect(
      canBuild(
        packagePreconditions(
          { ...state, rows: [row("a", { state: "CONFIRMED" }), row("b")] },
          "ANSWER",
          live,
        ),
      ),
    ).toBe(true);
    expect(
      packagePreconditions(settled({ stage: "SUBMITTED" }), "ANSWER", live)[0]
        .met,
    ).toBe(false);
  });
});

describe("packageRows", () => {
  const state = anApplication({
    stage: "ANSWERING",
    requests: [aRequest("r1", { rowIds: ["a", "b"] })],
    rows: [
      row("a", { state: "CONFIRMED", statements: [statement("s", "Text")] }),
      row("b", { state: "DRAFTED", statements: [statement("s", "Text")] }),
      row("c", { state: "CONFIRMED", evidenceIds: ["tax"] }),
      row("d", { state: "NOT_NEEDED", statements: [statement("s", "Old")] }),
      row("e"),
    ],
  });
  const items = askedItems(state, null);
  const ids = (purpose: "REVIEW" | "SUBMIT" | "ANSWER") =>
    packageRows(state, items, purpose).map((each) => each.row.id);

  it("sends only confirmed rows to the funder", () => {
    expect(ids("SUBMIT")).toEqual(["a", "c"]);
  });

  it("answers with the confirmed rows of the open request only", () => {
    expect(ids("ANSWER")).toEqual(["a"]);
  });

  it("shows a reviewer every row with content, confirmed or not, and never one that is not needed", () => {
    expect(ids("REVIEW")).toEqual(["a", "b", "c"]);
  });
});

describe("planPackage", () => {
  it("names the package by its purpose and the minute it was built", () => {
    expect(packageFileName("SUBMIT", BUILT_AT)).toBe(
      "submit-2026-10-20-1030.zip",
    );
    expect(plan(settled()).fileName).toBe("submit-2026-10-20-1030.zip");
  });

  it("puts each row in its own folder, in the screen's order", () => {
    const paths = plan(settled()).entries.map((each) => each.path);
    expect(paths).toEqual([
      CONTENTS_PATH,
      MANIFEST_PATH,
      "01-item-2.1/answer.txt",
      "02-item-3/certificate.pdf",
      "budget.csv",
    ]);
  });

  it("lists a personal file and never includes it", () => {
    const built = plan(settled());
    expect(built.personalFileIds).toEqual(["cv", "form"]);
    expect(neededEvidence(built)).toEqual(["tax"]);
    const everything = JSON.stringify(built.entries);
    // Not the bytes, not the path and not even the name, which carries a person's name.
    expect(everything).not.toContain("cv-mira-example");
    expect(everything).not.toContain("employment.pdf");
    const item = built.manifest.items[1];
    expect(item.files).toEqual([
      { documentId: "tax", path: "02-item-3/certificate.pdf" },
    ]);
    expect(item.personalFiles).toEqual([
      { documentId: "cv", folder: "02-item-3" },
      { documentId: "form", folder: "02-item-3" },
    ]);
  });

  it("treats a CV or an employment form as personal even when its mark was lost", () => {
    // The fixture's employment form says personal: false.
    expect(plan(settled()).personalFileIds).toContain("form");
  });

  it("says which evidence has no file to include", () => {
    expect(plan(settled()).manifest.items[1].missing).toEqual([
      "nofile",
      "lost",
    ]);
  });

  it("writes the manifest the package carries", () => {
    const built = plan(settled());
    const entry = built.entries.find((each) => each.path === MANIFEST_PATH);
    const stored = JSON.parse(
      entry !== undefined && "text" in entry ? entry.text : "{}",
    ) as PackageManifest;
    expect(stored).toEqual(built.manifest);
    expect(stored).toMatchObject({
      applicationId: "app-1",
      callId: "call-1",
      callTitle: "Pilot lines for small makers",
      purpose: "SUBMIT",
      builtAt: BUILT_AT,
      callVersion: 1,
      aiRule: "ALLOWED",
      budget: { path: "budget.csv", total: 31500.5, requested: 21000 },
    });
    expect(stored.items[0]).toMatchObject({
      rowId: "a",
      folder: "01-item-2.1",
      number: "2.1",
      state: "CONFIRMED",
      limit: 2000,
      limitUnit: "CHARACTERS",
      answer: { path: "01-item-2.1/answer.txt", words: 10 },
    });
  });

  it("writes a list of contents a person can read", () => {
    const entry = plan(settled()).entries[0];
    const contents = "text" in entry ? entry.text : "";
    expect(contents).toContain("To submit · Pilot lines for small makers");
    expect(contents).toContain(`Built ${BUILT_AT} · call version 1`);
    expect(contents).toContain("01  Item 2.1 · confirmed");
    expect(contents).toContain("Limit: 2000 characters.");
    expect(contents).toContain("Personal files listed, not included: 2");
    expect(contents).toContain("Evidence without a file: 2");
    expect(contents).toContain(
      "budget.csv · total 31500.50, requested 21000.00",
    );
  });

  it("writes the budget as a table, with quotes where a cell needs them", () => {
    const entry = plan(settled()).entries.find(
      (each) => each.path === "budget.csv",
    );
    expect(entry !== undefined && "text" in entry ? entry.text : "").toBe(
      [
        "Category,Description,Amount,Eligible",
        'Staff,"Two engineers, ""senior""",30000.00,yes',
        "Travel,,1500.50,no",
        "",
      ].join("\n"),
    );
  });

  it("leaves the budget out of an answer to the funder", () => {
    const state = settled({
      stage: "ANSWERING",
      requests: [aRequest("r1", { rowIds: ["a"] })],
    });
    const built = plan(state, "ANSWER");
    expect(built.manifest.budget).toBeNull();
    expect(built.entries.map((each) => each.path)).toEqual([
      CONTENTS_PATH,
      MANIFEST_PATH,
      "01-item-2.1/answer.txt",
    ]);
  });

  it("adds the AI disclosure when the rule asks for it", () => {
    const state = settled({
      aiRule: "DISCLOSE",
      aiUses: [
        {
          id: "u1",
          at: "2026-10-02T08:00:00.000Z",
          model: "model-x",
          purpose: "DRAFT",
          rowId: "a",
        },
      ],
    });
    const entry = plan(state).entries.find(
      (each) => each.path === "ai-disclosure.txt",
    );
    const disclosure = entry !== undefined && "text" in entry ? entry.text : "";
    expect(disclosure).toContain("Item 2.1: 1 of 2 by AI, 1 edited");
    expect(disclosure).toContain(
      "2026-10-02 08:00 UTC · Drafting answers · model-x",
    );
    expect(disclosure).not.toMatch(/DRAFT|T08:00/);
    expect(disclosure).not.toContain("Item 3");
    expect(
      plan(settled()).entries.some((each) => each.path === "ai-disclosure.txt"),
    ).toBe(false);
  });

  it("discloses on the call's word too, and says so when no AI text is left", () => {
    const state = settled({
      rows: [
        row("a", {
          state: "CONFIRMED",
          statements: [statement("s", "Our own words.")],
        }),
      ],
    });
    const built = plan(
      state,
      "SUBMIT",
      aCall({
        ...call,
        aiRule: { rule: "DISCLOSE", source: null },
      }),
    );
    const entry = built.entries.find(
      (each) => each.path === "ai-disclosure.txt",
    );
    expect(entry !== undefined && "text" in entry ? entry.text : "").toContain(
      "No statement was written by AI.",
    );
  });

  it("gives two files with one name two paths, and keeps a file name inside its folder", () => {
    const twins = [
      evidence("one", { file: fileOf("one", "Offer.pdf") }),
      evidence("two", { file: fileOf("two", "offer.pdf") }),
      evidence("sly", { file: fileOf("sly", "../../outside.pdf") }),
    ];
    const state = anApplication({
      rows: [
        row("b", { state: "CONFIRMED", evidenceIds: ["one", "two", "sly"] }),
      ],
    });
    const built = planPackage({
      purpose: "SUBMIT",
      applicationId: "app-1",
      state,
      call,
      items: askedItems(state, call),
      evidence: twins,
      builtAt: BUILT_AT,
      labels,
    });
    expect(built.manifest.items[0].files.map((each) => each.path)).toEqual([
      "01-item-3/Offer.pdf",
      "01-item-3/offer-2.pdf",
      "01-item-3/outside.pdf",
    ]);
  });

  it("names the folder of an extra item after its text", () => {
    const state = anApplication({
      extraItems: [
        {
          id: "extra-1",
          from: "FUNDER",
          text: "A newer tax certificate",
          kind: "DOCUMENT",
          mandatory: true,
          limit: null,
          limitUnit: null,
          dueAt: null,
        },
      ],
      rows: [
        row("x", {
          askedById: "extra-1",
          state: "CONFIRMED",
          evidenceIds: ["tax"],
        }),
      ],
    });
    const built = plan(state);
    expect(built.manifest.items[0].folder).toBe("01-a-newer-tax-certificate");
    const entry = built.entries[0];
    expect("text" in entry ? entry.text : "").toContain("01  Extra item");
  });
});

describe("buildPackage", () => {
  const fetched = (id: string) =>
    id === "tax" ? bytes("%PDF tax certificate") : undefined;

  it("builds the same zip from the same plan, byte for byte", () => {
    const first = buildPackage(plan(settled()), fetched);
    const second = buildPackage(plan(settled()), fetched);
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(first.bytes).toEqual(second.bytes);
  });

  it("holds exactly the planned files", () => {
    const built = buildPackage(plan(settled()), fetched);
    if (!built.ok) throw new Error("not built");
    const unpacked = unzipFiles(built.bytes);
    expect(unpacked.problem).toBeNull();
    expect(unpacked.files.map((each) => each.path).sort()).toEqual(
      [
        CONTENTS_PATH,
        MANIFEST_PATH,
        "01-item-2.1/answer.txt",
        "02-item-3/certificate.pdf",
        "budget.csv",
      ].sort(),
    );
    const certificate = unpacked.files.find((each) =>
      each.path.endsWith("certificate.pdf"),
    );
    expect(text(certificate?.bytes ?? new Uint8Array())).toBe(
      "%PDF tax certificate",
    );
    const answer = unpacked.files.find((each) =>
      each.path.endsWith("answer.txt"),
    );
    expect(text(answer?.bytes ?? new Uint8Array())).toContain(
      "We build a pilot line.",
    );
  });

  it("builds nothing when a planned file can't be fetched, and names it", () => {
    expect(buildPackage(plan(settled()), () => undefined)).toEqual({
      ok: false,
      missing: ["tax"],
    });
  });
});

describe("withPersonalFiles", () => {
  const stored = () => {
    const built = buildPackage(plan(settled()), () => bytes("tax"));
    if (!built.ok) throw new Error("not built");
    return built.bytes;
  };

  it("adds each personal file to the folder of the row that lists it", () => {
    const whole = withPersonalFiles(stored(), [
      { documentId: "cv", name: "cv-mira-example.pdf", bytes: bytes("cv") },
    ]);
    expect(whole.problem).toBeNull();
    const unpacked = unzipFiles(whole.bytes ?? new Uint8Array());
    const added = unpacked.files.find(
      (each) => each.path === "02-item-3/cv-mira-example.pdf",
    );
    expect(text(added?.bytes ?? new Uint8Array())).toBe("cv");
    // Everything the stored package held is still there.
    expect(unpacked.files).toHaveLength(6);
  });

  it("never changes the stored package", () => {
    const zip = stored();
    const copy = zip.slice();
    withPersonalFiles(zip, [
      { documentId: "cv", name: "cv.pdf", bytes: bytes("cv") },
    ]);
    expect(zip).toEqual(copy);
  });

  it("puts a file the list doesn't place into a folder of its own", () => {
    const whole = withPersonalFiles(stored(), [
      { documentId: "other", name: "", bytes: bytes("x") },
    ]);
    const unpacked = unzipFiles(whole.bytes ?? new Uint8Array());
    expect(
      unpacked.files.some(
        (each) => each.path === "personal-files/personal-other",
      ),
    ).toBe(true);
  });

  it("takes no folder from a list that points outside the package", () => {
    const sly = zipFiles([
      {
        path: MANIFEST_PATH,
        bytes: bytes(
          JSON.stringify({
            items: [
              { personalFiles: [{ documentId: "cv", folder: "../outside" }] },
              { personalFiles: [{ documentId: 7, folder: "ok" }] },
              "not an item",
            ],
          }),
        ),
      },
    ]);
    const whole = withPersonalFiles(sly, [
      { documentId: "cv", name: "cv.pdf", bytes: bytes("cv") },
    ]);
    const unpacked = unzipFiles(whole.bytes ?? new Uint8Array());
    expect(unpacked.files.map((each) => each.path).sort()).toEqual([
      MANIFEST_PATH,
      "personal-files/cv.pdf",
    ]);
  });

  it("still works when the package's list can't be read", () => {
    const odd = zipFiles([{ path: MANIFEST_PATH, bytes: bytes("not json") }]);
    const whole = withPersonalFiles(odd, [
      { documentId: "cv", name: "cv.pdf", bytes: bytes("cv") },
    ]);
    expect(
      unzipFiles(whole.bytes ?? new Uint8Array()).files.map(
        (each) => each.path,
      ),
    ).toContain("personal-files/cv.pdf");
  });

  it("says so when the stored package is damaged", () => {
    const whole = withPersonalFiles(bytes("this is not a zip"), []);
    expect(whole.bytes).toBeNull();
    expect(whole.problem).toBeTruthy();
  });
});
