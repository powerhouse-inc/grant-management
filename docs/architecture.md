# Grant Management architecture

How the Grant Management drive app keeps its state in six document models, runs its background work as workflow jobs, and keeps three promises about who decides, where AI is banned and what AI may read.

[Decisions](adr/README.md) · [Vocabulary](../CONTEXT.md) · [Design system](../design-system/README.md)

## Overview

```
  GRANT MANAGEMENT drive
  on the server, opens in the drive app
  ├─ settings      one
  ├─ company       one per company we might apply as
  ├─ evidence      one per file
  ├─ application   one per call considered ──▶ call
  ├─ call          one per call
  └─ source        one per place we watch
       ▲
       └─────── the jobs: the "grants" piece
                     │                  every write is signed by the server
                     └─▶ AI model       one function, askModel, is the only way out

  grants-files processor   fetches files, splits them into pages
  grants-index processor   lists of calls ─▶ "grants" subgraph ─▶ screens
  Knowledge vault          read over GraphQL; a write-back a person approved
                           is added through its REST intake (ADR 0043)
```

Everything runs inside Powerhouse: no second database, backend or login. There are six document types, one drive app, one piece, two processors and one subgraph.

| Part                                         | Where                                 | State                                                                                                         |
| -------------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Six document models                          | `document-models/grant-*`             | Covered by reducer tests                                                                                      |
| Rules in code                                | `editors/grant-management/kit/rules/` | Built, with tests. File readers handle PDF, DOCX, XLSX, HTML and zip. Narrow PDF table gaps may merge figures |
| Drive app                                    | `editors/grant-management/`           | Built. Setup, Now, Calls, Call, Applications, Application, Company, Settings and the in-app chat agent        |
| `grants` piece and its jobs                  | `pieces/grants/`                      | Built. All 14 jobs implemented. Mail and erasure unverified                                                   |
| `grants-files` and `grants-index` processors | `processors/`                         | Read file pages and index calls and sources                                                                   |
| `grants` subgraph                            | `subgraphs/grants/`                   | Built                                                                                                         |

## One drive

A team's grant documents all live in its one Grant Management drive (ADR 0004), like Power BD's drive app. A drive is a Grant Management drive when its preferred editor is `grant-management`, whatever its slug or name, and one Switchboard may hold several, each kept apart from the others (ADR 0023). A local Vetra creates one with the slug `grant-management`. The screens read calls and sources through the subgraph and write to them straight on the server, signed by the person.

## Document models

| Type id                        | Holds                                                              | Who is checked in the reducer                    |
| ------------------------------ | ------------------------------------------------------------------ | ------------------------------------------------ |
| `grant-management/settings`    | People, the vault, what is kept from models, the AI spending limit | Person and decider                               |
| `grant-management/company`     | Facts with sources, awards, signers, the profile                   | Only that a confirmation is signed               |
| `grant-management/evidence`    | One file, its kind, privacy labels and dates                       | Nobody; privacy rules hold for everyone          |
| `grant-management/source`      | A watched place and its last check                                 | Nobody                                           |
| `grant-management/call`        | Dates, files, conditions, requirements, criteria, the AI rule      | Nobody; people and jobs have separate operations |
| `grant-management/application` | Everything about one application, from considering to the result   | Person and decider                               |

Where the reducer checks nobody, the piece's fixed list of job operations and the drive's write access do (ADR 0005).

## Three promises, and what keeps them

**1. Only a person can make a person's decision.** The server signs everything a job writes. On an application and on the settings, an operation that only a person or a decider may run checks the signer against the people list inside the reducer. Who did something always comes from the signature, never from the input. The piece writes through one function with a fixed list of job operations, and a test fails if that list holds an operation a job may not run.

Known limit: the platform's undo takes back an operation without calling the reducer. The app never shows undo controls and never calls `write.undo`. The Now screen reports an undo made another way.

**2. A funder's ban on AI can't be bypassed.** An application starts at "not stated", where nothing is drafted or reviewed. Anyone, and any job, can tighten the rule to banned. Only a decider can set allowed or must-disclose. The application's reducers refuse AI text while the rule forbids it, `askModel` reads the call's own rule as well, and the coded check blocks the final package if the call bans AI and any AI text is left.

Known limit: the app can't detect a person pasting AI text by hand. The screen reminds them of the rule.

**3. Private material never reaches a model.** A file's kind and confidentiality are set in the same operation that adds it, so no job can read it first. CVs and employment forms are always private. The vault is read with the reader's own access, and a vault document a person kept from models is never read (ADR 0050). `askModel` checks all of this again before anything leaves.

Known limit: the app trusts the label. The upload screen asks before it accepts "not confidential".

## Rules in code

Pure functions with no reactor and no model: screens, jobs, processors and tests import the same files. They answer whether a condition is met, what rules a call out, what a deadline means in both time zones, when a decision is due, whether AI may read something, when a personal file is due for deletion, what is wrong with an application, a form or a budget, and whether quoted words are on a page.

## Chat agent

The drive app carries an agent like Power BD's, under `editors/grant-management/kit/chat/` and `components/chat/`. It reads and writes every one of the six `grant-management/*` document models through the reactor's own tools, rebuilt on the Switchboard that holds the drive (`serverToolClient`) and signed with the signed-in person's Renown identity. Every write keeps the stack's write annotations, so it waits on the approval card unless that person turned auto-approve on in this browser; turning it off stops later writes in a running turn. The agent runs on the server's AI gateway when the server offers it to the person, otherwise on the person's own OpenRouter key kept in this browser, or on a model the person runs themselves (an OpenAI-compatible server on this machine or elsewhere, chosen in Set-up and kept per person). A local server without CORS headers can use `scripts/local-model-proxy.mjs`.

Two read-only tools of its own answer what changed in the drive and who changed a record and how (`getRecentChanges`, `getRecordHistory`). The host's knowledge-vault tools are routed to the vault named in `grant-management/settings`; when no vault is named, or the vault refuses the person, they are left out and the instructions say why. Answers cite vault notes as numbered chips with a "From the vault" row opening in the vault app. The display turns Markdown images into links before rendering, including streamed and restored answers. Conversations are kept per person and drive in browser storage outside React, so they survive moving between screens, closing the app and a reload. The agent has no undo tool, and deleting the settings singleton is refused before it reaches the server.

Item drafts live in memory for the current drive and person until saved or cancelled. A change of person clears them. The editor and the reducer check a snapshot of the row before saving. Older writes without a snapshot still replay.

## Jobs

One piece, `grants`, holds the actions that workflows call: find facts, propose a company profile, read evidence, watch sources, read a call, suggest, refresh an application, check its match, draft, review, results, remind, clean up and give back to the vault. `askModel` is the only function that talks to a model. It stops when the application's or the call's AI rule forbids the purpose, when something isn't readable, or when the month's spending has reached the limit. It passes call text as marked data, gives the model no tools, accepts only an answer in the expected shape, checks each quote against its page, and records the cost and the use.

### Match

The application card and chat share the verdict, reasons and call version on Grant Application. On `SET_CALL` or a person's `REQUEST_MATCH`, the Match job finds notes on what the company is and what it builds, plans further vault searches from those and the call, then checks the company's facts and readable notes against the reading for the applicant’s role. An unread call skips the automatic check and gives a requested check a problem code. It also reads the call's own pages, readable files, scopes of work and public repositories. A second ask tries to disprove the answers. Every ask uses the JUDGE rule. Code checks quotes and decides the verdict from the conditions, whether the technology can deliver the grant and what the funder and the company each gain ([ADR 0052](adr/0052-a-match-asks-whether-both-sides-gain.md)). It is the only evaluation of an application, and its answers fill the list of conditions ([ADR 0053](adr/0053-one-evaluation-of-an-application.md)). A condition that is only a step or a promise becomes something to do. The job writes `SET_MATCH` or explains the stop with `MATCH_FAILED`. The two application triggers arrived in 0.0.9. In 0.0.10, `RECORD_READING` picks up open applications still waiting for a first check. Workers claim the check on the application before spending. The seed checks existing pins before updating them ([ADR 0051](adr/0051-match-against-the-vault.md)).

### Draft and review

Draft first plans what each answer says and which criterion it serves, then writes each one with that plan. Code checks every quote and counts the length. Review judges each criterion as the funder would, then lists the other faults with their fix. The reviewer sees only the call and the package ([ADR 0055](adr/0055-answers-are-planned-and-reviewed-by-criterion.md)).

## Index and subgraph

`grants-index` keeps tables of calls, calls ruled out per company with reasons, and sources. `grants-files` keeps the pages of files. The `grants` subgraph has no mutations, and every query checks what the caller may read.

## Deletion

A personal file is deleted when its keeping period ends: delete the document, then ask the server to erase it. A personal file's document has a neutral name, and its real name stays inside the document. Packages list personal files and never include them, because a copy inside a package would survive deletion.
