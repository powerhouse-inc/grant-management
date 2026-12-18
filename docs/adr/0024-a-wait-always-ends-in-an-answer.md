# 0024. A wait always ends in an answer

Status: accepted
Date: 2026-12-18

## Context

Walking the first-run flow, a person added a call by link and the reading never came back. The Call screen said "The call is being read" with no end, Now said nothing needed them, and **Confirm reading** stayed disabled behind the wait. Three causes stacked up:

- The Grants connection held the seed's placeholder model key. Every model call answered 401; the job retried three times, failed, and left the request open.
- The local workflows had been published when the package was 0.0.1. A step pins an exact piece version, so after the bump to 0.0.2 the server fetched the published 0.0.1 piece from the registry and ran it. Rebuilding the project changed nothing the jobs ran.
- Nothing on the screens told a running request from a stuck one.

## Decision

**A refused model stops the job at once and says why.** The model adapter turns 401 and 403 into KEY_REFUSED, 402 into NO_CREDIT and 404 into MODEL_NOT_FOUND (`ModelRefused`). `askModel` stops with MODEL_REFUSED instead of throwing, so the workflow doesn't retry what can't change, and the job closes its request: a reading goes back to Not read. The job records the reason once in Grant Settings (`reportModelProblem`) and clears it after the next answer (`clearModelProblem`). Both are job operations the chat may not run. Other failures still throw, so the workflow retries them.

**Now says what stops the jobs, above everything else.** It shows three notices that lead to Settings:

- **AI jobs can't run** (red): read from `modelProblem`.
- **Grant jobs aren't set up** (red): the planned workflows the server has no switched-on copy of.
- **Grant jobs run an older version** (amber): switched-on workflows whose published grants steps pin another version than the server's own package.

The server reads the workflows once every 30 seconds at most. A server that can't list them reports nothing.

**A request notice always offers a way on.** For each request it says:

- within five minutes: how long that work usually takes, and that Now will say when it's done;
- after five minutes: that it is taking longer, with **Try again** and, for a reading, **Enter details by hand**;
- after an hour: that it didn't finish;
- when Now knows the server can't run that kind of request (its workflow is missing, or the model refused): that it can't run, why, and who fixes it.

Only a request within its usual time disables **Confirm reading**. A reading asked for before a person confirmed the call by hand is no longer shown.

**The seed moves old workflows onto the server's piece.** At start, and when run by hand, the seed updates every grants step that pins another version (`UPDATE_STEP`) and publishes the workflow again. It signs as the publisher, as for creating, so with sign-in on and no publisher it does nothing, and Now keeps showing the amber notice. On a developer's own machine, `bun run workflows:update` (ADR 0026) does the same with the developer's bearer token, signed by the Switchboard. Publishing a new version to the registry would not help: the old pinned version is still there, and an exact match wins over the local build.

## Consequences

- The first-run problem in the feedback (a reading that can't start shows nothing) now shows within one Now refresh after the first refused call.
- Publishing again publishes any other draft change in that workflow too.
- On a server that installs a new version, the jobs keep running the old piece until the publisher's seed runs. The amber notice on Now makes that visible.
- Why not a new model version: `modelProblem` is optional and both operations are new, so older settings documents read as having no problem.
