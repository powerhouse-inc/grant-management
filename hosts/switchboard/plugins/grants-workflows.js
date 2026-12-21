// @ts-check
/**
 * Creates the Grant Management workflows and their connections at Switchboard
 * start: the Grants connection, a reactor connection, the SMTP mail connection
 * and the workflows of pieces/grants/lib/workflows.ts. This plugin runs
 * scripts/lib/seed-workflows.mjs without force. On an existing installation
 * only workflows new to its pinned versions are added (ADR 0051). If it
 * stops after moving pins but before creating those workflows, rerun the
 * seed with --force.
 *
 * Listed in hosts/switchboard/host.js, so every host built on it runs it when
 * its drives are ready: local vetra, the cli/desktop compounds and a deployed
 * `ph run switchboard`. With sign-in off and GRANTS_OPEN_MODE=1 it creates
 * them switched on. With sign-in on it publishes them only as a separate
 * publisher (GRANTS_PUBLISHER_TOKEN and GRANTS_PUBLISHER_KEYPAIR, never the
 * Switchboard's own key), switched off unless GRANTS_SEED_TURN_ON=1, and only
 * with GRANTS_APP_URL set. Without them it leaves the start alone with a log
 * line. Off with GRANTS_SEED_WORKFLOWS=0. With GRANTS_PUBLISHER_KEY set it
 * does nothing: the grants subgraph seeds with force instead (ADR 0048).
 *
 * The seed is loaded inside the hook, so an error in it or in the workflows
 * it compiles is logged and never fails the Switchboard's start.
 */
import { join } from "node:path";
import config from "../../../powerhouse.config.json" with { type: "json" };

/**
 * The context fields this plugin reads.
 * @typedef {object} ServerConfig
 * @property {{ host?: string, basePath?: string, https?: unknown }} [server]
 * @typedef {object} PortContext
 * @property {number} serverPort
 * @property {ServerConfig} [config]
 * @typedef {object} LoggerContext
 * @property {{ info: (message: string) => void, warn: (message: string) => void }} logger
 */

/** @type {{ port: number, host?: string, basePath?: string, https?: boolean } | undefined} */
let server;

/** @type {import("@powerhousedao/host-core").HostPlugin<{ onHttpMounting: (ctx: PortContext) => Promise<void>, onDrivesReady: (ctx: LoggerContext) => Promise<void> }>} */
export default {
  name: "grants-workflows",
  appliesTo: "switchboard",
  hooks: {
    onHttpMounting: async (ctx) => {
      const settings = ctx.config?.server ?? {};
      server = {
        port: ctx.serverPort,
        ...(typeof settings.host === "string" ? { host: settings.host } : {}),
        ...(typeof settings.basePath === "string"
          ? { basePath: settings.basePath }
          : {}),
        https: Boolean(settings.https),
      };
    },
    // Not awaited: the drives are created after this hook under `ph run`, and a
    // start must never wait on it, let alone fail because of it.
    onDrivesReady: async (ctx) => {
      if (server === undefined) return;
      // With the publisher's key set, the package's grants subgraph seeds, on
      // every Switchboard that installs it (ADR 0048). The Switchboard has
      // read .env into the environment by now.
      if ((process.env.GRANTS_PUBLISHER_KEY ?? "").trim() !== "") return;
      const at = server;
      const warn = (/** @type {unknown} */ error) => {
        ctx.logger.warn(
          `[grants-workflows] could not create the workflows: ${error instanceof Error ? error.message : String(error)}`,
        );
      };
      void (async () => {
        // The library imports the TypeScript plan, so it is loaded through jiti.
        const { createJiti } = await import("jiti");
        /** @type {typeof import("../../../scripts/lib/seed-workflows.mjs")} */
        const seed = await createJiti(import.meta.url).import(
          "../../../scripts/lib/seed-workflows.mjs",
        );
        const env = seed.envWithDotEnv(join(process.cwd(), ".env"));
        const graphqlUrl = seed.localGraphqlUrl(at);
        await seed.seedWorkflows({
          graphqlUrl,
          origin: graphqlUrl.replace(/\/graphql$/, ""),
          appUrl: `http://localhost:${config.vetra?.connectPort ?? 3001}`,
          env,
          jitterMs: seed.REPLICA_JITTER_MS,
          log: (line) => ctx.logger.info(line),
        });
      })().catch(warn);
    },
  },
};
