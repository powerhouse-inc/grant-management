/**
 * The workflow seed, run by the Switchboard itself when it loads this
 * package (ADR 0048). A hosted Switchboard installs the package from the
 * registry and never runs the project's start-up plugin, so without this an
 * admin runs the seed by hand after every update.
 *
 * It runs only when GRANTS_PUBLISHER_KEY holds the workflow publisher's key
 * and Renown login: the seed must be signed by the publisher, and the key
 * makes the publisher's token. Without it nothing happens, and an admin runs
 * `scripts/seed-workflows.mjs` as before. It runs once per process, never
 * holds up the start and never fails it: an error is logged. On a host built
 * from this repo, the start-up plugin leaves the seed to this when the key is set.
 */
import type * as SeedLibrary from "../../scripts/lib/seed-workflows.mjs";

/** Set once the seed started in this process, so a second subgraph instance doesn't start another. */
export const SEED_STARTED = Symbol.for("grant-management.seed-started");

/** How long the seed waits for the Switchboard to answer before it gives up. */
const ANSWER_WAIT_MS = 10 * 60_000;
const ANSWER_EVERY_MS = 5_000;

type Seed = Pick<
  typeof SeedLibrary,
  "seedWorkflows" | "switchboardOrigin" | "REPLICA_JITTER_MS"
>;

export type AutoSeedOptions = {
  env?: NodeJS.ProcessEnv;
  log?: (line: string) => void;
  /** The seed library; loaded only when the seed runs. */
  load?: () => Promise<Seed>;
  /** Resolves to the first address the Switchboard answers at, or null. */
  answers?: (graphqlUrls: string[]) => Promise<string | null>;
  /** Where the "started" mark is kept; the process's globals by default. */
  marks?: Record<symbol, unknown>;
};

/**
 * Where this Switchboard may be reached, best first: this machine at PORT, as
 * the Docker image serves it, then its PUBLIC_URL. Both sit under BASE_PATH.
 * Empty when neither is known.
 */
export function ownGraphqlUrls(env: NodeJS.ProcessEnv): string[] {
  const base = (env.BASE_PATH ?? "").trim().replace(/\/+$/, "");
  const prefix = base === "" || base.startsWith("/") ? base : `/${base}`;
  const urls: string[] = [];
  const port = (env.PORT ?? "").trim();
  if (/^\d+$/.test(port)) urls.push(`http://127.0.0.1:${port}`);
  const given = (env.PUBLIC_URL ?? "").trim();
  if (given !== "") {
    // The host takes a bare domain too, and reads it as https.
    const url = /^https?:\/\//i.test(given) ? given : `https://${given}`;
    if (URL.canParse(url)) urls.push(new URL(url).origin);
  }
  return urls.map((origin) => `${origin}${prefix}/graphql`);
}

/**
 * True when the Switchboard itself answers. While it restarts, a proxy in
 * front of it answers with a 5xx of its own.
 */
async function isUp(graphqlUrl: string): Promise<boolean> {
  try {
    const response = await fetch(graphqlUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query: "{ __typename }" }),
    });
    return response.status < 500;
  } catch {
    return false;
  }
}

/** Asks each address in turn until one answers, or the wait is over. */
async function waitForAnswer(graphqlUrls: string[]): Promise<string | null> {
  const until = Date.now() + ANSWER_WAIT_MS;
  while (Date.now() < until) {
    for (const url of graphqlUrls) if (await isUp(url)) return url;
    await new Promise((done) => setTimeout(done, ANSWER_EVERY_MS));
  }
  return null;
}

/**
 * Starts the seed when this Switchboard holds the publisher's key. Returns
 * the running seed, or null when it doesn't start: no key, already started
 * in this process, or no address to reach the Switchboard at.
 */
export function startAutoSeed(
  options: AutoSeedOptions = {},
): Promise<void> | null {
  const env = options.env ?? process.env;
  const log = options.log ?? ((line: string) => console.info(line));
  if ((env.GRANTS_PUBLISHER_KEY ?? "").trim() === "") return null;
  const marks: Record<symbol, unknown> = options.marks ?? globalThis;
  if (marks[SEED_STARTED] === true) return null;
  marks[SEED_STARTED] = true;
  const graphqlUrls = ownGraphqlUrls(env);
  if (graphqlUrls.length === 0) {
    log(
      "[grants-workflows] GRANTS_PUBLISHER_KEY is set, but this Switchboard's address isn't known: set PUBLIC_URL. Nothing was seeded.",
    );
    return null;
  }
  const load: () => Promise<Seed> =
    options.load ?? (() => import("../../scripts/lib/seed-workflows.mjs"));
  const answers = options.answers ?? waitForAnswer;
  return (async () => {
    const graphqlUrl = await answers(graphqlUrls);
    if (graphqlUrl === null) {
      log(
        `[grants-workflows] the automatic seed gave up: nothing answered at ${graphqlUrls.join(" or ")}. Set PUBLIC_URL, or run the seed by hand.`,
      );
      return;
    }
    const seed = await load();
    log(
      "[grants-workflows] the publisher's key is set: seeding the Grant workflows.",
    );
    await seed.seedWorkflows({
      graphqlUrl,
      origin: seed.switchboardOrigin(graphqlUrl),
      env,
      signed: true,
      // What a release adds is created, so every start leaves the plan whole.
      force: true,
      jitterMs: seed.REPLICA_JITTER_MS,
      log,
    });
  })().catch((error: unknown) => {
    log(
      `[grants-workflows] the automatic seed failed: ${error instanceof Error ? error.message : String(error)}`,
    );
  });
}
