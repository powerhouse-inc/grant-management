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

This runs Vetra Studio and a Switchboard.

1. Create a drive with the Grant Management app.
2. Name the first decider and enter their Ethereum address.
3. In Now, have the signed-in decider create the shared Grant calls drive once, if missing.
4. Open Company to add an applicant, then return to Now.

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
ph build
ph publish
```

`ph build` writes the package to `dist/`. `ph publish` sends it to the Powerhouse registry. The manifest in `powerhouse.manifest.json` lists what the package offers.

## What stays out of this repository

The product specification, company data and anything about live applications are private. They live in `.scratch/`, which Git ignores. Tests, examples and the design system use invented companies, people, funders and calls.

## Licence

AGPL-3.0-only.
