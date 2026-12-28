# Grant Management

A Powerhouse drive app that takes a team from "which grant?" to an application ready to submit. It watches for funding calls, shows whether a company can win one, builds the application one required item at a time, and checks it the way the funder will. A person decides, answers what only they know, and submits.

This package is under construction. [The architecture](docs/architecture.md) says which parts are built, and [the remaining work](docs/remaining-work.md) what is left before real use.

## What is here

| Part                  | Where                                                           |
| --------------------- | --------------------------------------------------------------- |
| Six document models   | `document-models/grant-*`                                       |
| The rules in code     | `editors/grant-management/kit/rules/`                           |
| The drive app         | `editors/grant-management/`                                     |
| The design system     | `design-system/` ([open the preview](design-system/index.html)) |
| Grant workflows       | `pieces/grants/` ([README](pieces/grants/README.md))            |
| Grant files processor | `processors/grants-files/`                                      |
| Grant index processor | `processors/grants-index/`                                      |
| Grant subgraph        | `subgraphs/grants/`                                             |
| Vocabulary            | [CONTEXT.md](CONTEXT.md)                                        |
| Decisions             | [docs/adr/](docs/adr/README.md)                                 |
| Remaining work        | [docs/remaining-work.md](docs/remaining-work.md)                |

The Powerhouse docs that match this project's version are installed with it. Start with `node_modules/@powerhousedao/ph-cli/dist/docs/README.md`. `AGENTS.md` points coding agents at the same docs and at this project's own rules.

## Run it

Install and start scripts with [Bun](https://bun.com) 1.4.5 or later. The scripts themselves run on Node.js 24 or later.

```bash
bun install
bun run vetra
```

This runs Vetra Studio and a Switchboard. Everything lives in the Grant Management drive that Switchboard creates; a deployment can hold several such drives, each with its own slug (ADR 0023). For the full local and deployment setup, including sign-in, access grants and workflow publishing, see [SETUP.md](SETUP.md).

1. Open the created Grant Management drive.
2. Name the first decider and enter their Ethereum address.
3. Open Company to add an applicant, then return to Now.
4. Optionally test the knowledge vault: `@powerhousedao/knowledge-note` is installed as a local package in `powerhouse.config.json`, so Switchboard loads its graph subgraph and processors and Connect loads the Knowledge Vault app. Create a Knowledge Vault drive (`preferredEditor: "knowledge-vault"`), then choose it in Settings under Knowledge vault.

### Background jobs locally

Copy `.env.example` to `.env` and uncomment its LOCAL ONLY lines before starting. With sign-in off and `GRANTS_OPEN_MODE=1`, `bun run vetra` creates the Grants connection, a reactor connection that may write, the SMTP mail connection and the 15 workflows from `pieces/grants/lib/workflows.ts` in the Switchboard's Workflows drive, switched on, while that drive holds none of them yet. Remind is skipped when the SMTP piece hasn't loaded within 15 seconds. The local host plugin seeds without force. It adds a workflow to an existing installation if its `since` version is newer than all the existing Grants pins. If the run stops after moving pins but before adding workflows, or to restore a deleted workflow, run `node scripts/seed-workflows.mjs --force`. With `GRANTS_PUBLISHER_KEY` set, the grants subgraph handles startup instead and forces on every start. Every write is checked, so a rejected action stops the seed with the reducer's message.

With sign-in on, the workflows are published **signed** by a separate publisher: a Renown account of its own, not an admin, with its own keypair (`GRANTS_PUBLISHER_TOKEN` and `GRANTS_PUBLISHER_KEYPAIR`). The publisher is never the Switchboard: a job's writes are signed by the Switchboard's own key (`.ph/.keypair.json` or `PH_RENOWN_PRIVATE_KEY`), so the seed never reads that key and refuses to sign with it. Signed, the seed uses no local default, needs `GRANTS_APP_URL`, and creates the workflows switched off unless `GRANTS_SEED_TURN_ON=1`. See [SETUP.md](SETUP.md#the-workflow-publisher).

The connections are created with non-secret values from `.env` (model endpoint and names, prices, reminder sender, app address, SMTP host and port). Real keys do not go in `.env`: paste your OpenRouter API key into "OpenRouter API key" in the Grants connection in Workflow Studio, the SMTP password into the mail connection if the server needs one, a vault address and key only for a vault on another Switchboard (the vault on the same Switchboard is read directly), and the erasure address and key together. Until the model key is real, model jobs fail at their first call. On your own machine, `PH_WORKFLOWS_EGRESS_ALLOW_ADDRESSES=127.0.0.1/32,::1/128` lets the workflow runtime reach the local vault, model or mail relay. `GRANTS_SEED_WORKFLOWS=0` turns the automatic creation off.

To bring over Power BD funding leads once, open the **Leads in Power BD**
card on Now or **Settings → Power BD leads** in the Grants app when Power BD
is installed on the same Switchboard. Power BD is optional; see
[SETUP.md](SETUP.md#moving-power-bd-funding-leads-once) for how to install it
and for the mapping.

See [the local server checks](docs/adr/0019-five-checks-on-a-running-server.md) before using real data.

## Check your work

```bash
ph model check          # every document model loads and is valid
bun run tsc             # types
bun run lint            # lint rules, with type information
bun run test:coverage   # every test; reducers and rules stay at 95% or more
bun run design          # the design system: types, contrast in both themes, the offline preview
```

The spec's acceptance proofs 2 to 5 have runners in `proofs/` ([README](proofs/README.md)). CI runs them on invented cases. A real pass needs the product owner's cases and a model key.

## Build and publish

```bash
bun run build
ph publish
```

For a release, set `version` in `package.json`, then build with the model checks and publish only what they approved:

```bash
bun run build:release
ph publish --require-approval
```

`bun run build:release` runs `ph build --release`, which checks every document model as a project installing the package would and writes `.ph/build/release-approval.json`. `ph publish --require-approval` refuses a package that changed after that check.

**Publishing doesn't update a running server's workflows.** After each release, on each Switchboard:

1. Restart the Switchboard so it loads the new version.
2. Run the seed as the workflow publisher, with `--force --turn-on`. It moves every Grant workflow onto the new version and creates any the release added.

[After an update](docs/workflows-on-a-shared-switchboard.md#after-an-update) gives the commands. To skip the second step, give the Switchboard the publisher's key in `GRANTS_PUBLISHER_KEY`, and it seeds each time it starts ([Let the Switchboard seed itself](docs/workflows-on-a-shared-switchboard.md#optional-let-the-switchboard-seed-itself)).

`bun run build` writes the package to `dist/` and checks that its browser bundle has no deep import of `@powerhousedao/document-engineering` that Connect cannot serve (the one shared package the check covers). `ph publish` sends it to the Powerhouse registry; sign in with `ph login` first. The manifest in `powerhouse.manifest.json` lists what the package offers.

To use a published Grant Management package on a remote Connect and Switchboard, also install `@powerhousedao/knowledge-note` on that host if the knowledge vault features are wanted (it is a separate optional package, not bundled in this one). The manifest's `config` declares the privacy plugin's settings (`PH_PRIVACY_ENABLED`, `PH_PRIVACY_DEPLOYMENT_SECRET`), which Clean up needs to have the server erase a file; the host's Switchboard must also register `@powerhousedao/switchboard/plugins/privacy` in `hosts/switchboard/host.js` and have authentication with an admin. Without the privacy plugin, Clean up asks an admin to erase deleted personal files by hand.

## What stays out of this repository

The product specification, company data and anything about live applications are private. They live in `.scratch/`, which Git ignores. Tests, examples and the design system use invented companies, people, funders and calls.

## Licence

AGPL-3.0-only.
