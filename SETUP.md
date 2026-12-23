# Setting up Grant Management

This guide covers a local run and a deployed Switchboard. Everything a team
needs is kept in one Grant Management drive on a Powerhouse Switchboard.

## Before you start

- Node 24 or later
- Bun
- A checkout of this repository
- For sign-in mode: a Renown wallet account and the Powerhouse CLI (`ph`)

Install dependencies:

```bash
bun install
```

Copy the environment example and edit it as described below:

```bash
cp .env.example .env
```

`.env` is ignored by Git. Never commit tokens or keys.

## Local run without sign-in

Use this to try the app quickly with no account or wallet.

1. Uncomment the lines `.env.example` marks LOCAL ONLY:

   ```dotenv
   GRANTS_OPEN_MODE=1
   PH_WORKFLOWS_EGRESS_ALLOW_ADDRESSES=127.0.0.1/32,::1/128
   KNOWLEDGE_VAULT_OPEN_MODE=1
   ```

   Leave `AUTH_ENABLED`, `DOCUMENT_PERMISSIONS_ENABLED` and
   `REQUIRE_AUTHENTICATED_CALLER` unset or false. These three settings are for
   your own machine only: the first lets anyone who reaches the Switchboard
   publish workflows, the second lets every workflow step reach anything
   listening on the machine, and the third opens the knowledge vault's routes
   to anonymous callers.

2. Start the stack:

   ```bash
   npm run vetra
   ```

3. Open the address printed by Vetra, normally
   `http://localhost:2179/`. The Switchboard creates the
   `grant-management` drive automatically.

4. The `grants-workflows` Switchboard plugin creates the three workflow
   connections and the 14 workflows from `pieces/grants/lib/workflows.ts` in
   the Workflows drive, switched on, with local defaults for what `.env`
   leaves out (the app at `http://localhost:2179`, a mail relay on
   `127.0.0.1:1025`). Remind is skipped when the
   registry's SMTP piece hasn't loaded within 15 seconds; the log says so.
   Create it, or anything else that is missing, by hand:

   ```bash
   node scripts/seed-workflows.mjs --force
   ```

5. Finish the in-app setup:
   - Name the first decider and enter their Ethereum address.
   - Open **Company** and add an applicant company.
   - **Settings → Access** manages who may open this drive.
   - **Settings → Knowledge vault** chooses a knowledge vault if one is
     running on the Switchboard.
   - Paste real service keys into the connections in Workflow Studio (see
     below).

## Local run with sign-in and permissions

This is the recommended local setup when testing the real permission model.

1. Link the CLI identity to your wallet and, if you call the API by hand,
   create a bearer token for yourself:

   ```bash
   ph login
   ph access-token
   ```

   Put your wallet address in `ADMINS`. The token is printed to stdout; keep
   it out of source control. Tokens and `ph login` sessions expire, so create
   a new token when needed. In this checkout the CLI and the Switchboard
   share `.ph/.keypair.json`, so that key is the Switchboard's identity: never
   publish the workflows with it or with a token made from it (see
   [The workflow publisher](#the-workflow-publisher)).

2. Set the authorization and privacy settings in `.env`:

   ```dotenv
   AUTH_ENABLED=true
   ADMINS="0xYOUR_WALLET_ADDRESS"
   DOCUMENT_PERMISSIONS_ENABLED=true
   DEFAULT_PROTECTION=true
   REQUIRE_AUTHENTICATED_CALLER=true

   PH_PRIVACY_ENABLED=true
   PH_PRIVACY_DEPLOYMENT_SECRET=<output of: openssl rand -hex 32>
   ```

3. Set the publisher, the egress allow list and the connections' values.
   Signed, the seed uses no local default, so name the local services:

   ```dotenv
   GRANTS_PUBLISHER_TOKEN=<token made as the publisher>
   GRANTS_PUBLISHER_KEYPAIR=/path/to/publisher/.ph/.keypair.json
   GRANTS_APP_URL=http://localhost:2179
   GRANTS_MAIL_FROM=grants@company.example
   GRANTS_SMTP_HOST=127.0.0.1
   GRANTS_SEED_TURN_ON=1
   PH_WORKFLOWS_EGRESS_ALLOW_ADDRESSES=127.0.0.1/32,::1/128
   ```

   Without `GRANTS_SEED_TURN_ON=1` the workflows are created switched off.
   Real service keys do not go in `.env`: paste them into the workflow
   connections in Workflow Studio. The workflow connection values are:

   - **Grants connection**: paste your OpenRouter API key into **OpenRouter
     API key** (under Credentials). That is the one thing to fill in; the
     model endpoint, model names (the reviewer must be a different model)
     and prices come filled in. The two **Vault on another server** fields
     stay empty when the vault runs on this Switchboard. The rest:
     reminder sender, app address, an optional erasure address with its
     key, and an optional vault intake key, with an address only for a
     vault on another Switchboard. The connection is refused with an address
     and no key, so the seed never writes either address.
   - **Reactor connection**: `@powerhousedao/reactor#reactor`, auth type
     `REACTOR`, endpoint `local`.
   - **SMTP connection**: mail server host, port, TLS, optional email and
     password.

4. Start the stack and sign in:

   ```bash
   bun run vetra
   ```

   Open `http://localhost:2179/d/grant-management` and sign in with Renown.
   The first decider can be added on the first-run screen. Give other people
   access under **Settings → Access**; being on the people list for
   decisions does not by itself open the drive.

### The workflow publisher

A workflow runs as whoever signed its latest publish: the Switchboard checks
each document a job reads or writes against that account's access. What a
job writes is signed by the Switchboard's own identity, the key in
`PH_RENOWN_PRIVATE_KEY` or `.ph/.keypair.json` beside it. The publisher must
therefore be someone else, with a key of its own. Were the two one key, a
reducer could not tell a job from a person (ADR 0005), and a job would act
with the publisher's rights.

Make the publisher once, in a directory of its own outside this project:

```bash
mkdir -p ~/grants-publisher && cd ~/grants-publisher
ph login            # with the publisher's own Renown account
ph access-token --expiry 30d
```

- The publisher's account is not in `ADMINS` and is on no people list in the
  Grant Management settings or in any application.
- Give it exactly this access, as an admin, with the Switchboard permission
  API or **Settings → Access**: write to the Workflows drive and to every Grant
  Management drive, and read to the knowledge vault.
- Set `GRANTS_PUBLISHER_KEYPAIR` to the absolute path of
  `~/grants-publisher/.ph/.keypair.json` (`.env` doesn't expand `~`), or
  `GRANTS_PUBLISHER_KEY` to its JSON, and `GRANTS_PUBLISHER_TOKEN` to the
  token. Don't use your admin token or `PH_ACCESS_TOKEN`.
- Or merge the publisher's Renown login into the key
  (`jq -c -s '.[0] + .[1]' .ph/.keypair.json .ph/.renown.json`) and set
  `GRANTS_PUBLISHER_KEY` to that alone. The seed makes the token from it, and
  the package's grants subgraph seeds each time the Switchboard starts, on a
  hosted Switchboard too (ADR 0048).

The seed refuses to sign when the publisher key is the one the Switchboard
signs with (it asks `workflowRuntime.reactorIdentity`), when the Switchboard
is signed in with the publisher's address, when the token was made with
another key, and when the token has expired. It never reads the Switchboard's
own key.

With sign-in on, the `grants-workflows` plugin publishes when the
Switchboard's drives are ready, if the publisher and `GRANTS_APP_URL` are set.
With `GRANTS_PUBLISHER_KEY` set, the package's grants subgraph seeds instead,
and the plugin does nothing.
You can also run the seed by hand; `--token` or `--keypair` signs even where
`.env` says open mode:

```bash
node scripts/seed-workflows.mjs \
  --token "$GRANTS_PUBLISHER_TOKEN" \
  --keypair ~/grants-publisher/.ph/.keypair.json \
  --app-url http://localhost:2179 --turn-on
```

What is signed by whom: the publisher signs every action the seed sends with
`executeBatch`, which are the connections' settings and the workflows' steps,
publish and status. The Switchboard signs the creation of each document
(`createEmptyDocument`) and stores the placeholder model key
(`createSecret`), on the authority of the publisher's token.

#### What the seed creates, and when

The seed decides from the Workflows drive itself, not from a file on one
machine's disk:

- If a workflow or connection cannot be read, the seed stops before writing,
  even with `--force`. Check access to the named document and try again.
- While the drive holds none of the Grant workflows, it creates the three
  connections and the workflows, reusing connections that are already there.
- On an existing install, the seed checks the pins before moving them. It
  adds a missing workflow with a `since` version only when every Grant
  workflow pins an older Grants piece. Both **Grants: match, when asked**
  and **Grants: match, when its call is set** start at 0.0.9.
  **Grants: match, after reading** starts at 0.0.10. Name a vault
  in Settings and give the workflow publisher read access to it.
- Run without `--force`, a workflow offered before and then deleted stays
  deleted; `node scripts/seed-workflows.mjs --force` restores missing
  workflows and connections. The seed a Switchboard runs at start-up with
  `GRANTS_PUBLISHER_KEY` always forces, so it restores them (ADR 0048).
  Without that key the host plugin, including local `ph vetra`, runs without
  force. If it stops after moving pins but before creating the new workflows,
  run the seed again with `--force`.
  A workflow renamed by hand is recognised by its trigger and steps.
- A document the seed created and named but could not fill is filled on the
  next run rather than created again.
- Every write is checked: a rejected action stops the seed with the reducer's
  message, and a workflow counts as made only once it reads back published,
  with the status asked for.
- Nothing is created while the workflow runtime is off
  (`PH_WORKFLOWS_ENABLED=false`) or while the Grants, core or reactor piece
  hasn't loaded.

`--force` makes a deleted connection again, but workflows already in the
drive keep naming the deleted one; the log says so. Choose the new connection
in their steps in Workflow Studio, or delete them too and run `--force`.

If every Grant workflow is deleted, the next start creates them again; set
`GRANTS_SEED_WORKFLOWS=0` (or `false`, `off`, `no`) to stop that. The file
`.ph/grants-workflows.json` that earlier versions wrote is no longer read.

Two Switchboards of one deployment that start at the same moment can both
seed. The plugin waits a random moment of up to five seconds and backs off
when the drive changed meanwhile, and it checks for each workflow's name
before creating it, but this is a best effort, not a lock: set
`GRANTS_SEED_WORKFLOWS=0` on all but one replica. Signed, the workflows start
switched off, so a duplicate sends no mail and spends nothing until someone
switches it on.

#### After a version change: the jobs run the piece they pin

Each workflow step pins an exact version of the Grants piece. The runtime
runs the local build only when its version equals the pin. A workflow made
under an earlier version still names that version, and the runtime fetches it
from the package registry and runs it, so the code in this repository never
reaches the jobs. Now shows **Grant jobs run an older version** while that is
so.

- With a publisher set, the seed moves the workflows onto the server's
  version and publishes them again at the next start.
- The seed also rebuilds a workflow built from an older plan of this app
  (its steps, edges or settings changed), keeping its schedule, connections
  and on/off state, and publishes it again, signed. A workflow that a newer
  plan replaced is switched off, not deleted, in the same run (ADR 0036).
- On your own machine, with sign-in on and no publisher, run
  `bun run workflows:update` while Vetra runs. It does the same with your
  bearer token from `ph access-token`, so the Switchboard signs the writes.
  It refuses to write unsigned to a Switchboard on another machine: there,
  pass `--keypair` (or `--token`, or set `GRANTS_PUBLISHER_*`) so it signs
  as the publisher. On this machine it warns when sign-in is on, because the
  workflows then run as the Switchboard's identity.

### Privacy and erasure

The privacy plugin needs authentication, an admin address in `ADMINS` and a
32-byte `PH_PRIVACY_DEPLOYMENT_SECRET`. For Clean up to ask it to erase, set
the Grants connection's **Erasure address** (this Switchboard's `/graphql`)
and **Erasure key** (an admin's bearer token) together in Workflow Studio.
Without the plugin, or without both fields, Clean up deletes personal files
and leaves an admin reminder in Settings. An admin then erases the document
by hand and confirms it in Settings. Refresh the erasure key when the bearer
token expires.

## Deployment

The same environment variables apply on a deployed Switchboard. Use a server
identity that is separate from every person and every publisher.

1. Run the Switchboard with `AUTH_ENABLED=true`,
   `DOCUMENT_PERMISSIONS_ENABLED=true`, `DEFAULT_PROTECTION=true` and
   `REQUIRE_AUTHENTICATED_CALLER=true` (see `.env.example`).
2. Create the team's Grant Management drive, with any name and slug. What
   makes it a Grant Management drive is its preferred editor,
   `grant-management` (ADR 0023): make it in Connect with the Grant
   Management app, or with the Switchboard's drive mutation, signed in as
   the person who will own it:

   ```graphql
   mutation {
     DocumentDrive {
       createDocument(
         name: "Example Grants"
         slug: "example-grants"
         preferredEditor: "grant-management"
       ) {
         id
         slug
       }
     }
   }
   ```

   One Switchboard may hold several such drives. Each keeps its own
   settings, sources, calls, companies and applications, and nothing of one
   is read for, shown in or written into another.

3. Give people access to the Grant Management drive under **Settings →
   Access**, or grant it with the Switchboard permission API. Each person
   needs at least **Edit** to prepare applications; **View** is read-only.
4. Make the workflow publisher as in
   [The workflow publisher](#the-workflow-publisher): its own account and
   keypair, not an admin, with write access to the Workflows drive and every
   Grant Management drive, and read access to the knowledge vault.
5. Configure the workflow connections in Workflow Studio with the real
   model, vault, SMTP and erasure credentials, then switch the workflows on
   there.
6. Turn on the privacy plugin (`PH_PRIVACY_ENABLED=true` and
   `PH_PRIVACY_DEPLOYMENT_SECRET`). Set `PH_WORKFLOWS_EGRESS_ALLOW_ADDRESSES`
   only for private or loopback addresses that workflow jobs must reach.

### Refuse retractions, undos and redos

The app never undoes (AGENTS.md). To make the server refuse `RETRACT`, `UNDO`
and `REDO`, turn on both enforcement flags and give each document a policy
that denies those operation types.

1. In `powerhouse.config.json`, under `connect.reactor.featureFlags`, set:

   ```json
   "documentDecisions": true,
   "authEnforcement": true
   ```

   `documentDecisions` decides writes from the document stream rather than
   the meta cache, so a backdated deletion denies the operations that sort
   after it. `authEnforcement` enforces each document's auth policy at
   admission, replay and read; it needs `documentDecisions`, and the reactor
   refuses to boot if its prerequisite is off. Both default to `false`. The
   Connect and Switchboard host files both read this block, so they agree.

   A Switchboard without host files reads `REACTOR_DOCUMENT_DECISIONS=true`
   and `REACTOR_AUTH_ENFORCEMENT=true` instead (the literal `true`; any
   other value is off). With the host files here, `.env` does not override
   this block, and a contradicting shell variable fails the start.

2. Add a deny grant to each document's auth policy. A policy exists only
   after an `INITIALIZE_AUTH` action in the `auth` scope, with input
   `{ "version": 1, "grants": [ ... ] }`; on a signed document it must be
   signed by the document creator (`SET_GRANT` upserts a grant later). Once
   a policy exists the default is deny and the last matching grant wins, so
   keep the allow grants for the actions and people that should still work
   and put the deny after them:

   ```json
   {
     "id": "no-undo",
     "description": "Refuse retractions, undos and redos",
     "effect": "deny",
     "principal": { "anyone": true },
     "capability": {
       "can": "execute",
       "operation": ["RETRACT", "UNDO", "REDO"]
     }
   }
   ```

   Omit `scope` in the capability to cover every scope. New documents undo
   with `RETRACT`; base-reducer 1 and 2 documents use `UNDO` and `REDO`.
   Documents with no auth policy stay open and allow everything, even with
   both flags on.

   **Open step:** the installed 6.3.0-dev.27 docs do not describe the auth
   scope, `INITIALIZE_AUTH` or the grant shape, and do not say how to add a
   deny to documents already on a live server; confirm with the Powerhouse
   team. The grant shape above comes from the installed package types. The
   Switchboard README also says to run the reactor's `preflight:auth` store
   check before turning the flags on, but this installed package has no
   runnable copy of that script; confirm with the Powerhouse team.

3. Check it worked as in ADR 0019 row 5. With both flags on and the deny
   grant in the document's policy (`state.auth.version` is above `0`),
   attempt a retraction on a test document: call undo or submit a `RETRACT`
   (or `UNDO`/`REDO` on a base-reducer 1 or 2 document), as a person and in
   a workflow action. The server must fail the job with
   `AuthorizationDeniedError` and store nothing (`job.errorName` is
   `AuthorizationDeniedError`; the client sees `JobFailedError`). With the
   flags off or an open policy the same retraction was allowed. Admin
   overrides and real delegated signers stay unverified.

### Automatic workflow creation on Switchboard

`hosts/switchboard/host.js` lists
`./hosts/switchboard/plugins/grants-workflows.js`. Every host built from it
(`ph run switchboard`, `ph run cli`, `ph run desktop`, and `ph vetra`) runs
the plugin when the Switchboard's drives are ready. It reaches the
Switchboard at its bound host and `BASE_PATH`, waits for the Workflows drive,
and seeds as described in
[What the seed creates, and when](#what-the-seed-creates-and-when). An error
in the seed is logged and never fails the start.

On a server with sign-in on, set `GRANTS_PUBLISHER_TOKEN`,
`GRANTS_PUBLISHER_KEYPAIR` (or `GRANTS_PUBLISHER_KEY`) and `GRANTS_APP_URL`,
and name the mail server (`GRANTS_SMTP_HOST`, `GRANTS_MAIL_FROM`); the vault
on the same Switchboard needs nothing; signed, nothing defaults to localhost, and without a mail
host there is no mail connection: Remind then marks missed applications but sends no mail
(ADR 0047). The workflows are created
switched off: check the connections in Workflow Studio, then switch them on
there, or set `GRANTS_SEED_TURN_ON=1`. Without a publisher the plugin logs
that it skipped and the start goes on. Renew `GRANTS_PUBLISHER_TOKEN` before
it expires; the seed refuses an expired one before it sends anything.

The Docker image, the classic `ph switchboard` and a hosted Switchboard
that installs this package from the registry don't read this project's host
files, so the plugin doesn't run there: installing or updating the package
creates no workflows. Nor could the host make them itself: a workflow the
Switchboard publishes gets no document access where permissions are
enforced. Run the seed from a checkout, signed by the publisher, against the
running Switchboard instead.
[docs/workflows-on-a-shared-switchboard.md](docs/workflows-on-a-shared-switchboard.md)
is the step-by-step for a Switchboard shared with other packages.

The seed finds Workflow Studio's drive by its editor, whatever its slug:
one is used as it is; of several, the one holding Grant workflows, else it
asks for `--drive <slug or id>` (or `GRANTS_WORKFLOWS_DRIVE`). With none,
the seed run by hand makes "Grants workflows" (`grants-workflows`); the host
plugin waits for the drive its workflows plugin makes instead. The Grant
workflows sit beside the workflows already there:

```bash
node scripts/seed-workflows.mjs --url https://switchboard.example \
  --token "$GRANTS_PUBLISHER_TOKEN" --keypair ~/grants-publisher/.ph/.keypair.json \
  --app-url https://connect.example/d/grant-management
```

Or build the workflows by hand in Workflow Studio as described in
[`pieces/grants/README.md`](pieces/grants/README.md).

## Moving Power BD funding leads once

Power BD is optional. Grant Management offers its leads only where the
`@powerhousedao/power-bd` package runs on the same Switchboard, and the
switchboard host creates the **Power BD** drive only when
`powerhouse.config.json` lists that package. To try it locally, run
`ph install @powerhousedao/power-bd --local`, which installs it into
`node_modules` and lists it in `powerhouse.config.json` as a local package.
A `powerhouse.config.json` that lists it while `node_modules` doesn't hold it
breaks a fresh checkout's start.

ADR 0007 moves the trial's funding leads from Power BD to Grant Management
once. When Power BD is installed, the app reads the Power BD opportunities
the signed-in person may read. **Now** shows a **Leads in Power BD** card
when any are not in the Grant Management drive yet; its **Choose leads**
button opens a dialog where the person ticks the leads to import. The same
chooser is under **Settings → Power BD leads**.

Each chosen lead becomes a `grant-management/call` in this drive. Its details
are written as set by a person, so later readings leave them alone, and its
dates and conditions are added. The call keeps a relationship to its Power BD
record, and the call screen shows **Open the Power BD record**. Power BD is
never changed, and a lead already imported is never written again. Imported
leads show an **Imported** badge, and the new calls appear under **Calls**.

The mapping, from `editors/grant-management/lib/powerbd/convert.ts`:

- the Power BD name as the call title. A lead without a name is listed by
  its programme (and round label), or as an untitled opportunity, and the
  call's title is left for the reading to fill;
- the programme title as the call programme;
- the funder contact's name as the funder;
- `whereToApply` as the call link when it is a web address (`https://` is
  added when it names no scheme);
- `amount` as both the smallest and largest grant, a three-letter
  `currency`, a `fundingRate` from 0 to 100, and `rolling`;
- the status only when Power BD knows the round is over: `AWARDED` and
  `REJECTED` close the call. Every other stage is our pipeline, not the
  funder's word on the call, so the status is left to the reading. The
  chooser lists `WATCHING` leads as upcoming and the other stages, `NO_GO`
  and `WITHDRAWN` included, as open;
- `roundOpenedAt` or, when absent, `expectedOpening` as the opening date;
  cut-off, letter-of-intent and full-proposal steps as deadlines; and
  expected-result steps as result dates. A date without a time of day is
  kept as a day. Internal stage and interview steps are not call dates and
  are left out;
- Power BD conditions as call conditions numbered `BD-1`, `BD-2`, and so on.
  They are our team's notes, not the funder's words: their source is a
  marker that is no file of the call, so no job fetches anything for them,
  and the call screen shows them as **Our note from Power BD**. They can
  then be judged and worked on like any condition.

Every other Power BD field is left out, such as fit, owner, go/no-go
history, submissions, next steps, instrument and confidential items.
Confidential items are never copied.

## Knowledge vault

The knowledge vault is optional. It is provided by
`@powerhousedao/knowledge-note`, which is installed in
`powerhouse.config.json` as a local package for this project.

- On a local Switchboard, create a drive whose `preferredEditor` is
  `knowledge-vault`, then choose it in **Settings → Knowledge vault**.
- On a remote host, install `@powerhousedao/knowledge-note` there if the
  vault features are wanted.
- AI reads the vault with the reader's own access: the chat as the person
  signed in, the jobs as the workflow's publisher. Only what someone keeps
  from models in Settings stays out (ADR 0050).
- The jobs read the vault on the same Switchboard directly, as the
  workflow's publisher, through the vault's `knowledge-graph` subgraph. No
  address or key is needed. A Switchboard without the vault installed reads
  as no notes, not as a failure. Only a vault on another Switchboard needs
  `GRANTS_VAULT_URL` (or the connection's **Vault on another server:
  address**) and a read key.
- After the funder's result, a person may give a decided application back
  to the vault (ADR 0043). The `write-back` job adds it as one source
  through the vault's REST intake, so it needs the connection's **Vault
  intake: key**. Leave **Vault intake: address** empty when the vault runs on
  this Switchboard: the job uses the server's `PUBLIC_URL`, so set that to the
  Switchboard's own address. Fill the address in for a vault on another one,
  or on a machine without `PUBLIC_URL`. Make the key
  for an account whose only access is adding sources to the vault drive:
  write to that drive and nothing else, not an admin and not the workflow
  publisher. Without the key the job records that the vault isn't set up, and
  nothing is sent. A drive without a vault offers no write-back at all.

## Environment reference

| Variable                                                                                 | Used for                                                                                                                                                                                                 |
| ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AUTH_ENABLED`                                                                           | Turns on sign-in. Needed with document permissions; absent/off gives open mode.                                                                                                                          |
| `ADMINS`                                                                                 | Comma-separated admin wallet addresses. Admin bypasses per-document checks.                                                                                                                              |
| `DOCUMENT_PERMISSIONS_ENABLED`                                                           | Enforces per-document protection and grants.                                                                                                                                                             |
| `DEFAULT_PROTECTION`                                                                     | Treats a document without a protection row as protected.                                                                                                                                                 |
| `REQUIRE_AUTHENTICATED_CALLER`                                                           | Refuses anonymous API callers with HTTP 401.                                                                                                                                                             |
| `PH_ACCESS_TOKEN`                                                                        | Your own bearer for API calls by hand. Never the workflow publisher's.                                                                                                                                   |
| `PH_RENOWN_PRIVATE_KEY`                                                                  | The Switchboard's own identity (JSON keypair); unset, `.ph/.keypair.json`. Never a person's or the publisher's key.                                                                                      |
| `PH_PRIVACY_ENABLED`                                                                     | Turns on the privacy plugin's erasure requests.                                                                                                                                                          |
| `PH_PRIVACY_DEPLOYMENT_SECRET`                                                           | At least 32 random bytes for the privacy plugin.                                                                                                                                                         |
| `PH_WORKFLOWS_EGRESS_ALLOW_ADDRESSES`                                                    | Lets workflow jobs reach loopback or private addresses. Loopback on your own machine only.                                                                                                               |
| `PH_WORKFLOWS_SECRETS_MASTER_KEY`                                                        | Production key for encrypted workflow secrets.                                                                                                                                                           |
| `PH_NO_DOTENV`                                                                           | `1` reads no `.env`, for the Switchboard and the seed alike.                                                                                                                                             |
| `KNOWLEDGE_VAULT_OPEN_MODE`                                                              | Local only: opens the vault's REST and file routes to anonymous callers with sign-in off.                                                                                                                |
| `GRANTS_OPEN_MODE`                                                                       | Local only: `1` seeds the workflows with sign-in off, switched on, with local defaults.                                                                                                                  |
| `GRANTS_SEED_WORKFLOWS`                                                                  | `0`, `false`, `off` or `no` stops the automatic workflow creation.                                                                                                                                       |
| `GRANTS_SEED_TURN_ON`                                                                    | Signed: `1` creates the workflows switched on. Unset, they start off.                                                                                                                                    |
| `GRANTS_PUBLISHER_TOKEN`                                                                 | The workflow publisher's bearer, made with the publisher's own key.                                                                                                                                      |
| `GRANTS_PUBLISHER_KEYPAIR` / `GRANTS_PUBLISHER_KEY`                                      | The publisher's keypair, as a file path or inline JSON. Never the Switchboard's. With its login merged in, the key alone seeds at each start (ADR 0048).                                                 |
| `GRANTS_APP_URL`                                                                         | The address people open Grant Management at; the reminder links to it. Required signed.                                                                                                                  |
| `PUBLIC_URL`                                                                             | This Switchboard's address. Give back uses it, and the seed at start when `PORT` doesn't reach this Switchboard.                                                                                         |
| `GRANTS_MODEL_ENDPOINT` / `GRANTS_MODEL_NAME` / `GRANTS_REVIEWER_MODEL_NAME`             | Non-secret Grants connection defaults.                                                                                                                                                                   |
| `GRANTS_PRICE_IN_EUR_PER_MILLION` / `GRANTS_PRICE_OUT_EUR_PER_MILLION`                   | The main model's prices, for the monthly AI spending limit. OpenRouter tells each request's cost, and the higher of the two counts. Any other provider needs prices, or nothing counts toward the limit. |
| `GRANTS_REVIEWER_PRICE_IN_EUR_PER_MILLION` / `GRANTS_REVIEWER_PRICE_OUT_EUR_PER_MILLION` | The reviewer model's prices; unset, the main model's count.                                                                                                                                              |
| `GRANTS_MAX_OUTPUT_TOKENS`                                                               | Sent as `max_tokens` when set.                                                                                                                                                                           |
| `GRANTS_MODEL_KEY` / `GRANTS_PROOF_TOKEN`                                                | Only for `npm run proof` with the owner's data (`proofs/README.md`): the model key, and a bearer that may read the applications. The app never reads them.                                               |
| `GRANTS_VAULT_URL`                                                                       | Only for a knowledge vault on another Switchboard: its GraphQL route. Leave unset for the vault on this Switchboard.                                                                                     |
| `GRANTS_MAIL_FROM`                                                                       | The reminder's sender.                                                                                                                                                                                   |
| `GRANTS_SMTP_HOST` / `GRANTS_SMTP_PORT` / `GRANTS_SMTP_TLS` / `GRANTS_SMTP_EMAIL`        | The mail server Remind sends through. Signed, no host means no mail connection and a Remind that sends no mail.                                                                                          |
| `GRANTS_ERASURE_URL`                                                                     | Only repeated in the start-up hint: the erasure address goes into the Grants connection with its admin key, in Workflow Studio.                                                                          |

## Check the setup

```bash
ph model check
npm run tsc
npm run lint
npm run test:coverage
npm run design
```

Health and smoke checks:

- `GET <switchboard>/graphql` returns `401` for an anonymous caller when
  `REQUIRE_AUTHENTICATED_CALLER=true`.
- Each Grant Management drive is reachable at `<connect>/d/<its slug>`
  (`grant-management` for the drive a local Vetra makes).
- **Settings → Access** shows a grant after an admin adds an address.
- The Workflows drive contains the `Grants: …` workflows and the three
  connections: 14 workflows, or 13 when the log says Remind was skipped
  because the SMTP piece didn't load.
- `Settings → Sources` shows a failed source with its last worked time
  instead of an empty list.
