# 0048. The Switchboard may seed with the publisher's key

Status: accepted
Date: 2026-12-18

## Context

Each Grant workflow pins the Grants piece's exact version, so a release reaches the workflows only when the seed moves them onto it. Only hosts built from this repository run the `grants-workflows` start-up plugin. A hosted Switchboard installs the package from the registry and never runs it. So after every release an admin had to run the seed by hand, as the publisher. A forgotten run left the workflows on the old version, and Now said they needed attention.

The seed must be signed by the workflow publisher, never by the Switchboard (ADR 0005, and the reasons in `docs/workflows-on-a-shared-switchboard.md`). The publisher's key used to stay off the server. But the package's grants subgraph does run on a hosted Switchboard: the host calls its `onSetup` when it loads the package.

## Decision

The package declares an optional secret, `GRANTS_PUBLISHER_KEY`, in `powerhouse.manifest.json`. It holds the publisher's keypair and its Renown login as one JSON object, the two files `ph login` saves (`.ph/.keypair.json` and `.ph/.renown.json`) merged.

When it is set, the grants subgraph's `onSetup` starts the seed, without waiting for it:

- It reaches its own Switchboard at this machine on `PORT`, or else at its `PUBLIC_URL`, both under `BASE_PATH`. (Until 0.0.16 a setting of its own, `GRANTS_SWITCHBOARD_URL`, named the address. It was one more place to change when the domain changed.)
- It waits until the Switchboard answers. A 5xx doesn't count: while the Switchboard restarts, the proxy in front of it answers.
- It makes the publisher's bearer token from the key and the login the way `ph access-token` does, with no network call and good for an hour.
- It seeds signed and with `--force`, so it creates what a release adds. It switches on only what it creates, and only with `GRANTS_SEED_TURN_ON`.
- It runs once per process, after the replicas' usual random wait, and logs an error rather than failing the start.

When the variable is empty, nothing changes: an admin runs `scripts/seed-workflows.mjs` after each update. On a host built from this repository, the start-up plugin leaves the seed to the subgraph when the key is set, so a process seeds once.

The seed library now imports the plan as plain code, so the package build bundles it into a chunk the subgraph loads only when it seeds. The scripts and the start-up plugin load the library through jiti.

## Consequences

- With the key set, an update needs only a publish and a restart. The workflows move onto the new version when the Switchboard starts.
- The publisher's private key lives in the Switchboard's secrets. Whoever runs the server can sign as the publisher, which can do only what its grants allow: write to the Workflows drive and the Grant drives, and read the vault. It is still never the Switchboard's own key, and the seed still refuses a publisher who is the Switchboard.
- The login expires when the publisher's `ph login` does. After that the seed logs that the login expired, and someone renews the login and replaces the secret.
- Every start runs the seed. When nothing changed, it only reads.
