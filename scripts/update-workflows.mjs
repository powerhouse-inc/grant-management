#!/usr/bin/env node
// Bring the Grant workflows of a local Switchboard up to this repo's plan:
// repin them to the local piece, create the ones the plan has and the drive
// lacks, and remove the old ones a newer plan replaced (ADR 0024, ADR 0026).
//
//   bun run workflows:update [--url http://localhost:7179] [--app http://localhost:2179]
//
// It runs the seed with your bearer token (`ph access-token`) and no publisher
// signature, so the Switchboard signs the writes: use it on your own machine,
// never on a shared server. A server uses the seed with its publisher.
import { execFileSync } from "node:child_process";
import config from "../powerhouse.config.json" with { type: "json" };
import { seedWorkflows } from "./lib/seed-workflows.mjs";

const argOf = (/** @type {string} */ name) => {
  const at = process.argv.indexOf(name);
  return at > 0 && process.argv[at + 1] ? process.argv[at + 1] : undefined;
};
const origin = (
  argOf("--url") ?? `http://localhost:${config.reactor?.port ?? 4001}`
).replace(/\/+$/, "");
const appUrl = argOf("--app") ?? "http://localhost:2179";
const token = execFileSync("ph-cli", ["access-token"], {
  encoding: "utf8",
  stdio: ["ignore", "pipe", "ignore"],
})
  .trim()
  .split("\n")
  .at(-1);

const result = await seedWorkflows({
  graphqlUrl: `${origin}/graphql`,
  origin,
  appUrl,
  env: { ...process.env, GRANTS_SEED_TURN_ON: "1", GRANTS_APP_URL: appUrl },
  token,
  signed: true,
  unsigned: true,
  force: true,
  ...(argOf("--drive") !== undefined ? { drive: argOf("--drive") } : {}),
  // Run by hand, the seed makes a Workflow Studio drive when there is none.
  createDrive: true,
  log: (line) => console.log(line),
});
console.log(
  `Workflows: ${result.outcome}. Created ${result.createdWorkflows?.length ?? 0}, moved ${result.repinned?.length ?? 0}, removed ${result.retired?.length ?? 0}.`,
);
