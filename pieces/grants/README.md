# The grants piece

The jobs of Grant Management, as blocks that a workflow runs. A job reads documents, asks a model where it must, and writes what it found back through a fixed list of operations.

Decisions and what is still unproven: [ADR 0018](../../docs/adr/0018-the-grants-piece.md).

## Layout

| Path                                                                                                      | Holds                                                                                                                                                                                                             |
| --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `index.ts`                                                                                                | The piece and its list of actions.                                                                                                                                                                                |
| `lib/ports.ts`                                                                                            | Everything a job reaches outside its own code: documents, the writer, pages, the vault and its intake, the web, the model, the clock, ids, mail, erasure, undos and refresh.                                      |
| `lib/write.ts`                                                                                            | `write`, the one function a job writes through, and `JOB_OPERATIONS`, the list of what a job may write.                                                                                                           |
| `lib/ask-model.ts`                                                                                        | `askModel`, the one function that talks to a model. It checks the AI rule, what a model may read and the monthly limit, marks the data, checks the answer's shape and quotes, and records the cost.               |
| `lib/jobs/`                                                                                               | One file per job. A job is a function over `Ports`. It imports no adapter.                                                                                                                                        |
| `lib/actions/`                                                                                            | One file per block. An action builds the ports and calls its job. `settings.ts` holds the timeout and attempts they share.                                                                                        |
| `lib/sources/`                                                                                            | The readers of outside lists: the EU portal (its topics and cascade calls, ADR 0042) and a funder's web page for Watch, and the Horizon winners for Results.                                                      |
| `lib/adapters/`                                                                                           | The real side of each port. Only `lib/wire.ts` imports them.                                                                                                                                                      |
| `lib/wire.ts`                                                                                             | `portsFor(context)`: the real ports of one workflow step.                                                                                                                                                         |
| `lib/workflows.ts`                                                                                        | The workflows as data, and the operations that publish them.                                                                                                                                                      |
| `lib/readable.ts`                                                                                         | What a model may be sent: the readable files, the approved notes, and the facts and awards that don't come from a private file or note.                                                                           |
| `lib/mail-text.ts`                                                                                        | The words of the reminder.                                                                                                                                                                                        |
| `lib/documents.ts`, `refresh.ts`, `rows.ts`, `words.ts`, `facts.ts`, `dates.ts`, `time.ts`, `spending.ts` | Helpers that jobs share.                                                                                                                                                                                          |
| `lib/tests/world.ts`, `lib/tests/scene.ts`                                                                | A world in memory for tests: the real reducers, a model that records what it is sent, pages, a vault, the web, mail, erasure and a clock. `scene()` adds one company, one call that was read and one application. |

## The jobs

The jobs work in every Grant Management drive, and in each one on its own ([ADR 0023](../../docs/adr/0023-grants-drives-by-preferred-editor.md)). A drive is one when its preferred editor is `grant-management` (`isGrantsDrive`); its slug and name don't matter, and a server may hold several. A job uses a drive's own settings, sources, calls, companies, evidence and applications, and never another drive's: Watch writes a source's calls into the source's drive, Suggest ranks and suggests a team only the calls of its drive and pays readings from its settings, and Results and Remind read the sources and calls of the drive they are about. A document outside every grants drive falls under no settings, and no job acts on it.

| Job                 | Action                                              | Asks a model           | What it does                                                                                                                                                      |
| ------------------- | --------------------------------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Find facts          | `find-facts`                                        | yes                    | Reads our files and notes for a company's missing facts.                                                                                                          |
| Read evidence       | `read-evidence`                                     | yes                    | Proposes the details of a file and facts read from it.                                                                                                            |
| Watch               | `watch-sources`, `watch-source`, `watch-open-calls` | for a web page         | Lists the calls of each source and has files fetched again.                                                                                                       |
| Read call           | `read-call`                                         | yes                    | Reads a call into its rule on AI, dates, conditions, requirements and criteria.                                                                                   |
| Suggest             | `suggest`                                           | to rank                | Ranks new and changed calls, asks for the ten best to be read, suggests calls as applications, and refreshes every open application by code.                      |
| Refresh application | `refresh-application`                               | to judge, where AI may | Copies the funder's ban, matches rows and deadline to the call, judges by code, runs the coded checks, and has a model judge what nobody judged.                  |
| Match               | `match`                                             | twice under JUDGE      | Plans searches from the reading, then checks the company’s facts and readable vault notes against the reading for this role. Code checks quotes and decides the verdict. |
| Draft               | `draft`                                             | yes                    | Fills open rows from the brief, the facts and readable files, each statement with its source, and asks one question where the material is silent.                 |
| Review              | `review`                                            | the reviewer model     | Reads the call and the package without confidential files, and stores findings and what it was not shown.                                                         |
| Results             | `results`                                           | no                     | Looks for our submitted applications in lists of winners and keeps the closest 50 past awards of a call.                                                          |
| Remind              | `remind`                                            | no                     | Marks missed applications and prepares one mail when something needs a person.                                                                                    |
| Clean up            | `clean-up`                                          | no                     | Deletes personal files that are due and asks the server to erase them.                                                                                            |
| Give back           | `write-back`                                        | no                     | Sends a decided application's approved write-back to the vault as one source, after checking it is still exactly what may go (ADR 0043).                          |

## Add a job

1. Write `lib/jobs/<job>.ts`: `export async function <job>(ports: Ports, id: string)`. Read with `read` and `all` from `documents.ts`, write with `write`, ask with `askModel`. Build every action with the model's own action creator, by name. Never take an operation's name from data. End by calling `refreshWhere` for the applications the job touched.
2. If the job writes an operation that isn't in `JOB_OPERATIONS`, add it there and mark it `J` in the table of `lib/tests/write.test.ts`. The test fails for an operation the table doesn't mark as a job's.
3. Write `lib/actions/<job>.ts` with `...JOB_DEFAULTS` and add it to `actions` in `index.ts`. Add its workflow to `WORKFLOWS` in `lib/workflows.ts`.
4. Test the job on `world()` from `lib/tests/world.ts`. Test what must not reach the model with `w.sent` and `w.pagesRead`.

`lib/tests/structure.test.ts` fails when a file other than `write.ts` uses the writer, when a file other than `ask-model.ts` calls the model, or when any file imports an AI provider's client.

## The connection

Every action uses one connection. Create it once, in Workflow Studio or as a `powerhouse/connection` document.

| Field                                   | Needed           | What it is                                                                                                                                                      |
| --------------------------------------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Model endpoint                          | yes              | The full address that takes a chat completions request.                                                                                                         |
| OpenRouter API key                      | yes              | The key the model endpoint takes, sent as a bearer token. Stored as a secret. With another provider, that provider's key.                                       |
| Main model                              | yes              | The model that reads and drafts.                                                                                                                                |
| Reviewer model                          | yes              | A different model. The connection is refused when both names are the same.                                                                                      |
| Price of input, Price of output         | yes              | Euros for a million tokens of the main model.                                                                                                                   |
| Reviewer's price of input and of output | no               | Left empty, the main model's prices count.                                                                                                                      |
| Most output tokens                      | no               | Sent as `max_tokens` when set.                                                                                                                                  |
| Vault on another server: address        | no               | Only for a vault on another Switchboard, with its key. Left empty, the jobs read the vault on this Switchboard directly, as the workflow's publisher.           |
| Vault on another server: key            | no               | A bearer token that may read that vault. Stored as a secret.                                                                                                    |
| Vault intake: address                   | for Give back    | The address of the Switchboard whose knowledge vault takes write-backs, such as `http://localhost:7179`. The job posts to its sources intake.                   |
| Vault intake: key                       | with the address | A bearer token that may only add sources to the vault drive. Stored as a secret. Without the address and key, Give back records that the vault isn't set up.    |
| Reminder's sender                       | for Remind       | The plain email address the daily reminder comes from. Without it, the Remind step fails on a day when something needs a person.                                |
| App address                             | no               | The address of Grant Management. The reminder ends with it as its one link.                                                                                     |
| Erasure address                         | no               | The GraphQL address of the Switchboard whose privacy plugin erases deleted documents. Left empty, Clean up deletes and reports each file for an admin to erase. |
| Erasure key                             | with the address | An admin's bearer token. The server lets only an admin erase. Stored as a secret.                                                                               |

A step also needs a reactor connection that may write (`@powerhousedao/reactor#reactor`, auth type `REACTOR`).

The mail itself is sent by the SMTP piece, `@activepieces/piece-smtp`, in the Remind workflow's last step. It needs a connection of its own with the mail server's host, port and sign-in. This piece never sees that sign-in.

On the server, a piece can't reach `localhost` or a private address unless `PH_WORKFLOWS_EGRESS_ALLOW_ADDRESSES` allows it. Set it when the vault, the model or the Switchboard that erases runs beside Switchboard. Erasure also needs the privacy plugin turned on, with `PH_PRIVACY_ENABLED` and `PH_PRIVACY_DEPLOYMENT_SECRET`.

## Publish the workflows

A package can't ship a workflow document. The workflows are in `lib/workflows.ts` as `WORKFLOWS`, and `workflowActions(plan, options)` gives the operations that build one, publish it and turn it on.

| Workflow                                          | Starts on                               | Steps                                                                                                                                                                      |
| ------------------------------------------------- | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Grants: find facts                                | `REQUEST_FACTS` on a company            | `find-facts`                                                                                                                                                               |
| Grants: read evidence                             | `SET_FILE_TEXT` on an evidence document | `read-evidence`                                                                                                                                                            |
| Grants: morning                                   | Every day at 07:00                      | `watch-sources`, `watch-source` once per source in a loop, `watch-open-calls`, `translate`, `suggest`, `results`, `clean-up`; a failed job leads on to the next (ADR 0026) |
| Grants: read call, when asked                     | `REQUEST_READING` on a call             | `read-call`                                                                                                                                                                |
| Grants: read call, when a file arrives            | `SET_FILE_COPY` on a call               | `read-call`                                                                                                                                                                |
| Grants: refresh application, when its call is set | `SET_CALL` on an application            | `refresh-application`                                                                                                                                                      |
| Grants: refresh application, when asked           | `REQUEST_REFRESH` on an application     | `refresh-application`                                                                                                                                                      |
| Grants: match, when its call is set               | `SET_CALL` on an application            | `match`                                                                                                                                                                    |
| Grants: match, when asked                         | `REQUEST_MATCH` on an application       | `match`                                                                                                                                                                    |
| Grants: draft                                     | `REQUEST_DRAFT` on an application       | `draft`                                                                                                                                                                    |
| Grants: review                                    | `REQUEST_REVIEW` on an application      | `review`                                                                                                                                                                   |
| Grants: give back to the vault                    | `APPROVE_WRITE_BACK` on an application  | `write-back`                                                                                                                                                               |
| Grants: remind                                    | Every day at 08:30                      | `remind`, then the SMTP piece's `send-email` once per mail in a loop                                                                                                       |

The daily times are in the time zone `Europe/Berlin`, which is Central European time. Every workflow sets `onFailure` to `NOTIFY`, so a failed run doesn't stop its trigger, and a run deadline of six hours, because the deadline counts the time a run waits in the queue. The two Read call workflows run in `PARALLEL`, four at once. The others queue. Every action allows ten minutes and three attempts by itself, so a step sets neither. Give back allows five minutes and one attempt: a second attempt could add the same source to the vault twice.

Both Match workflows carry `since: "0.0.9"`. A seed run without `--force` offers them to an existing installation whose Grant workflows all pin earlier versions, and doesn't bring back one deleted after that. The host plugin, including local `ph vetra`, runs without force. If it stops after moving pins and before creating workflows, rerun the seed with `--force`. Only the grants subgraph forces at startup when `GRANTS_PUBLISHER_KEY` is set ([ADR 0051](../../docs/adr/0051-match-against-the-vault.md)).

No workflow starts on an operation that Refresh application writes, so a refresh can't start another. A job that needs applications refreshed runs the refresh in its own step.

To publish them:

1. Turn on workflows, and open the **Workflows** drive. See `10-workflows/02-turn-on-workflows.md` in the Powerhouse docs.
2. Create the piece's connection, a reactor connection that may write (`@powerhousedao/reactor#reactor`, auth type `REACTOR`), and a connection for the SMTP piece. Note the id of each.
3. Ask the reactor for the version of each piece with the `pieceActions` and `pieceTriggers` queries: `@powerhousedao/piece-grants`, `@powerhousedao/piece-core`, `@powerhousedao/piece-reactor` and `@activepieces/piece-smtp`. Check that the SMTP piece's action is named `send-email` and takes `from`, `to`, `subject`, `body_type` and `body`. If your version differs, change the `send` step of the `remind` entry in `WORKFLOWS`.
4. For each entry of `WORKFLOWS`, create a `powerhouse/workflow` document in the Workflows drive. Send it the actions of `workflowActions(entry, { versions, connectionId, reactorConnectionId, mailConnectionId, publishedAt, newId })`, in order, in the `global` scope. Each is `{ type, input }`. Only `remind` needs `versions.smtp` and `mailConnectionId`.
5. Publish signed in when the server enforces permissions. A run reads and is checked as whoever signed the latest publish. What a job writes is signed by the Switchboard itself, with its own identity (the key in `PH_RENOWN_PRIVATE_KEY` or the `.ph/.keypair.json` beside it), not by the publisher. So publish as a separate account with a keypair of its own, not an admin, and keep both the publisher and the Switchboard's identity off every people list in the settings and in every application. Then a reducer refuses a person's operation from a job, as ADR 0005 asks. See ADR 0018 for where the code says so. The seed script publishes all workflows this way with `node scripts/seed-workflows.mjs --token <publisher bearer> --keypair <publisher keypair>`, or with `GRANTS_PUBLISHER_TOKEN` and `GRANTS_PUBLISHER_KEYPAIR` set: the publisher signs the actions it sends (connection settings, steps, publish and status), while the Switchboard signs each document's creation and stores the placeholder secret. It refuses to sign with the Switchboard's own key. See [SETUP.md](../../SETUP.md#the-workflow-publisher).

The same workflows can be built by hand in Workflow Studio from the table above. In the loop of the morning workflow, `items` is `{{steps.sources.output.sources}}`, and the source id of the step inside it is `{{steps.eachSource.output.item}}`. In the loop of Remind, `items` is `{{steps.remind.output.outbox}}`, and the mail step takes `{{steps.eachMail.output.item.from}}`, `.to`, `.subject` and `.body`, with the body type plain text.

For local development, `bun run vetra` creates the three connections and the 13 workflows at start, switched on, with sign-in off and `GRANTS_OPEN_MODE=1`, while the Workflows drive holds none of them (`scripts/lib/seed-workflows.mjs`; see the root README and `.env.example`). Remind is skipped when the SMTP piece hasn't loaded within 15 seconds. Paste the real model, vault, vault intake, mail and erasure keys into the connections in Workflow Studio; they never go in `.env`, and the erasure and vault intake addresses go in with their keys, since the connection is refused with one and not the other. `node scripts/seed-workflows.mjs --force` creates what is missing against a running Switchboard; with sign-in on it needs the publisher's bearer token and keypair, signs what it sends, and creates the workflows switched off unless `GRANTS_SEED_TURN_ON=1`. When publishing workflows for a server that enforces permissions, give the publishing account write access to the Workflows drive and to every Grant Management drive, and read access to the knowledge vault, and nothing more.

To change a workflow, change `WORKFLOWS`, set `since` for a new plan and run the seed as the publisher.

## Watch one job run

1. Run `ph vetra` and wait for `Workflow runtime started` in the Switchboard log.
2. Publish `Grants: remind` or `Grants: clean up` as above. Neither asks a model.
3. Run it now with the `pollNow(workflowId)` mutation of the `workflowRuntime` API, or wait for its time.
4. Open the workflow's runs in Workflow Studio, or ask `runs(workflowId)`. The step's output is the job's result: for Remind, `missed`, `drives`, `mails` and `outbox`.

A failed erasure request leaves a durable admin reminder in Settings. Reminders are deduplicated, and a decider confirms the erasure. The app derives a reminder for a funded application that lacks a contract date, never the missing contract date. Admin erasure reminders and contract date requests both appear in Now.
