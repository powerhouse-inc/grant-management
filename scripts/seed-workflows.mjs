#!/usr/bin/env node
// Give a running Switchboard the Grant Management workflows and their
// connections by hand: what the switchboard host's plugin does at start
// (hosts/switchboard/plugins/grants-workflows.js). Reads the same variables from .env.
//
//   node scripts/seed-workflows.mjs [--url http://localhost:7179] [--force]
//     [--token <publisher bearer>] [--keypair <publisher keypair file>]
//     [--app-url https://connect.example/d/grant-management] [--turn-on]
//     [--drive <slug or id of Workflow Studio's drive>]
//   Without --drive it uses the Workflow Studio drive it finds (by its
//   preferred editor), and makes "Grants workflows" when there is none.
//
// --token or --keypair signs as the publisher, whatever .env says about open
// mode; the token defaults to GRANTS_PUBLISHER_TOKEN and the keypair to
// GRANTS_PUBLISHER_KEYPAIR. Against a Switchboard elsewhere (Docker, a server)
// pass --url and sign. --force creates what is missing although other Grant
// workflows exist. Only subgraphs/grants/auto-seed.ts forces at startup,
// with GRANTS_PUBLISHER_KEY. The host plugin runs without force (ADR 0051).
// If a non-forced run stops after moving pins but before creating new
// workflows, run again with --force. --turn-on switches signed
// workflows on (GRANTS_SEED_TURN_ON=1).
import { join, resolve } from "node:path";
import config from "../powerhouse.config.json" with { type: "json" };
import { createJiti } from "jiti";

// The library imports the TypeScript plan, so it is loaded through jiti.
/** @type {typeof import("./lib/seed-workflows.mjs")} */
const { envWithDotEnv, seedWorkflows, switchboardOrigin } = await createJiti(
  import.meta.url,
).import("./lib/seed-workflows.mjs");

const defaultPort = config.reactor?.port ?? 4001;
const argOf = (/** @type {string} */ name) => {
  const at = process.argv.indexOf(name);
  return at > 0 && process.argv[at + 1] ? process.argv[at + 1] : undefined;
};
const origin = switchboardOrigin(
  argOf("--url") ?? `http://localhost:${defaultPort}`,
);

// The Switchboard read .env when it started; read the same file, without overriding the shell.
const fileEnv = envWithDotEnv(join(process.cwd(), ".env"));
const appUrl = argOf("--app-url");
const env = {
  ...fileEnv,
  ...(appUrl !== undefined ? { GRANTS_APP_URL: appUrl } : {}),
  ...(process.argv.includes("--turn-on") ? { GRANTS_SEED_TURN_ON: "1" } : {}),
};

const tokenArg = argOf("--token");
const keypairArg = argOf("--keypair");
try {
  const result = await seedWorkflows({
    graphqlUrl: `${origin}/graphql`,
    origin,
    appUrl: `http://localhost:${config.vetra?.connectPort ?? 3001}`,
    env,
    signed: tokenArg !== undefined || keypairArg !== undefined,
    ...(tokenArg !== undefined ? { token: tokenArg } : {}),
    ...(keypairArg !== undefined ? { keypairPath: resolve(keypairArg) } : {}),
    waitMs: 10_000,
    force: process.argv.includes("--force"),
    ...(argOf("--drive") !== undefined ? { drive: argOf("--drive") } : {}),
    // Run by hand, the seed makes a Workflow Studio drive when there is none.
    createDrive: true,
  });
  console.log(JSON.stringify(result));
} catch (error) {
  console.error(
    `[grants-workflows] ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exitCode = 1;
}
