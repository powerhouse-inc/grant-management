#!/usr/bin/env node
// Give a running local Switchboard all Grant Management workflows and their
// connections by hand: what `bun run vetra` and a switchboard host do at start
// (hosts/switchboard/plugins/grants-workflows.js). Reads the same variables from .env.
//
//   node scripts/seed-workflows.mjs [--url http://localhost:7179] [--force]
//     [--token <bearer>] [--keypair .ph/.keypair.json]
//
// With sign-in on, the token and CLI keypair publish the workflows signed in.
// --force creates what was deleted again (the start-up plugin never does).
import { join } from "node:path";
import config from "../powerhouse.config.json" with { type: "json" };
import {
  envWithDotEnv,
  seedWorkflows,
} from "./lib/seed-workflows.mjs";

const defaultPort = config.reactor?.port ?? 4001;
const argOf = (/** @type {string} */ name) => {
  const at = process.argv.indexOf(name);
  return at > 0 && process.argv[at + 1] ? process.argv[at + 1] : undefined;
};
const origin = (
  argOf("--url") ?? `http://localhost:${defaultPort}`
).replace(/\/+$/, "");

// The Switchboard read .env when it started; read the same file, without overriding the shell.
const env = envWithDotEnv(join(process.cwd(), ".env"));

const token = argOf("--token") ?? env.PH_ACCESS_TOKEN;
const keypairPath = argOf("--keypair");
const result = await seedWorkflows({
  graphqlUrl: `${origin}/graphql`,
  origin,
  appUrl: `http://localhost:${config.vetra?.connectPort ?? 3001}`,
  markerPath: join(process.cwd(), ".ph", "grants-workflows.json"),
  env,
  ...(token !== undefined ? { token } : {}),
  ...(keypairPath !== undefined
    ? { keypairPath: join(process.cwd(), keypairPath) }
    : {}),
  waitMs: 10_000,
  force: process.argv.includes("--force"),
});
console.log(JSON.stringify(result));
