# 0018. The grants piece: ports, one writer, one way to a model

Status: accepted
Date: 2026-12-17

## Context

The specification puts every job in one piece, `grants`, and makes three promises: a person decides, private material never reaches a model, and every claim has a source. It names one function that talks to a model, `askModel`, and marks which operations a job may send. It leaves the AI provider open, and it lists five things to check on a running server before building. This record covers the core of the piece and its eleven jobs. The first four, Find facts, Read evidence, Watch and Read call, came first. Suggest, Refresh application, Draft, Review, Results, Remind and Clean up came second, and their decisions are under "The seven later jobs" below. `pieces/grants/README.md` says how the folder is laid out and how to add a job.

## Decision

**Ports**

- A job is a function over ports: documents, the writer, pages, the vault, the web, the model, the clock, ids, mail, erasure, undos and refresh. A test runs it on a world in memory that uses the real reducers. Why: a job can then be tested without a server, a model or the network, and the two promises below can be checked by reading which file touches which port.
- Mail and erasure were declared first and built with Remind and Clean up. See "Mail" and "Erasure" below.
- `requestRefresh` is a person's operation, so a job can't send it. A job asks for a refresh through the refresh port. The real port runs the Refresh application job in the same step. See "Refresh, and why it can't loop" below.

**One writer**

- `write` in `lib/write.ts` is the only code that uses the writer port. It holds `JOB_OPERATIONS`: for each document type, the operations the specification marks as a job's. An operation that isn't listed is refused before anything is sent. A test names every operation of every model as a person's, a decider's or a job's, and fails when the list holds one that isn't a job's or when a model gains an operation the table doesn't know.
- `SET_AI_RULE` is on the list only with the rule `BANNED`. Why: a job copies a call's ban onto an application, and nothing else.
- `SET_FILE_TEXT` and `SET_FILE_COPY` are marked as a job's and left off the list. Why: the files processor writes them, and no job of the piece has a reason to. Add them if a job ever takes over fetching.
- A job may create a call or an application and delete an evidence document. It creates and deletes nothing else.

**One way to a model**

- `askModel` in `lib/ask-model.ts` is the only code that calls the model port. It does the specification's seven steps in order. It reads evidence and vault notes itself, so a caller names a file by id and never hands over text the check hasn't seen. A test fails when another file calls the model port, builds the model's adapter or imports a provider's client.
- A request to a model is two texts and has no field for tools. Text that isn't ours goes in data blocks, each closed by a marker made fresh for the request and removed from the text first, so a page can't close its own block.
- The AI rule is checked for judging, drafting and review, which work on an application. Reading a call, listing a page's calls and reading our own files are not what a funder's rule on AI covers.
- A kept text shorter than eight words counts as quoted when all its words appear in a row. Why: the rule "eight or more words" would otherwise let a short kept text through whole.
- The cost is recorded after every answer, also one of the wrong shape. The use is logged on the application when there is one. A call has no log of its own: `recordReading` stores which model read it.
- The spending month is the UTC month. The calls drive has no settings, so Watch and Read call fall under the settings of the first company drive, by drive id, for the read rules, the limit and the cost. With no settings anywhere, no model is asked.

**The AI provider**

- No provider is chosen. The model port's real side is one HTTP adapter that speaks the chat completions format most providers offer. The piece's connection gives the endpoint, the key, the two model names and their prices in euros per million tokens. A connection whose reviewer is the main model is refused, and `askModel` stops a review when both names are the same.
- When a provider reports no token counts, the adapter counts one token for every three characters. Why: that is more than most text takes, so the monthly limit is reached early and not late.

**The first four jobs**

- Find facts reads at most twelve readable files and eight readable notes, asks once, and sets each quoted fact unconfirmed. It always ends the request.
- Read evidence stops before it opens anything when `mayRead` refuses the file. Evidence has no link to a company, so the model is shown our companies by id and name and says which one the file is about. Facts are proposed only to a company it names that is one of ours.
- Watch is three steps: list the sources, read each one as a step of its own, and have the files of calls with an open application fetched again. Reading a source never throws, so a loop over the sources goes on after a failure. A web page is compared by a fingerprint of its text and links before any model is asked. A call is kept only when its link is among the page's own. A source that lists nothing is recorded as empty, and one that lists fewer than half of a last good count of ten or more as far fewer. Only a good check closes calls that are no longer listed. The EU portal is read from its search API with no model.
- Read call asks twice. The first answer gives the rule on AI, the details and the dates, and the rule is written before the second ask. A ban is kept even when its quote isn't found. A permission without a quote on the page becomes "not stated". A reading in which no item survives has failed. At the monthly limit the reading goes back to not read.
- Two jobs set dates. For a call from the EU portal, Watch says which dates exist and the reading only adds the time and the quote to a date on the same day. For any other call the reading says which dates exist. A date a person corrected or added is never touched.

**The signer of a job's write**

- A job's action is signed by the Switchboard itself, with its own identity: the key in `PH_RENOWN_PRIVATE_KEY`, or the `.ph/.keypair.json` it starts beside. On a developer machine that file is also the one `ph login` writes, so there the Switchboard and the signed-in developer are the same identity; a deployment must give the Switchboard a key of its own. It is not signed by the person who published the workflow. The piece can't choose: the workflow runtime refuses an action that already carries a signer.
- Where the installed code says so:
  - `node_modules/@powerhousedao/reactor-workflow/dist/index.js`, `RunScopedReactorClient.submitExecute` (near line 2268): `Action … carries a signer; the host signs every action`. `submit` (near line 2399) hands the unsigned actions to `this.inner.write.execute`, and `inner` is the host's own reactor client.
  - `node_modules/@powerhousedao/reactor/dist/index.js`, `signAction` and `signActions` (near lines 303 and 322): the reactor client signs each action with its own signer, and `actionSignerIdentity` in `node_modules/@powerhousedao/shared/dist/purge-BDD9WLJK.js` (near line 61) copies that signer's `user.address` and `app.key` into `context.signer`.
  - `node_modules/@powerhousedao/switchboard/dist/workflows-CurvVvwN.mjs` and `server-IWHrvMCh.mjs`: the Switchboard builds the workflow host with its own Renown identity as the signer.
  - The run's user, the signer of the latest `PUBLISH_WORKFLOW` (`reactor-workflow/dist/index.js`, near lines 1993 to 2020), is used to read and to check access (`gateCandidates`, near line 2384, and only when the server enforces permissions). It is not used to sign.
- So a reducer sees every job as the Switchboard's identity. When that identity is on no people list, `requirePerson` and `requireDecider` refuse a person's operation from a job, as ADR 0005 wants.
- The worse case is a Switchboard that is signed in with a person's own account, as a developer's `ph vetra` may be. Then a job's action carries that person's address and the reducers accept from a job whatever they accept from that person. The piece is built for this case: `write` is the barrier. It refuses every operation that isn't in `JOB_OPERATIONS` before anything is sent. No job chooses an operation from data: every action is built by naming the model's own action creator in code, and a model's answer or a document's text only ever fills an input. A test signs the world's writer as a decider, shows that the reducers would then accept `DECIDE` and `SET_MONTHLY_LIMIT`, and shows that `write` refuses both and `SET_AI_RULE` with a rule other than `BANNED`.
- What follows for a deployment: give the Switchboard an identity of its own and keep it off every people list. This is a setting of the host, not of the piece.

**The seven later jobs**

- Refresh application copies the call's ban on every run, before anything else, and writes it only when the application doesn't hold it yet. Why: a decider's later "allowed" must not last, and a daily refresh must not add an operation to every banned application's history. It then syncs rows and deadline while the application is considered or prepared, judges by code what a test or a declaration settles, and runs the coded checks while the application is prepared or answering. Each of these is written only when it would change something. A person's judgement is never replaced.
- A model judges only the conditions that have no judgement, only when neither the call nor the application bans AI, and not while the call's rule is unknown. A "met" or "not met" is kept only with words that are on the page of a fact, a file or a note that was sent. Without them the judgement becomes "not known". The condition's own text is no proof.
- Draft checks the application's rule before it gathers anything, and `askModel` checks the call's own rule again. So when the call says banned and the application still says allowed, nothing is drafted. It asks once per row, for answer and document rows only. A declaration is a signer's and a budget is a person's. A statement is kept only when its words are on the page of a block that was sent. Each row gets one question when the material is silent. The job stops after eight minutes and always ends the request.
- Review asks the reviewer model, never the main one. It sends the call's files, the criteria, each needed row with its answer, the budget and the readable attached files. It lists what it was not shown: files no model may read, files without text, and the personal files of the newest current package. The model's yes or no is read and thrown away.
- Suggest follows the specification's five steps. A coded score comes first: shared words, an earlier win from the funder or programme, conditions code can test. A call a coded condition rules out gets no model. A model then adjusts the score for the best forty calls per company and run. The reason stored on a fit and on a suggestion is always written by code, so no model text enters an application through Suggest. Ranking is about a company, not an application, so no funder's rule on AI applies to it. The profile sent holds only facts and awards that a model may see.
- Results asks no model. It reads only a source whose reader is CORDIS. It proposes a result when a participant of a project under the call's own topic id matches the company by participant code, tax number or name. It writes past awards only on open or upcoming calls of the European Commission, closest first, fifty at most, and never an empty list.
- Remind marks an application as missed when its deadline has passed where the funder is. It builds its mail from `needsPerson`, the function the Now screen uses, with the same inputs the `grantsNow` query gathers. Undos come from that query, because only the index knows them. A line holds a kind, a title and a day. It holds no text a person or a funder wrote and no name of a person, and the title of a personal file is left out.
- Clean up deletes only when `deleteOn` gives a day and that day has come where we are. It gathers every use of a file from every application in every drive: rows, packages, sources of statements and judgements, and the funder's letter. It reads the file again just before it decides. A file with no day it was added and no use is kept. A win without a contract date keeps the file and is reported.

**Refresh, and why it can't loop**

- The real refresh port runs the Refresh application job in the step of the job that asks, with ports that have no refresh port. So Refresh can't ask for a refresh.
- No workflow starts on an operation Refresh writes. A test compares `REFRESH_WRITES` with every workflow's trigger, and another checks that Refresh writes nothing outside that list.
- Suggest writes `SET_CALL` on the application it creates, which starts the "when its call is set" workflow, and also refreshes it in its own step. The second refresh writes nothing.
- The daily refresh of every open application runs by code only. Why: a model's judging belongs to a person's request and to a change of the call, not to a timer that would spend the monthly limit.

**Mail**

- A piece can't call another piece. The mail port's real side keeps each mail, the Remind action returns the list as `outbox`, and the workflow loops over it with the SMTP piece's send step. The mail server's sign-in stays in the SMTP piece's own connection.
- The connection names the sender and, if wanted, the app's address, which is the one link a mail carries.
- One mail goes to each company drive where something needs a person, to everyone there with an email address. With nothing to say, the outbox is empty and the loop sends nothing.
- The labels of the mail are in `lib/mail-text.ts`. Why: a piece runs on the server and can't import the app's strings file. A translation of the mail is a change there.

**Erasure**

- `requestErasure` is a mutation of the Switchboard's privacy plugin, open to an admin only, and a step's reactor client runs queries only. The erasure port's real side posts the mutation over HTTP with an admin's key from the connection.
- Clean up deletes first and asks second, because the server erases only a deleted document. When the request can't be made or is refused, the file's id and the reason are in the job's output under `eraseByHand`.
- A reminder in Grant Settings keeps the file's document name only when it is neutral: words, a space and a number, at most 48 characters, so "Personal file 3" and a translation that keeps that shape pass. Any other name, such as one with a file extension, is stored as "Personal file". The reducer can check only the shape, not that the words name no one.

**Workflows**

- The platform's docs describe no way to ship a workflow document in a package. The workflows are data in `lib/workflows.ts`, with a function that gives the operations to build, publish and turn on each one, and a guide in the piece's README.
- Every action allows ten minutes and three attempts. Every workflow sets `onFailure` to `NOTIFY`. Read call runs four at once. Suggest runs daily at 07:00, Results at 08:00, Remind at 08:30 and Clean up at 09:00, in the zone `Europe/Berlin`. A run's deadline is six hours, because the documented default of one hour counts the time a run waits in the queue.

## What stays unproven

The [local server checks](0019-five-checks-on-a-running-server.md) confirmed Switchboard signs job writes. The provider was a local stand-in.

- **Whether the piece reaches the provider, the vault and the web from the server** (the fourth check). The adapters are tested against a stand-in for `fetch`. The specification's fallback for AI, the platform's own AI piece with `askModel`'s checks around it, is not built. It would replace one adapter.
- **The chat completions format** fits the provider only if the provider offers it. The provider itself, and its data agreement, are the product owner's to choose.
- **The EU portal's answer.** The reader follows the shape the specification describes and reads every field with care. It was not run against the live API.
- **The workflow definitions.** The operations follow the docs and the installed types. They were not sent to a reactor.
- **`grantsPage`** is read through the grants subgraph with `forModel: true`. The local server checks exercised the query.

- **The SMTP piece.** `@activepieces/piece-smtp` is not installed in this project. The step's action name, `send-email`, and its fields `from`, `to`, `subject`, `body_type` and `body` are as the piece is known, and were not checked against an installed version.
- **Erasure.** The mutation's name and arguments follow the privacy plugin's schema. No server was asked.
- **The Horizon winners.** The reader expects a zip with `project.csv` and `organization.csv`, separated by semicolons, with the column names CORDIS publishes. It was not run against a real download, which is far larger than any test file. The adapter allows 96 MiB.
- **The undos.** They are read through `grantsNow`. The local server checks exercised the query.

## Job outcomes and remaining limits

Stopped reviews now explain why they stopped. The cause may be an AI rule, a missing call or current package, unreadable material, kept text, the spending limit, the same model, or an unusable answer. Spending is counted by UTC calendar month.

A failed erasure request leaves a durable admin reminder in Settings. Reminders are deduplicated, and a decider confirms the erasure. Now asks for a contract date when a funded application lacks one. Admin erasure reminders and contract date requests both appear in Now. The reviewer still sees only the call and package, not facts, the brief or vault notes. A review request checks the package id but only stores the time. Results reads only the CORDIS winners feed.

## Consequences

- A new job needs a job file, an action file, a line in the piece's list and, when it writes a new operation, a line in the list and in the test's table.
- A provider change is a change to the connection, not a release.
- The Refresh application job is the refresh port in `lib/wire.ts`, so a job that changes a call or a company refreshes the applications it touched in its own step.
- Publishing the Remind workflow needs the SMTP piece's version and a mail connection, besides what the other workflows need.
- The Switchboard's own identity decides what a reducer lets a job do. It must stay off the people lists.
