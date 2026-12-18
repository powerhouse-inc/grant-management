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
seed once. The seed does the rest.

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

From the checkout, as the publisher:

```bash
GRANTS_SMTP_HOST=<mail server> GRANTS_MAIL_FROM=<sender address> \
node scripts/seed-workflows.mjs \
  --url https://<host>/graphql \
  --token "<the publisher's access token>" \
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
- **Is safe to run again.** Once Grant workflows exist it creates nothing
  more, unless you pass `--force`.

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

## After an update

Each workflow pins the Grants piece's exact version. After you install a
new version, run the seed again as the publisher: it moves the workflows
onto the new version and publishes them, signed. It also rebuilds and
publishes a workflow built from an older plan, and switches off one a newer
plan replaced (ADR 0036). Until then the pill says **Workflows need
attention**. The first seed run after this change rebuilds every Grant
workflow once, because none carries a plan fingerprint yet: an edit made by
hand to a step's settings is replaced then.
