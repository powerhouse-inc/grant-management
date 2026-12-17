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

1. Set these values in `.env`:

   ```dotenv
   GRANTS_OPEN_MODE=1
   PH_WORKFLOWS_EGRESS_ALLOW_ADDRESSES=127.0.0.1/32,::1/128
   ```

   Leave `AUTH_ENABLED`, `DOCUMENT_PERMISSIONS_ENABLED` and
   `REQUIRE_AUTHENTICATED_CALLER` unset or false.

2. Start the stack:

   ```bash
   npm run vetra
   ```

3. Open the address printed by Vetra, normally
   `http://localhost:2179/`. The Switchboard creates the
   `grant-management` drive automatically.

4. The `grants-workflows` Switchboard plugin creates the three workflow
   connections and all 13 workflows from `pieces/grants/lib/workflows.ts` in
   the Workflows drive. If it was turned off with
   `GRANTS_SEED_WORKFLOWS=0`, create them by hand:

   ```bash
   node scripts/seed-workflows.mjs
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

1. Link the CLI identity to a wallet and create an admin bearer token:

   ```bash
   ph login
   ph access-token
   ```

   Put the wallet address in `ADMINS` and the token in `PH_ACCESS_TOKEN`.
   The token is printed to stdout; keep it out of source control. Tokens and
   `ph login` sessions expire, so create a new token when needed. In a local
   checkout the CLI and Switchboard share `.ph/.keypair.json`; for a deployed
   server keep the Switchboard identity keypair separate from the publisher's.

2. Set the authorization and privacy settings in `.env`:

   ```dotenv
   AUTH_ENABLED=true
   ADMINS="0xYOUR_WALLET_ADDRESS"
   DOCUMENT_PERMISSIONS_ENABLED=true
   DEFAULT_PROTECTION=true
   REQUIRE_AUTHENTICATED_CALLER=true

   PH_ACCESS_TOKEN=<token from ph access-token>

   PH_PRIVACY_ENABLED=true
   PH_PRIVACY_DEPLOYMENT_SECRET=<output of: openssl rand -hex 32>
   ```

3. Set the workflow egress allow list and connections:

   ```dotenv
   GRANTS_OPEN_MODE=0
   PH_WORKFLOWS_EGRESS_ALLOW_ADDRESSES=127.0.0.1/32,::1/128
   GRANTS_ERASURE_URL=http://localhost:7179/graphql
   ```

   Real service keys do not go in `.env`: paste them into the workflow
   connections in Workflow Studio. The workflow connection values are:

   - **Grants connection**: model endpoint, model name, reviewer model
     (must be a different model), prices, optional vault address and key,
     reminder sender, app address, optional erasure address and key.
   - **Reactor connection**: `@powerhousedao/reactor#reactor`, auth type
     `REACTOR`, endpoint `local`.
   - **SMTP connection**: mail server host, port, TLS, optional email and
     password.

4. Start the stack and sign in:

   ```bash
   npm run vetra
   ```

   Open `http://localhost:2179/d/grant-management` and sign in with Renown.
   The first decider can be added on the first-run screen. Give other people
   access under **Settings → Access**; being on the people list for
   decisions does not by itself open the drive.

### Signing workflow publishes

A deploy or a permission-enforcing Switchboard should publish workflows
signed in, so the workflow runtime has a publisher as its run user.

With sign-in on, the `grants-workflows` Switchboard plugin runs when the
Switchboard's drives are ready. It reads `PH_ACCESS_TOKEN` and signs with
`PH_RENOWN_PRIVATE_KEY`, or with the keypair at `.ph/.keypair.json` when no
inline key is given. The token and keypair must belong to the same publisher
identity.

You can also run the seed by hand:

```bash
node scripts/seed-workflows.mjs \
  --token "$PH_ACCESS_TOKEN" \
  --keypair .ph/.keypair.json
```

Use `--force` to recreate connections or workflows that the marker
`.ph/grants-workflows.json` remembers were deleted. The seed is idempotent.
Set `GRANTS_SEED_WORKFLOWS=0` to turn the automatic start-up plugin off.

Keep the publisher identity's keypair separate from the Switchboard's own
identity keypair, and never add the Switchboard identity to any people list.
A publisher needs write access to the Workflows drive and the Grant
Management drive, and read access to the knowledge vault.

### Privacy and erasure

The privacy plugin needs authentication, an admin address in `ADMINS`, a
32-byte `PH_PRIVACY_DEPLOYMENT_SECRET`, and an admin bearer token in the
Grants connection's **Erasure key** field. Without the plugin, or without
that key, Clean up deletes personal files and leaves an admin reminder in
Settings. An admin then erases the document by hand and confirms it in
Settings. Refresh the erasure key when the bearer token expires.

## Deployment

The same environment variables apply on a deployed Switchboard. Use a server
identity that is separate from every person and every publisher.

1. Run the Switchboard with `AUTH_ENABLED=true`,
   `DOCUMENT_PERMISSIONS_ENABLED=true`, `DEFAULT_PROTECTION=true` and
   `REQUIRE_AUTHENTICATED_CALLER=true` (see `.env.example`).
2. Give people access to the Grant Management drive under **Settings →
   Access**, or grant it with the Switchboard permission API. Each person
   needs at least **Edit** to prepare applications; **View** is read-only.
3. Give the workflow publishing account write access to the Workflows drive
   and the Grant Management drive, and read access to the knowledge vault.
4. Configure the workflow connections in Workflow Studio with the real
   model, vault, SMTP and erasure credentials.
5. Turn on the privacy plugin (`PH_PRIVACY_ENABLED=true` and
   `PH_PRIVACY_DEPLOYMENT_SECRET`). Set `PH_WORKFLOWS_EGRESS_ALLOW_ADDRESSES`
   only for private or loopback addresses that workflow jobs must reach.

### Automatic workflow creation on Switchboard

`hosts/switchboard/host.js` lists
`./hosts/switchboard/plugins/grants-workflows.js`. Any host built from it
(`ph run switchboard`, `ph run cli`, `ph run desktop`, and `ph vetra`) runs
the plugin when the Switchboard's drives are ready. The plugin waits for the
Workflows drive and creates the connections and workflows idempotently.

For a server with sign-in on, provide `PH_ACCESS_TOKEN` and
`PH_RENOWN_PRIVATE_KEY` (JSON keypair, or a keypair at `.ph/.keypair.json`)
for the publisher identity. Without them the plugin logs that it skipped
and does not fail the server start; publish the workflows with the seed
command above once the server is running.

Some deployment shapes, such as a prebuilt Docker image or the classic
Switchboard invocation, do not read host files. On those, run
`node scripts/seed-workflows.mjs` against the running Switchboard after
start, or build the workflows by hand in Workflow Studio as described in
[`pieces/grants/README.md`](pieces/grants/README.md).

## Moving Power BD funding leads once

ADR 0007 moves the trial's funding leads from Power BD to Grant Management
once. Each `powerbd/opportunity` becomes a `grant-management/call` with its
title, funder, programme, link, status, amounts, funding rate and call dates.
The migration marks those fields and dates as set by a person, so later jobs
leave them alone. It also records a relationship from the call to the Power
BD record and shows **Open the Power BD record** on the call screen. Power BD
records are never changed, and a call that already moved is never updated.

When Power BD is installed on the same Switchboard, the Grant Management
app reads the Power BD opportunities the signed-in person may read. **Now**
shows a **Leads in Power BD** card when any are not in the Grant Management
drive yet; its **Choose leads** button opens a dialog where the person ticks
the leads to import. The same chooser is under **Settings → Power BD leads**.

Each chosen lead becomes a call in this drive, marked as set by a person, and
keeps a link to its Power BD record; Power BD is not changed. Imported leads
show an **Imported** badge, and the new calls appear under **Calls**.

The mapping keeps:

- the Power BD name as the call title, and the programme title with the round
  label as the call programme;
- the funder contact's name as the funder, and the opportunity's URL as the
  call link when `whereToApply` is a web link;
- `amount` as both the smallest and largest grant; `WATCHING` becomes
  `UPCOMING`; `TO_EVALUATE`, `DECIDING`, `PREPARING`, `SUBMITTED`,
  `NEXT_STAGE`, `NO_GO` and `WITHDRAWN` become `OPEN`; and awarded or
  rejected outcomes become `CLOSED`. A no-go or withdrawal is our decision,
  not the funder closing the call, so those leads remain in the Calls list;
- `roundOpenedAt` or, when absent, `expectedOpening` as the opening date;
  cut-off, letter-of-intent and full-proposal steps as deadlines; and
  expected-result steps as result dates. Internal stage and interview steps
  are not call dates and are left out;
- Power BD conditions as person-corrected call conditions numbered `BD-1`,
  `BD-2`, and so on, citing a `Power BD record` file that links to the
  opportunity. They can then be judged and worked on like any condition.

Power BD fields with no place in a Grant Call are left out: fit, owner,
internal go/no-go history, submissions, next steps, instrument and
confidential items. Confidential items are never copied.

## Knowledge vault

The knowledge vault is optional. It is provided by
`@powerhousedao/knowledge-note`, which is installed in
`powerhouse.config.json` as a local package for this project.

- On a local Switchboard, create a drive whose `preferredEditor` is
  `knowledge-vault`, then choose it in **Settings → Knowledge vault**.
- On a remote host, install `@powerhousedao/knowledge-note` there if the
  vault features are wanted.
- AI may read a vault note only when every one of its topics is approved in
  Settings.

## Environment reference

| Variable | Used for |
| --- | --- |
| `AUTH_ENABLED` | Turns on sign-in. Needed with document permissions; absent/off gives open mode. |
| `ADMINS` | Comma-separated admin wallet addresses. Admin bypasses per-document checks. |
| `DOCUMENT_PERMISSIONS_ENABLED` | Enforces per-document protection and grants. |
| `DEFAULT_PROTECTION` | Treats a document without a protection row as protected. |
| `REQUIRE_AUTHENTICATED_CALLER` | Refuses anonymous API callers with HTTP 401. |
| `PH_ACCESS_TOKEN` | Admin/publisher bearer token for API calls and signed workflow seeding. |
| `PH_PRIVACY_ENABLED` | Turns on the privacy plugin's erasure requests. |
| `PH_PRIVACY_DEPLOYMENT_SECRET` | At least 32 random bytes for the privacy plugin. |
| `PH_WORKFLOWS_EGRESS_ALLOW_ADDRESSES` | Allows workflow jobs to reach loopback/private services. |
| `PH_WORKFLOWS_SECRETS_MASTER_KEY` | Production key for encrypted workflow secrets. |
| `GRANTS_OPEN_MODE` | Local sign-in-off workflow seeding (`1`). |
| `GRANTS_SEED_WORKFLOWS` | Set `0` to stop automatic workflow creation. |
| `GRANTS_MODEL_ENDPOINT` / `GRANTS_MODEL_NAME` / `GRANTS_REVIEWER_MODEL_NAME` | Non-secret Grants connection defaults. |
| `GRANTS_VAULT_URL` | Knowledge-vault GraphQL route used by the Grants connection. |
| `GRANTS_MAIL_FROM` / `GRANTS_SMTP_HOST` / `GRANTS_SMTP_PORT` / `GRANTS_SMTP_TLS` | Reminder sender and SMTP relay defaults. |
| `GRANTS_ERASURE_URL` | Switchboard GraphQL address the Clean up job calls to erase deleted personal files. |
| `PH_RENOWN_PRIVATE_KEY` | Optional inline JSON keypair for signed workflow publishing. |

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
- The drive is reachable at `<connect>/d/grant-management`.
- **Settings → Access** shows a grant after an admin adds an address.
- The Workflows drive contains the 13 `Grants: …` workflows and the three
  connections.
- `Settings → Sources` shows a failed source with its last worked time
  instead of an empty list.
