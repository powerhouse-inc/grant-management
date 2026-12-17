// @ts-check
/**
 * Creates the Grant Management workflows and their connections at Switchboard
 * start: the Grants connection, a reactor connection, the SMTP mail connection
 * and all 13 workflows from pieces/grants/lib/workflows.ts.
 * The work is in scripts/lib/seed-workflows.mjs; this only runs it.
 *
 * Listed in hosts/switchboard/host.js, so every host built on it receives the
 * workflows when its drives are ready: local vetra, the cli/desktop compounds
 * and a deployed switchboard that reads its host file. With sign-in on, set
 * PH_ACCESS_TOKEN and either PH_RENOWN_PRIVATE_KEY or a publisher keypair so
 * the actions are signed by the publisher; without them the start is left
 * alone with a log line. Off with GRANTS_SEED_WORKFLOWS=0.
 */
import { join } from "node:path";
import config from "../../../powerhouse.config.json" with { type: "json" };
import {
  envWithDotEnv,
  seedWorkflows,
} from "../../../scripts/lib/seed-workflows.mjs";

/**
 * The context fields this plugin reads.
 * @typedef {object} PortContext
 * @property {number} serverPort
 * @typedef {object} LoggerContext
 * @property {{ info: (message: string) => void, warn: (message: string) => void }} logger
 */

/** @type {number | undefined} */
let port;

/** @type {import("@powerhousedao/host-core").HostPlugin<{ onHttpMounting: (ctx: PortContext) => Promise<void>, onDrivesReady: (ctx: LoggerContext) => Promise<void> }>} */
export default {
  name: "grants-workflows",
  appliesTo: "switchboard",
  hooks: {
    onHttpMounting: async (ctx) => {
      port = ctx.serverPort;
    },
    // Not awaited: the drives are created after this hook under `ph run`, and a
    // start must never wait on it, let alone fail because of it.
    onDrivesReady: async (ctx) => {
      if (port === undefined) return;
      const origin = `http://localhost:${port}`;
      const connectPort = config.vetra?.connectPort ?? 3001;
      const env = envWithDotEnv(join(process.cwd(), ".env"));
      void seedWorkflows({
        graphqlUrl: `http://127.0.0.1:${port}/graphql`,
        origin,
        appUrl: `http://localhost:${connectPort}`,
        markerPath: join(process.cwd(), ".ph", "grants-workflows.json"),
        env,
        log: (line) => ctx.logger.info(line),
      }).catch((error) => {
        ctx.logger.warn(
          `[grants-workflows] could not create the workflows: ${error instanceof Error ? error.message : String(error)}`,
        );
      });
    },
  },
};
