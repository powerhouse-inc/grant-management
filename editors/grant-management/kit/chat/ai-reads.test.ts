import { describe, expect, it } from "vitest";
import { z } from "zod";
import { askModel } from "../../../../pieces/grants/lib/ask-model.js";
import { TYPES } from "../../../../pieces/grants/lib/documents.js";
import {
  APPLICATION,
  asAlice,
  CALL,
  COMPANY_DRIVE,
  world,
} from "../../../../pieces/grants/lib/tests/world.js";
import { ALICE } from "../../../../tests/support/signed.js";
import { aiReadNotice, hasAiNotice } from "./ai-reads.js";

describe("what chat may read", () => {
  it("recognises the notice even when the agent truncates a long list", () => {
    expect(hasAiNotice('{"aiWithheld":true,"documents":[...')).toBe(true);
    expect(hasAiNotice({ document: { aiWithheld: true } })).toBe(false);
  });

  it("protects the call even without an application", () => {
    expect(aiReadNotice({ aiRule: { rule: "BANNED" } })).toContain("funder");
    expect(aiReadNotice({ aiRule: null })).toBeNull();
    expect(aiReadNotice({ aiRule: { rule: "NOT_STATED" } })).toBeNull();
  });

  it("withholds the application if its call cannot be checked", () => {
    expect(aiReadNotice(null, { aiRule: "ALLOWED" })).toContain("withheld");
  });

  // forbiddenByAiRule is private to the piece. Exercise it through askModel
  // with the jobs' in-memory ports. Chat uses the stricter drafting rule.
  it.each([
    ["ALLOWED", "BANNED", false],
    ["BANNED", "ALLOWED", false],
    ["NOT_STATED", "ALLOWED", false],
    ["ALLOWED", "NOT_STATED", true],
    ["DISCLOSE", "DISCLOSE", true],
  ] as const)(
    "application %s and call %s agree with drafting",
    async (app, call, readable) => {
      const w = world()
        .put(
          TYPES.call,
          "call",
          COMPANY_DRIVE,
          CALL.setCallAiRule({ rule: call }),
        )
        .put(
          TYPES.application,
          "app",
          COMPANY_DRIVE,
          APPLICATION.setCall({
            callId: "call",
            companyId: "company",
            role: "ALONE",
            people: [{ address: ALICE, name: "Alex Example", mayDecide: true }],
          }),
        )
        .reply({});
      if (app !== "NOT_STATED")
        w.act("app", asAlice(APPLICATION.setAiRule({ rule: app })));
      const job = await askModel(w.ports, {
        purpose: "DRAFT",
        about: "app",
        instructions: "Draft.",
        material: [],
        shape: z.object({}),
        checkQuotes: (answer) => answer,
      });
      if (!readable) expect(job).toMatchObject({ stopped: "AI_RULE" });
      expect(job.ok).toBe(readable);
      expect(
        aiReadNotice({ aiRule: { rule: call } }, { aiRule: app }) === null,
      ).toBe(job.ok);
    },
  );
});
