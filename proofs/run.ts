/**
 * Runs a proof of spec §11, or the match cases, with the owner's data. See proofs/README.md.
 *
 *   bun proofs/run.ts conditions proofs/owner/conditions.json [--stand-in]
 *   bun proofs/run.ts reviewer   proofs/owner/reviewer.json   [--stand-in]
 *   bun proofs/run.ts match      proofs/owner/match.json      [--stand-in] [--runs 3]
 *   bun proofs/run.ts sample --url <graphql> --applications <id,id,id> [--count 100] [--seed 1] [--vault-drive <id>] [--out <file>]
 *   bun proofs/run.ts score  proofs/owner/statements.md [--needed 100]
 *   bun proofs/run.ts items  --url <graphql> --applications <id,id,id>
 *
 * A proof that fails exits with 1, a wrong command with 2.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { TYPES, read } from "../pieces/grants/lib/documents.js";
import { envWithDotEnv } from "../scripts/lib/seed-workflows.mjs";
import { readCases } from "./cases.js";
import {
  ConditionCases,
  conditionsReport,
  runConditions,
  scoreConditions,
} from "./conditions.js";
import { MatchCases, matchReport, runMatches, scoreMatches } from "./match.js";
import { realModel } from "./model.js";
import {
  ReviewerCases,
  reviewerReport,
  runReviewer,
  scoreReviewer,
} from "./reviewer.js";
import {
  STATEMENTS_NEEDED,
  checklist,
  itemsAnsweredOrAsked,
  itemsReport,
  sampleStatements,
  scoreChecklist,
} from "./statements.js";
import { switchboardReader } from "./switchboard.js";

const [command, ...rest] = process.argv.slice(2);
const flag = (name: string) => {
  const at = rest.indexOf(`--${name}`);
  return at < 0 ? undefined : rest[at + 1];
};
const has = (name: string) => rest.includes(`--${name}`);
const file = rest.find((each) => !each.startsWith("--"));
const env = envWithDotEnv(".env", process.env);

function fail(message: string): never {
  console.error(message);
  process.exit(2);
}

function reader() {
  const url =
    flag("url") ?? fail("Give the Switchboard's GraphQL address with --url.");
  const token =
    flag("token") ??
    env.GRANTS_PROOF_TOKEN?.trim() ??
    fail("Give a bearer that may read the drive in GRANTS_PROOF_TOKEN.");
  return switchboardReader(url, token);
}

const applications = () =>
  (
    flag("applications") ?? fail("Name the applications with --applications.")
  ).split(",");

async function main(): Promise<boolean> {
  switch (command) {
    case "conditions": {
      const cases = readCases(
        file ?? fail("Name the case file."),
        ConditionCases,
      );
      const results = await runConditions(
        cases,
        has("stand-in") ? undefined : realModel(env),
      );
      console.log(conditionsReport(results));
      return scoreConditions(results).passed;
    }
    case "reviewer": {
      const cases = readCases(
        file ?? fail("Name the case file."),
        ReviewerCases,
      );
      const results = await runReviewer(
        cases,
        has("stand-in") ? undefined : realModel(env),
      );
      console.log(reviewerReport(results));
      return scoreReviewer(results).passed;
    }
    case "match": {
      const cases = readCases(file ?? fail("Name the case file."), MatchCases);
      const results = await runMatches(
        cases,
        has("stand-in") ? undefined : realModel(env),
        Number(flag("runs") ?? "1"),
      );
      console.log(matchReport(results));
      return scoreMatches(results).passed;
    }
    case "sample": {
      const ids = applications();
      const seed = Number(flag("seed") ?? "1");
      const { sample, written } = await sampleStatements(reader(), ids, {
        count: Number(flag("count") ?? STATEMENTS_NEEDED),
        seed,
        vaultDriveId: flag("vault-drive") ?? null,
      });
      const out = flag("out") ?? "proofs/owner/statements.md";
      writeFileSync(
        out,
        checklist(sample, { written, seed, applications: ids }),
      );
      console.log(
        `${sample.length} statements of ${written} written to ${out}. Give it to someone who didn't write them.`,
      );
      return true;
    }
    case "score": {
      const score = scoreChecklist(
        readFileSync(file ?? fail("Name the filled-in checklist."), "utf8"),
        Number(flag("needed") ?? STATEMENTS_NEEDED),
      );
      console.log(
        [
          "Proof 4: invents nothing",
          `Checked by: ${score.checker || "nobody named"}`,
          `${score.yes} yes, ${score.no} no, ${score.open} without a verdict, of ${score.total}; ${score.needed} needed.`,
          score.passed ? "PASS" : "FAIL",
        ].join("\n"),
      );
      return score.passed;
    }
    case "items": {
      const from = reader();
      let passed = true;
      for (const id of applications()) {
        const application = await read(from, TYPES.application, id);
        const callId = application?.state.callId;
        const call =
          callId == null ? null : await read(from, TYPES.call, callId);
        if (application === null || call === null)
          fail(`No application with a call: ${id}.`);
        const check = itemsAnsweredOrAsked(application.state, call.state);
        console.log(itemsReport(id, check));
        passed &&= check.passed;
      }
      return passed;
    }
    default:
      return fail(
        "Commands: conditions, reviewer, sample, score, items. See proofs/README.md.",
      );
  }
}

try {
  process.exit((await main()) ? 0 : 1);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(2);
}
