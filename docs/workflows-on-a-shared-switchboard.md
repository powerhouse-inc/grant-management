# Set up the Grant workflows on a shared Switchboard

This is the checklist for a Switchboard that already runs other packages,
such as the knowledge vault and Power BD, and that you install Grant
Management on. Do it once per Switchboard. SETUP.md has the full detail.

## Why installing the package isn't enough

Installing or updating the package brings its models, its screens, its
server parts and the Grants piece. It creates no workflows, and it can't:

- **A workflow runs as the person who signed its latest publish.** Every
  document a job reads or writes is checked against that person's access.
- **A workflow the Switchboard publishes itself gets no access at all** on a
  Switchboard that checks permissions. Its steps fail. So the host can't
  set the workflows up for you, on install or at any other time.
- **The publisher must be someone other than the Switchboard and any
  person who decides.** Grant reducers tell a job from a person by who
  signed (ADR 0005). Were the publisher a decider, a job would act with a
  decider's rights.

So one signed step by a person stays: the _workflow publisher_ runs the
seed once. The seed does the rest. If you give the Switchboard the
publisher's key, it runs the seed itself each time it starts (see
[Let the Switchboard seed itself](#optional-let-the-switchboard-seed-itself)).

## What you need

- The Switchboard's GraphQL address, such as `https://<host>/graphql`.
- The address people open Grant Management at in Connect, such as
  `https://<connect>/d/<grants-drive-slug>`. Mail links point there.
- A checkout of this repository, with `bun install` run.
- Admin rights on the Switchboard, to grant access.

## 1. Install the package

Install or update `@powerhousedao/grant-management` on the Switchboard.
Check that the Grants piece loaded: Workflow Studio lists it among the
pieces, and the seed waits for it in any case.

## 2. Make the Grant drive

In Connect, create a drive with the **Grant Management** app. Its name and
slug are yours to choose; the app finds it by its editor (ADR 0023). Give
the team access under **Settings → Access**: Edit for people who prepare
applications, View for readers.

## 3. Make the workflow publisher

An account of its own, never an admin and never on the Grant people list.
In a folder outside the repository:

```bash
mkdir -p ~/grants-publisher && cd ~/grants-publisher
ph login                       # with the publisher's own Renown account
ph access-token --expiry 30d   # keep it out of files and chat
```

As an admin, grant the publisher's address:

| Drive                                     | Access | Why                                                        |
| ----------------------------------------- | ------ | ---------------------------------------------------------- |
| The Workflow Studio drive (if one exists) | Write  | To create and publish the workflows                        |
| Every Grant drive                         | Write  | The jobs read calls and write readings, drafts and reviews |
| The knowledge vault drive                 | Read   | The jobs cite vault notes                                  |

The jobs don't read Power BD. Funding leads move over once, by a person in
the app.

## 4. Run the seed once

From the checkout, as the publisher. The token goes through the
environment, so it stays out of your shell history:

```bash
export GRANTS_PUBLISHER_TOKEN="$(cd ~/grants-publisher && ph access-token --expiry 1d | tail -1)"
GRANTS_SMTP_HOST=<mail server> GRANTS_MAIL_FROM=<sender address> \
node scripts/seed-workflows.mjs \
  --url https://<host>/graphql \
  --keypair ~/grants-publisher/.ph/.keypair.json \
  --app-url https://<connect>/d/<grants-drive-slug>
```

The seed:

- **Finds Workflow Studio by itself.** It looks for drives whose editor is
  Workflow Studio, whatever their slug. With one, it uses it. With several,
  it uses the one that already holds Grant workflows; if none or several
  do, it stops and asks you to name one with `--drive <slug>`. With none,
  it makes **Grants workflows** (`grants-workflows`).
- **Adds to what is there.** The Grant workflows and three connections,
  **Grants**, **Grant Management documents** and **Grant Management mail**,
  sit beside the other packages' workflows. Nothing of theirs is touched.
- **Creates the workflows switched off,** so nothing runs or spends before
  step 5. Leave out the mail settings and there is no mail connection:
  Remind still marks missed applications but sends no reminder mail. Add
  them later and run the seed with `--force` to add the mail (ADR 0047).
- **Is safe to run again.** Once Grant workflows exist, it creates only a
  workflow new to this installation: one whose `since` version is newer
  than every Grant workflow's pinned Grants piece (ADR 0051), such as
  **Grants: match, when asked** and **Grants: match, when its call is set**
  on the upgrade to 0.0.9, and **Grants: match, after reading** in 0.0.10. They need a vault in Settings that the workflow
  publisher may read. A workflow offered before and then deleted comes
  back only with `--force`. Use `--force` too if the seed stops after moving
  pins but before adding new workflows. At startup only the grants subgraph
  with `GRANTS_PUBLISHER_KEY` forces. The host plugin runs without force.

## 5. Paste the key and switch on

In Workflow Studio:

1. Open the **Grants** connection and paste the key into
   **OpenRouter API key**. Check the model names.
2. Switch each Grant workflow on.

Switching on or off isn't a publish, so the jobs still run as the
publisher. Don't publish a Grant workflow from your own account: it would
then run as you.

## 6. Check in the app

Open the Grant drive. The pill in the top bar says:

| Pill                         | Meaning                                                                                                                                               |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Workflows ready**          | Every Grant workflow is set up and switched on, and the runtime runs them                                                                             |
| **Workflows need setup**     | A connection is empty, unchecked or deleted, or the latest runs of a workflow all failed                                                              |
| **Workflows stopped**        | Some aren't set up or are off, the AI service refuses the key, this server runs no workflows, a schedule stopped firing, or the publisher lost access |
| **Workflows need attention** | They run, but on an older version or plan, twice (two copies switched on), or past the month's AI limit                                               |
| **Workflows unknown**        | The server couldn't list its workflows                                                                                                                |

Click it for the reason, the workflows it names and a link to Workflow
Studio. A wrong key or an unknown model name shows only after the first AI
job tries it, as **Workflows stopped**. A model service that is down or
slow doesn't change the pill: the job tries each request three times, then
stops and says so where it was asked for (ADR 0037).

## Optional: let the Switchboard seed itself

Each workflow pins the Grants piece's exact version, so a release reaches
the workflows only when the seed runs. You can run it by hand after each
update (below), or give the Switchboard the publisher's key so it runs the
seed itself each time it starts (ADR 0048).

1. Make the value: the publisher's keypair and Renown login as one JSON
   object. From the publisher's folder:

   ```bash
   cd ~/grants-publisher
   jq -c -s '.[0] + .[1]' .ph/.keypair.json .ph/.renown.json > publisher-key.json
   chmod 600 publisher-key.json
   ```

2. In the Switchboard's settings for the package, set these. They are all
   in `powerhouse.manifest.json`:
   - `GRANTS_PUBLISHER_KEY`: the contents of `publisher-key.json`, as a
     secret.
   - `GRANTS_APP_URL`: the address of the Grant drive in Connect.
   - `GRANTS_SEED_TURN_ON`: `true` to switch on what the seed creates.
   - `GRANTS_WORKFLOWS_DRIVE`: the Workflow Studio drive's slug, if the
     Switchboard has several.
   - `GRANTS_SWITCHBOARD_URL`: only if the Switchboard isn't reachable at
     `PORT` and `BASE_PATH` on its own machine.
3. Restart the Switchboard. Its log shows lines starting
   `[grants-workflows]`, which say what the seed did.
4. Delete `publisher-key.json` once the secret is saved.

The key is the publisher's, never the Switchboard's own: the seed refuses
that one. It can do what the publisher's access allows and nothing more.
The login lasts as long as the publisher's `ph login`. When it runs out,
the log says so: run `ph login` as the publisher and save the new value.

Leave `GRANTS_PUBLISHER_KEY` empty to keep the publisher's key off the
server. Then run the seed by hand after each update.

**Publish Grant workflows only through the seed.** Publishing one from
Workflow Studio or Connect makes it run as you, and a job that runs as a
decider acts with a decider's rights. The seed checks who published each
Grant workflow last. When it wasn't the publisher, the seed publishes it
again as the publisher (ADR 0049): at the next start with
`GRANTS_PUBLISHER_KEY` set, or at the next run by hand without it. The same
run moves the platform's pieces onto the Switchboard's version after a
platform upgrade.

## After an update

**With `GRANTS_PUBLISHER_KEY` set,** publish, restart the Switchboard and
check the pill. The seed runs when the Switchboard starts.

**Without it, updating the package doesn't update the workflows.** Each
workflow pins the Grants piece's exact version, and nothing moves it for
you. A hosted Switchboard that installs the package from the registry never
runs this repository's start-up plugin, which only hosts built from its
files run (`ph vetra`, `ph run switchboard`).

So after every release, on every Switchboard that runs Grant Management
without the key:

1. **Publish** the new version (README, "Build and publish").
2. **Restart the Switchboard** so it loads the new version. It fetches the
   packages in `PH_REGISTRY_PACKAGES` when it starts. The `installPackage`
   mutation is no substitute: it loads the document models and their
   subgraphs, not the Grants piece the workflows run, and forgets them at
   the next restart.
3. **Check that it runs the new version.** The pill now says **Workflows
   need attention**: they run, but on an older version. Or ask the server:
   `{ workflowRuntime { pieceActions(packageName: "@powerhousedao/piece-grants") } }`
   answers with its `version`.
4. **Run the seed as the publisher,** from a checkout of the commit you
   released: the seed builds the plan in the checkout.

   ```bash
   export GRANTS_PUBLISHER_TOKEN="$(cd ~/grants-publisher && ph access-token --expiry 1d | tail -1)"
   node scripts/seed-workflows.mjs \
     --url https://<host>/graphql \
     --keypair ~/grants-publisher/.ph/.keypair.json \
     --app-url https://<connect>/d/<grants-drive-slug> \
     --force --turn-on
   ```

   It moves every Grant workflow onto the new version and publishes it,
   signed. It rebuilds one whose plan changed, switches off one a newer
   plan replaced (ADR 0036), and creates any workflow the release added:
   `--force` lets it create what is missing, and `--turn-on` switches on
   only what it creates. Leave `--turn-on` out to look at a new workflow
   before you switch it on. It doesn't change a connection, a key you
   pasted or another package's workflows. Its log says what it did.

5. **Check the pill** says **Workflows ready**.

The first seed run after plan fingerprints were added rebuilt every Grant
workflow once, because none carried one yet: an edit made by hand to a
step's settings was replaced then, and is again whenever a plan changes.
