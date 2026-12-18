#!/usr/bin/env node
// Bring the Grant workflows of a local Switchboard up to this repo's plan:
// rebuild the ones built from an older plan, repin them to the local piece,
// create the ones the plan has and the drive lacks, and switch off the old
// ones a newer plan replaced (ADR 0024, ADR 0026, ADR 0036).
//
//   bun run workflows:update [--url http://localhost:7179] [--app http://localhost:2179]
//     [--token <publisher bearer> --keypair <publisher keypair file>]
//
// Without --keypair it runs the seed with your bearer token (`ph access-token`)
// and no publisher signature, so the Switchboard signs the writes. The seed
// refuses that unless the Switchboard is on this machine, and warns when it
// checks permissions: the workflows then run as the Switchboard's identity. With --keypair (or GRANTS_PUBLISHER_KEYPAIR) it signs
// as the workflow publisher, whose token --token or GRANTS_PUBLISHER_TOKEN gives.
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import config from "../powerhouse.config.json" with { type: "json" };
import { createJiti } from "jiti";

// The library imports the TypeScript plan, so it is loaded through jiti.
/** @type {typeof import("./lib/seed-workflows.mjs")} */
const { seedWorkflows, switchboardOrigin } = await createJiti(
  import.meta.url,
).import("./lib/seed-workflows.mjs");

const argOf = (/** @type {string} */ name) => {
  const at = process.argv.indexOf(name);
  return at > 0 && process.argv[at + 1] ? process.argv[at + 1] : undefined;
};
const origin = switchboardOrigin(
  argOf("--url") ?? `http://localhost:${config.reactor?.port ?? 4001}`,
);
const appUrl = argOf("--app") ?? "http://localhost:2179";
const keypair =
  argOf("--keypair") ??
  (process.env.GRANTS_PUBLISHER_KEYPAIR?.trim() || undefined);
const publisherToken =
  argOf("--token") ?? (process.env.GRANTS_PUBLISHER_TOKEN?.trim() || undefined);
const asPublisher = keypair !== undefined;

const myToken = () =>
  execFileSync("ph-cli", ["access-token"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  })
    .trim()
    .split("\n")
    .at(-1);

try {
  const result = await seedWorkflows({
    graphqlUrl: `${origin}/graphql`,
    origin,
    appUrl,
    env: { ...process.env, GRANTS_SEED_TURN_ON: "1", GRANTS_APP_URL: appUrl },
    token: asPublisher ? (publisherToken ?? myToken()) : myToken(),
    signed: true,
    // Unsigned only on this machine, where the seed checks it is allowed.
    unsigned: !asPublisher,
    ...(asPublisher ? { keypairPath: resolve(keypair) } : {}),
    force: true,
    ...(argOf("--drive") !== undefined ? { drive: argOf("--drive") } : {}),
    // Run by hand, the seed makes a Workflow Studio drive when there is none.
    createDrive: true,
    log: (line) => console.log(line),
  });
  console.log(
    `Workflows: ${result.outcome}. Created ${result.createdWorkflows?.length ?? 0}, rebuilt ${result.rebuilt?.length ?? 0}, moved ${result.repinned?.length ?? 0}, switched off ${result.retired?.length ?? 0}, left as they were ${(result.held?.length ?? 0) + (result.failed?.length ?? 0)}.`,
  );
} catch (error) {
  console.error(
    `[grants-workflows] ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exitCode = 1;
}
