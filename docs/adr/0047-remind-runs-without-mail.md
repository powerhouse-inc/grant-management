# 0047. Remind runs without mail

Status: accepted
Date: 2026-12-18

## Context

Remind does two jobs each morning: it marks applications whose deadline passed as missed, and it mails each company drive what needs a person. The mail goes through the SMTP piece and its connection. A signed seed with no mail server made no mail connection, so it skipped Remind altogether. Missed deadlines were then never marked, and Now said "Grant jobs aren't set up" on a server where every other job worked.

## Decision

Remind's plan names its mail steps (`mailSteps`: the loop over the outbox, the send and its failure note). While the server has no mail connection, the seed builds Remind without them (`withoutMail`): the schedule and the Remind step, which marks missed applications and prepares the outbox that nothing sends. Its description in Workflow Studio says it sends no mail.

Both builds count as current. A workflow is out of date when its fingerprint matches neither the plan's nor the plan's without mail (`planFingerprints`). The check for missing workflows compares the start and the grants jobs only, so it never depended on the mail steps.

A seed run that finds a mail connection rebuilds a Remind without mail on the full plan, signed and published like any rebuild (ADR 0036). One that finds none rebuilds a full Remind without its mail, so it doesn't fail on a connection that is gone.

## Consequences

- A server with no mail server runs every Grant job, and missed deadlines are marked.
- Nobody is mailed until an admin sets `GRANTS_SMTP_HOST` and a sender and runs the seed with `--force`, which makes the mail connection; the same run adds Remind's mail steps.
- Remind still records the day it prepared a drive's mail, so on the day the mail is added, that drive's mail waits until the next morning.
