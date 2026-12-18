import { GrantApplication } from "document-models/grant-application";
import { describe, expect, it } from "vitest";
import {
  ALICE,
  BOB,
  CAROL,
  SERVER,
  signed,
} from "../../../../../tests/support/signed.js";
import { unzipFiles } from "../../../kit/files/index.js";
import { strings } from "../../../ui/strings.js";
import type { UploadTrouble } from "../../evidence.js";
import { askedItems } from "../call.js";
import type { CheckFindingInput } from "../findings.js";
import {
  makePackage,
  PACKAGE_MIME,
  saidAboutPackage,
} from "../make-package.js";
import type {
  MadePackage,
  MakePackageInput,
  PackagePorts,
} from "../make-package.js";
import type { PackageLabels } from "../package.js";
import { fill } from "../text.js";
import type { PackagePurpose } from "../types.js";
import { aCall, evidence, requirement } from "./fixtures.js";

const { actions, reducer, utils } = GrantApplication;
type Doc = ReturnType<typeof utils.createDocument>;
type AnyAction = Parameters<typeof reducer>[1];

const t = strings.application;

const BUILT_AT = "2026-10-20T10:30:00.000Z";
const FILE_NAME = "submit-2026-10-20-1030.zip";
const REF = "attachment://v1:package-hash" as const;

/** Alice decides, Bob is listed without deciding, Carol is not listed. */
const people = [
  { address: ALICE, name: "Alice", mayDecide: true },
  { address: BOB, name: "Bob", mayDecide: false },
];
const alice = <T extends AnyAction>(action: T): T => signed(action, ALICE);
const bob = <T extends AnyAction>(action: T): T => signed(action, BOB);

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

const call = aCall({
  requirements: [
    requirement("req-1", { number: "1", text: "Describe the project." }),
    requirement("req-2", {
      number: "2",
      text: "The tax certificate and the team's CVs.",
      kind: "DOCUMENT",
    }),
    requirement("req-3", { number: "3", mandatory: false }),
  ],
});

const files = [
  evidence("evidence-tax"),
  evidence("evidence-cv", { kind: "CV", personal: true }),
];

const note: CheckFindingInput = {
  id: "code-row-long",
  check: "row.over-limit",
  blocks: false,
  rowId: "row-1",
  text: "The answer is close to its limit.",
};
const blocker: CheckFindingInput = {
  id: "code-budget-over-max",
  check: "budget.over-max",
  blocks: true,
  rowId: null,
  text: "The amount requested is over the call's maximum.",
};

/** Apply the actions in order. Fails when one is refused. */
function apply(document: Doc, ...steps: AnyAction[]): Doc {
  let next = document;
  for (const step of steps) {
    next = reducer(next, step);
    const error = next.operations.global.at(-1)?.error;
    if (error) throw new Error(`${step.type} was refused: ${error}`);
  }
  return next;
}

/** Being prepared, matched to version 1 of the call. No row is written. */
function preparing(): Doc {
  return apply(
    utils.createDocument(),
    actions.setCall({
      callId: "call-1",
      companyId: "company-1",
      role: "ALONE",
      people,
    }),
    actions.syncCall({
      callVersion: 1,
      requirements: call.requirements.map((each) => ({
        id: each.id,
        rowId: `row-${each.number}`,
        mandatory: each.mandatory,
        gone: false,
        changedIn: 1,
      })),
      conditions: [],
    }),
    bob(
      actions.confirmReading({
        callVersion: 1,
        at: "2026-10-01T09:00:00.000Z",
      }),
    ),
    alice(
      actions.decide({
        go: true,
        reason: "A good fit.",
        at: "2026-10-02T09:00:00.000Z",
      }),
    ),
  );
}

/**
 * Every mandatory row confirmed and the optional one skipped. The checks
 * have not run since, so they are not current.
 */
function settled(): Doc {
  return apply(
    preparing(),
    bob(
      actions.writeRow({
        rowId: "row-1",
        statements: [
          { id: "s-1", text: "We build a pilot line.", sources: [] },
        ],
        evidenceIds: [],
      }),
    ),
    bob(actions.confirmRow({ rowId: "row-1" })),
    bob(
      actions.writeRow({
        rowId: "row-2",
        statements: [],
        evidenceIds: ["evidence-tax", "evidence-cv"],
      }),
    ),
    bob(actions.confirmRow({ rowId: "row-2" })),
    bob(actions.skipRow({ rowId: "row-3" })),
  );
}

/** Submitted with `package-sent`, and answering a request that names row 1. */
function answering(): Doc {
  return apply(
    settled(),
    actions.recordChecks({ findings: [], at: "2026-10-10T09:00:00.000Z" }),
    bob(
      actions.addPackage({
        id: "package-sent",
        purpose: "SUBMIT",
        file: { ref: REF, name: "sent.zip", mimeType: PACKAGE_MIME },
        personalFileIds: [],
        builtAt: "2026-10-10T09:00:00.000Z",
        callVersion: 1,
      }),
    ),
    alice(
      actions.markSubmitted({
        packageId: "package-sent",
        at: "2026-10-11T09:00:00.000Z",
        reference: "REF-1",
      }),
    ),
    bob(
      actions.recordRequest({
        id: "request-1",
        receivedAt: "2026-11-02T08:00:00.000Z",
        dueAt: "2026-11-12T16:00:00.000Z",
        timeZone: "Europe/Brussels",
        text: "Send the description again.",
        rowIds: ["row-1"],
      }),
    ),
  );
}

type WorldOptions = {
  /** Who signs every write. Null sends it unsigned. Bob by default. */
  signer?: string | null;
  /** What the coded checks find. */
  findings?: CheckFindingInput[];
  /** Evidence whose bytes can't be fetched. */
  unfetched?: string[];
  trouble?: UploadTrouble | null;
  /** When set, every write is refused whole with this reason, as a denied write is. */
  denied?: string;
  /** When set, gathering the findings throws this. */
  checksThrow?: Error;
};

/**
 * The ports over the real reducer. A write applies its actions in order,
 * signed by `signer`, and a refused one doesn't stop the rest, as the
 * reactor does. `log` lists every port call.
 */
function world(start: Doc, options: WorldOptions = {}) {
  const signer = options.signer === undefined ? BOB : options.signer;
  const log: string[] = [];
  const uploads: Uint8Array[] = [];
  let document = start;
  let ids = 0;
  const ports: PackagePorts = {
    gatherFindings: (at) => {
      log.push(`checks@${at}`);
      if (options.checksThrow) return Promise.reject(options.checksThrow);
      return Promise.resolve(options.findings ?? []);
    },
    bytesOf: (evidenceId) => {
      log.push(`fetch:${evidenceId}`);
      return Promise.resolve(
        options.unfetched?.includes(evidenceId)
          ? null
          : new TextEncoder().encode(`bytes of ${evidenceId}`),
      );
    },
    upload: (bytes, fileName) => {
      log.push(`upload:${fileName}`);
      uploads.push(bytes);
      return Promise.resolve({ ref: REF, trouble: options.trouble ?? null });
    },
    write: (sent) => {
      log.push(`write:${sent.map((action) => action.type).join(",")}`);
      if (options.denied !== undefined) {
        return Promise.resolve({ ok: false, message: options.denied });
      }
      const refusals: string[] = [];
      for (const action of sent) {
        document = reducer(
          document,
          signer === null ? action : signed(action, signer),
        );
        const error = document.operations.global.at(-1)?.error;
        if (error) refusals.push(error);
      }
      return Promise.resolve(
        refusals.length === 0
          ? { ok: true, message: null }
          : { ok: false, message: refusals.join(" ") },
      );
    },
    newId: () => {
      log.push("newId");
      return `package-${(ids += 1)}`;
    },
    now: () => BUILT_AT,
  };
  return {
    ports,
    log,
    uploads,
    application: () => document.state.global,
    /** What the screen hands over: the application as it stood when the person asked. */
    input: (
      purpose: PackagePurpose,
      changes: Partial<MakePackageInput> = {},
    ): MakePackageInput => ({
      purpose,
      applicationId: "app-1",
      state: start.state.global,
      call,
      items: askedItems(start.state.global, call),
      evidence: files,
      labels,
      ...changes,
    }),
  };
}

describe("makePackage: a package to submit", () => {
  it("runs the checks when it is built, uploads, then writes the checks and the package together, checks first", async () => {
    const w = world(settled(), { findings: [note] });
    const made = await makePackage(w.ports, w.input("SUBMIT"));

    expect(made).toEqual({
      outcome: "BUILT",
      packageId: "package-1",
      fileName: FILE_NAME,
      personal: 1,
    });
    // The CV is listed and never fetched: a personal file stays out of the zip.
    expect(w.log).toEqual([
      `checks@${BUILT_AT}`,
      "fetch:evidence-tax",
      `upload:${FILE_NAME}`,
      "newId",
      "write:RECORD_CHECKS,ADD_PACKAGE",
    ]);
    const application = w.application();
    expect(application.checkedAt).toBe(BUILT_AT);
    expect(application.findings).toMatchObject([
      { id: note.id, from: "CODE", blocks: false, state: "OPEN" },
    ]);
    expect(application.packages).toEqual([
      {
        id: "package-1",
        purpose: "SUBMIT",
        file: { ref: REF, name: FILE_NAME, mimeType: PACKAGE_MIME },
        personalFileIds: ["evidence-cv"],
        builtAt: BUILT_AT,
        callVersion: 1,
        outdated: false,
      },
    ]);
    const zipped = unzipFiles(w.uploads[0]);
    expect(
      zipped.files.some(
        (each) =>
          new TextDecoder().decode(each.bytes) === "bytes of evidence-tax",
      ),
    ).toBe(true);
  });

  it("gets its package on stale checks only because the same write stores new ones first", async () => {
    const stale = settled();
    expect(stale.state.global.checkedAt).toBeNull();
    // The other way round, the reducer refuses the package.
    const reversed = reducer(
      stale,
      bob(
        actions.addPackage({
          id: "package-1",
          purpose: "SUBMIT",
          file: { ref: REF, name: FILE_NAME, mimeType: PACKAGE_MIME },
          personalFileIds: [],
          builtAt: BUILT_AT,
          callVersion: 1,
        }),
      ),
    );
    expect(reversed.operations.global.at(-1)?.error).toMatch(
      /Run the checks again/,
    );

    const w = world(stale);
    expect(await makePackage(w.ports, w.input("SUBMIT"))).toMatchObject({
      outcome: "BUILT",
    });
    expect(w.application().packages).toHaveLength(1);
  });

  it("clears a blocker an earlier run stored, in the same write, so a fixed fault doesn't stop the package", async () => {
    const blocked = apply(
      settled(),
      actions.recordChecks({
        findings: [blocker],
        at: "2026-10-19T09:00:00.000Z",
      }),
    );
    const w = world(blocked);
    const made = await makePackage(w.ports, w.input("SUBMIT"));

    expect(made).toMatchObject({ outcome: "BUILT" });
    expect(w.application().findings).toEqual([]);
    expect(w.application().packages).toHaveLength(1);
  });

  it("stores only the checks when one blocks, and builds nothing", async () => {
    const w = world(settled(), { findings: [note, blocker] });
    const made = await makePackage(w.ports, w.input("SUBMIT"));

    expect(made).toEqual({ outcome: "NOT_READY", blocking: 1, waiting: 0 });
    expect(w.log).toEqual([`checks@${BUILT_AT}`, "write:RECORD_CHECKS"]);
    const application = w.application();
    expect(application.packages).toEqual([]);
    expect(application.checkedAt).toBe(BUILT_AT);
    expect(application.findings.map((each) => each.id)).toEqual([
      note.id,
      blocker.id,
    ]);
  });

  it("stores only the checks while a mandatory item isn't settled, and counts both", async () => {
    const w = world(preparing(), { findings: [blocker] });
    const made = await makePackage(w.ports, w.input("SUBMIT"));

    // Rows 1 and 2 are mandatory and open. Row 3 is optional.
    expect(made).toEqual({ outcome: "NOT_READY", blocking: 1, waiting: 2 });
    expect(w.log).toEqual([`checks@${BUILT_AT}`, "write:RECORD_CHECKS"]);
    expect(w.application().packages).toEqual([]);
    expect(w.application().checkedAt).toBe(BUILT_AT);
  });

  it("says why when the checks it stores alone are refused", async () => {
    const w = world(settled(), {
      findings: [blocker],
      denied: "Sign in to change this.",
    });
    const made = await makePackage(w.ports, w.input("SUBMIT"));

    expect(made).toEqual({
      outcome: "CHECKS_REFUSED",
      message: "Sign in to change this.",
    });
    expect(w.application().checkedAt).toBeNull();
    expect(w.application().packages).toEqual([]);
  });

  it("needs the call, and asks nothing without it", async () => {
    const w = world(settled());
    const made = await makePackage(w.ports, w.input("SUBMIT", { call: null }));

    expect(made).toEqual({ outcome: "NO_CALL" });
    expect(w.log).toEqual([]);
  });

  it.each([
    ["Carol, who is not listed", CAROL],
    ["the server", SERVER],
    ["nobody", null],
  ])(
    "leaves the checks stored and adds no package when signed by %s",
    async (_who, signer) => {
      const w = world(settled(), { signer, findings: [note] });
      const made = await makePackage(w.ports, w.input("SUBMIT"));

      expect(made).toMatchObject({ outcome: "REFUSED" });
      if (made.outcome !== "REFUSED") throw new Error(made.outcome);
      expect(made.message).toMatch(/./);
      expect(w.log.at(-1)).toBe("write:RECORD_CHECKS,ADD_PACKAGE");
      // The reactor applies the rest of a write, so the checks went in.
      expect(w.application().checkedAt).toBe(BUILT_AT);
      expect(w.application().packages).toEqual([]);
    },
  );

  it.each([
    ["Alice", ALICE],
    ["Bob", BOB],
    ["Carol", CAROL],
    ["the server", SERVER],
    ["nobody", null],
  ])(
    "never leaves a package without the checks it came with, signed by %s",
    async (who, signer) => {
      // Older checks that are still current would let a package in on their own.
      const checkedBefore = apply(
        settled(),
        actions.recordChecks({ findings: [], at: "2026-10-19T09:00:00.000Z" }),
      );
      const w = world(checkedBefore, { signer, findings: [note] });
      const made = await makePackage(w.ports, w.input("SUBMIT"));

      const listed = who === "Alice" || who === "Bob";
      expect(made.outcome).toBe(listed ? "BUILT" : "REFUSED");
      const application = w.application();
      expect(application.packages).toHaveLength(listed ? 1 : 0);
      for (const each of application.packages) {
        expect(application.checkedAt).toBe(each.builtAt);
        expect(application.findings.map((one) => one.id)).toEqual([note.id]);
      }
    },
  );

  it("sends nothing when the checks it found can't be stored, so no package goes in without them", async () => {
    const unfit = { ...note, text: 7 as unknown as string };
    const w = world(settled(), { findings: [unfit] });
    const made = await makePackage(w.ports, w.input("SUBMIT"));

    expect(made).toMatchObject({ outcome: "FAILED" });
    expect(w.log.some((each) => each.startsWith("write:"))).toBe(false);
    expect(w.application().packages).toEqual([]);
    expect(w.application().checkedAt).toBeNull();
  });

  it("is marked outdated when the call moved on while it was built", async () => {
    const w = world(settled());
    const before = settled().state.global;
    const made = await makePackage(
      w.ports,
      w.input("SUBMIT", { state: { ...before, callVersion: 0 } }),
    );

    expect(made).toMatchObject({ outcome: "BUILT" });
    expect(w.application().packages[0]).toMatchObject({
      callVersion: 0,
      outdated: true,
    });
  });
});

describe("makePackage: the steps before the write", () => {
  it("stops when a file can't be fetched, and writes nothing", async () => {
    const w = world(settled(), { unfetched: ["evidence-tax"] });
    const made = await makePackage(w.ports, w.input("SUBMIT"));

    expect(made).toEqual({
      outcome: "FILE_NOT_FETCHED",
      evidenceId: "evidence-tax",
    });
    expect(w.log).toEqual([`checks@${BUILT_AT}`, "fetch:evidence-tax"]);
    expect(w.application().checkedAt).toBeNull();
    expect(w.application().packages).toEqual([]);
  });

  it("stops when the upload fails, and writes nothing", async () => {
    const trouble: UploadTrouble = { kind: "TOO_LARGE" };
    const w = world(settled(), { trouble });
    const made = await makePackage(w.ports, w.input("SUBMIT"));

    expect(made).toEqual({ outcome: "UPLOAD_FAILED", trouble });
    expect(w.log.at(-1)).toBe(`upload:${FILE_NAME}`);
    expect(w.application().packages).toEqual([]);
  });

  it("takes the server's reference when it already holds the same bytes", async () => {
    const stored = "attachment://v1:stored-copy";
    const w = world(settled(), {
      trouble: { kind: "ALREADY_STORED", ref: stored },
    });
    expect(await makePackage(w.ports, w.input("SUBMIT"))).toMatchObject({
      outcome: "BUILT",
    });
    expect(w.application().packages[0]?.file.ref).toBe(stored);

    const unnamed = world(settled(), {
      trouble: { kind: "ALREADY_STORED", ref: null },
    });
    await makePackage(unnamed.ports, unnamed.input("SUBMIT"));
    expect(unnamed.application().packages[0]?.file.ref).toBe(REF);
  });

  it("says what went wrong when a step throws, and writes nothing", async () => {
    const w = world(settled(), {
      checksThrow: new Error("The form reader stopped."),
    });
    const made = await makePackage(w.ports, w.input("SUBMIT"));

    expect(made).toEqual({
      outcome: "FAILED",
      why: "The form reader stopped.",
    });
    expect(w.log).toEqual([`checks@${BUILT_AT}`]);
  });
});

describe("makePackage: packages that need no checks", () => {
  it("builds a review package without running the checks, and leaves them as they were", async () => {
    const w = world(preparing(), { findings: [blocker] });
    const made = await makePackage(w.ports, w.input("REVIEW"));

    expect(made).toMatchObject({
      outcome: "BUILT",
      packageId: "package-1",
      fileName: "review-2026-10-20-1030.zip",
    });
    expect(w.log).toEqual([
      "upload:review-2026-10-20-1030.zip",
      "newId",
      "write:ADD_PACKAGE",
    ]);
    expect(w.application().checkedAt).toBeNull();
    expect(w.application().findings).toEqual([]);
    expect(w.application().packages[0]).toMatchObject({
      purpose: "REVIEW",
      builtAt: BUILT_AT,
    });
  });

  it("builds a package that answers the funder without running the checks", async () => {
    const start = answering();
    const checkedAt = start.state.global.checkedAt;
    const w = world(start);
    const made = await makePackage(w.ports, w.input("ANSWER"));

    expect(made).toMatchObject({
      outcome: "BUILT",
      fileName: "answer-2026-10-20-1030.zip",
    });
    expect(w.log.some((each) => each.startsWith("checks@"))).toBe(false);
    expect(w.log.at(-1)).toBe("write:ADD_PACKAGE");
    expect(w.application().checkedAt).toBe(checkedAt);
    expect(w.application().packages.at(-1)).toMatchObject({
      id: "package-1",
      purpose: "ANSWER",
    });
  });
});

describe("saidAboutPackage", () => {
  const titleOf = (evidenceId: string) => `Title of ${evidenceId}`;
  const cases: [MadePackage, { ok: boolean; message: string | null }][] = [
    [
      {
        outcome: "BUILT",
        packageId: "package-1",
        fileName: FILE_NAME,
        personal: 2,
      },
      {
        ok: true,
        message: fill(t.packageBuilt, { file: FILE_NAME, personal: 2 }),
      },
    ],
    [{ outcome: "NO_CALL" }, { ok: false, message: t.checksNoCall }],
    [
      { outcome: "NOT_READY", blocking: 2, waiting: 1 },
      {
        ok: false,
        message: fill(t.packageNotBuilt, { blocking: 2, waiting: 1 }),
      },
    ],
    [
      { outcome: "CHECKS_REFUSED", message: "Sign in to change this." },
      { ok: false, message: "Sign in to change this." },
    ],
    [
      { outcome: "REFUSED", message: "Only a listed person may do this." },
      { ok: false, message: "Only a listed person may do this." },
    ],
    [
      { outcome: "FILE_NOT_FETCHED", evidenceId: "evidence-tax" },
      {
        ok: false,
        message: fill(t.packageFileNotFetched, {
          file: "Title of evidence-tax",
        }),
      },
    ],
    [
      { outcome: "FILES_MISSING", missing: ["evidence-a", "evidence-b"] },
      {
        ok: false,
        message: fill(t.packageFileNotFetched, {
          file: "evidence-a, evidence-b",
        }),
      },
    ],
    [
      { outcome: "UPLOAD_FAILED", trouble: { kind: "TOO_LARGE" } },
      { ok: false, message: strings.errors.uploadTooLarge },
    ],
    [
      { outcome: "FAILED", why: "The form reader stopped." },
      {
        ok: false,
        message: fill(t.packageFailed, { why: "The form reader stopped." }),
      },
    ],
  ];

  it.each(cases)("says %o as the screen does", (made, said) => {
    expect(saidAboutPackage(made, titleOf)).toEqual(said);
  });

  it("says the counts of blockers and unsettled items", () => {
    const said = saidAboutPackage(
      { outcome: "NOT_READY", blocking: 3, waiting: 4 },
      titleOf,
    );
    expect(said.message).toContain("Blocking findings: 3");
    expect(said.message).toContain("Items not settled: 4");
  });
});
