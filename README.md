# Grant Management

A Powerhouse drive app that takes a team from "which grant?" to an application ready to submit. It watches for funding calls, shows whether a company can win one, builds the application one required item at a time, and checks it the way the funder will. A person decides, answers what only they know, and submits.

This package is under construction. [The architecture](docs/architecture.md) says which parts are built.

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

The Powerhouse docs that match this project's version are installed with it. Start with `node_modules/@powerhousedao/ph-cli/dist/docs/README.md`. `AGENTS.md` points coding agents at the same docs and at this project's own rules.

## Run it

Use Node 24 or later.

```bash
bun install
npm run vetra
```

This runs Vetra Studio and a Switchboard. Everything lives in the one Grant Management drive that Switchboard creates. For the full local and deployment setup, including sign-in, access grants and workflow publishing, see [SETUP.md](SETUP.md).

1. Open the created Grant Management drive.
2. Name the first decider and enter their Ethereum address.
3. Open Company to add an applicant, then return to Now.
4. Optionally test the knowledge vault: `@powerhousedao/knowledge-note` is installed as a local package in `powerhouse.config.json`, so Switchboard loads its graph subgraph and processors and Connect loads the Knowledge Vault app. Create a Knowledge Vault drive (`preferredEditor: "knowledge-vault"`), then choose it in Settings under Knowledge vault.

### Background jobs locally

Copy `.env.example` to `.env` before starting. With sign-in off and `GRANTS_OPEN_MODE=1`, `npm run vetra` creates the Grants connection, a reactor connection that may write, the SMTP mail connection and all 13 workflows from `pieces/grants/lib/workflows.ts` in the Switchboard's Workflows drive, switched on. `node scripts/seed-workflows.mjs` does the same against a running Switchboard; `--force` brings back what you deleted.

With sign-in on, the same script publishes the workflows **signed in** with the publisher's bearer token and keypair: `node scripts/seed-workflows.mjs --token "$PH_ACCESS_TOKEN" --keypair .ph/.keypair.json` (or set `PH_ACCESS_TOKEN` in `.env`). Each action carries the publisher's signature, so the workflow runtime treats that person as the run's user when document permissions are enforced. Keep the Switchboard's own identity on its own keypair, separate from the publisher's, and keep it off every people list. People who need the app get access to the drive under **Settings → Access**.

The connections are created with non-secret values from `.env` (model endpoint and names, prices, local knowledge vault graph route, reminder sender, app address, SMTP host and port). Real keys do not go in `.env`: paste the model key into the Grants connection in Workflow Studio, the SMTP password into the mail connection if the server needs one, and the vault and erasure keys there when their addresses need them. Until the model key is real, model jobs fail at their first call. `PH_WORKFLOWS_EGRESS_ALLOW_ADDRESSES=127.0.0.1/32,::1/128` lets the workflow runtime reach the local vault, model or mail relay. `GRANTS_SEED_WORKFLOWS=0` turns the automatic creation off.

To bring over Power BD funding leads once, open the **Leads in Power BD**
card on Now or **Settings → Power BD leads** in the Grants app when Power BD
is installed on the same Switchboard; see
[SETUP.md](SETUP.md#moving-power-bd-funding-leads-once) for the mapping.

See [the local server checks](docs/adr/0019-five-checks-on-a-running-server.md) before using real data.

## Check your work

```bash
ph model check          # every document model loads and is valid
npm run tsc             # types
npm run lint            # lint rules, with type information
npm run test:coverage   # every test; reducers and rules stay at 95% or more
npm run design          # the design system: types, contrast in both themes, the offline preview
```

## Build and publish

```bash
bun run build
ph publish
```

`bun run build` writes the package to `dist/` and checks that its browser bundle has no deep imports Connect cannot serve. `ph publish` sends it to the Powerhouse registry; sign in with `ph login` first. The manifest in `powerhouse.manifest.json` lists what the package offers.

To use a published Grant Management package on a remote Connect and Switchboard, also install `@powerhousedao/knowledge-note` on that host if the knowledge vault features are wanted (it is a separate optional package, not bundled in this one). The manifest declares the privacy plugin's required settings (`PH_PRIVACY_ENABLED`, `PH_PRIVACY_DEPLOYMENT_SECRET`); the host's Switchboard must also register `@powerhousedao/switchboard/plugins/privacy` in `hosts/switchboard/host.js` and have authentication with an admin. Without the privacy plugin, Clean up asks an admin to erase deleted personal files by hand.

## What stays out of this repository

The product specification, company data and anything about live applications are private. They live in `.scratch/`, which Git ignores. Tests, examples and the design system use invented companies, people, funders and calls.

## Licence

AGPL-3.0-only.
