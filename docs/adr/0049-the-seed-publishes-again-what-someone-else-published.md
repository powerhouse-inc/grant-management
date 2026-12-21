# 0049. The seed publishes again what someone else published

Status: accepted
Date: 2026-12-21

## Context

A run acts as whoever signed the workflow's latest publish. The Grant reducers tell a job from a person by who signed (ADR 0005), so the publisher must be neither the Switchboard nor anyone who decides (`docs/workflows-on-a-shared-switchboard.md`).

Workflow Studio and Connect let anyone with access publish a workflow. An admin who updates the Grant workflows there after a platform upgrade, and who is also a decider, makes every job act with a decider's rights. The seed didn't notice. It moved a workflow only when a grants step pinned an older version, and once the admin had updated them, every version was current.

The seed also moved only grants steps. After a platform upgrade, steps and triggers of the platform's own pieces, `piece-core` and `piece-reactor`, kept naming the old platform version.

## Decision

When the seed runs signed, it asks the Switchboard who signed each Grant workflow's latest publish, reading only the `PUBLISH_WORKFLOW` operations. When anyone other than the publisher signed it, or nobody did, the seed publishes the workflow again as the publisher. It logs which workflows it published again and says to publish Grant workflows only through the seed.

The seed now moves every block of a piece the server holds onto the server's version: the grants piece, `piece-core`, `piece-reactor` and the mail piece, steps and trigger alike. A trigger is set again whole, with its connections, config and property settings as they were.

The seed leaves a workflow alone when it can't learn who published it: a workflow never published, a Switchboard that doesn't answer, an unsigned local seed.

The seed asks for the workflow runtime for up to a minute before it takes workflows to be off. On Powerhouse 6.3.0 the runtime adds its GraphQL just after the package's own, so the seed a start runs could ask first, conclude that the Switchboard runs no workflows, and do nothing until the next start.

## Consequences

- With `GRANTS_PUBLISHER_KEY` set (ADR 0048), a Grant workflow someone published by hand runs as that person only until the next start. Without the key, the next signed seed by hand puts it right.
- Publishing a Grant workflow by hand is still possible and still wrong. The log says so, and the guide says to leave publishing to the seed.
- Every signed start reads one short list of operations per Grant workflow.
- After a platform upgrade, the platform pieces' blocks move with the next start, as the grants piece's do after a release.
