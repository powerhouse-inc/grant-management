# 0036. A workflow keeps going, and the top bar says when it can't

Status: accepted
Date: 2026-12-18

## Context

One source that couldn't be read failed the whole morning run, so suggest, results and clean up didn't run that day. A mail that couldn't be sent failed Remind's run the same way. The top bar read only the workflow documents. It said "ready" while the workflow runtime was off, a schedule had stopped firing, the publisher had lost access, or every run had failed. The seed made the morning workflow but deleted the old ones only after morning ran. Until then, every job ran twice. The seed moved workflows onto a new piece version but never applied a changed plan. It also moved them onto a version that might lack one of their jobs. `workflows:update` wrote unsigned to any address, so on a shared server the Switchboard became the signer and the workflows lost their access.

## Decision

- **A failed step inside a loop is noted, and the loop goes on.** A failed `source` takes its error edge to a `core` `assert` step that always passes. It records which source failed and why. The loop's own error edge and a failed `sources` lead on to the later jobs. `send` tries three times (30 s, then up to 120 s) and is then noted the same way.
- **Each workflow carries its plan's fingerprint** in the variable `grantsPlan`. The fingerprint is a hash of the trigger kind, the steps, their config and retry, the edges and the policy. Names, texts, versions, connections and the schedule's hour don't count. When it differs, the seed rebuilds the draft. It keeps the trigger id, the hour, the connections that still exist and the status. It publishes, signed, only when every action of the draft applied. Otherwise it reverts the draft to the published one.
- **Nothing is moved onto a version that lacks a job.** Before it rebuilds, repins or creates a workflow, the seed checks the server's `pieceActions`. If a job is missing, it holds that workflow and logs which jobs are missing.
- **The old schedule workflows are switched off, signed, once morning is switched on.** The seed creates morning switched on when one of the old ones was on, even where it creates workflows switched off, because it takes over jobs an admin had switched on. While morning is off, the old ones keep doing the work. They aren't deleted, so their runs stay.
- **The jobs summary reads the runtime once per caller per half minute.** It runs one query as the caller: trigger states, access denial and the last three runs of each switched-on Grants workflow. A missing runtime subgraph means `OFF`. A caller who may not read the workflows learns nothing more. From the documents it adds deleted connections, two switched-on workflows that run the same job on the same start, and outdated plans.
- **The pill turns red** when the runtime is off, a schedule is in error or access is lost. It turns amber (setup) for a deleted connection or when the last runs all failed. It shows "outdated" when only the plan or version is out of date.
- **Unsigned writes go only to this machine.** The address must be loopback; anywhere else the seed refuses, and `workflows:update --keypair` signs as the publisher. When the local Switchboard checks permissions (or doesn't say), the seed writes and logs a warning: the workflows run as the Switchboard's identity, which on a person's own machine is usually that person's key. Refusing there left no way to update a local stack with sign-in on, because the seed also refuses a publisher key that is the Switchboard's own.
- **The seed checks a connection again** until a check passes. It also checks the Grants one when its key changed after its last check. The top bar only reads.

## Consequences

- A noted failure leaves the run `SUCCEEDED`. A mail server that refuses every mail shows in the run's steps, not as failing runs, and the pill stays green. The loop's rows aren't in `runs`, so the summary can't count them cheaply.
- The first seed run after this change rebuilds and republishes every installed Grants workflow once, because none has a fingerprint yet.
- Remind records the day before the mails go (ADR 0035), so a mail that fails all three tries isn't sent again that day.
- An app newer than its server asks Now for `runtime` and `problems`, which the older server refuses. The app then asks again without them and treats the runtime as unknown, so the Now screen still shows.
