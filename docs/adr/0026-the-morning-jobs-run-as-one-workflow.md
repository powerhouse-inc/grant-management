# 0026. The morning jobs run as one workflow, and one run reads a call

Status: accepted
Date: 2026-12-18

## Context

The seed made 13 workflows, one per job and trigger. Two problems showed up in a local walk-through.

- Four schedule workflows (watch at 06:00, suggest at 07:00, results at 08:00, clean up at 09:00) ran jobs that depend on each other, kept apart only by the clock. Workflow Studio showed thirteen unrelated lists of runs.
- Adding a call by file starts two workflows: **read call, when asked** (REQUEST_READING) and **read call, when a file arrives** (SET_FILE_COPY). Both saw an open request and ready files, so both asked the model. Dates were stored twice, and the run that failed marked the other run's good reading as failed.

The knowledge vault's pipeline, which was the model for this change, uses two workflows. Each has one trigger and one chain of steps. The runtime gives each workflow one trigger. Concurrency is limited per workflow, never per document, and deduplication works per operation. So merging the two reading workflows would not stop the race. With QUEUE it would also make every call wait behind every other.

## Decision

**One morning workflow.** "Grants: morning" runs at 07:00 Central European time. It reads each source, fetches the files of calls with an open application again, ranks calls and suggests applications, compares results, and deletes the personal files that are due. Each job's `error` edge leads to the next job, so a failed job is reported and the rest still run. **Grants: remind** stays on its own at 08:30. Its mail should arrive at a fixed hour, and it is the one workflow that needs the optional mail piece. If that piece were in the chain, a missing mail piece would hold up the whole morning. There are now 10 workflows instead of 13.

**The seed removes what the morning workflow replaced.** The old watch, suggest, results and clean-up workflows are found by name, or after a rename by being a schedule that runs only their jobs. They are deleted only once a switched-on morning workflow exists, so nothing stops running in between (`retiredWorkflows`). Locally, `bun run workflows:update` applies the plan with your bearer token: it repins, creates what is missing and removes what was replaced. It replaces `workflows:repin`.

**One run reads a request.** Before it asks a model, the reading job claims the open request with `startReading({ askedAt, run })`. The run id is the workflow run's own, so a retried step may claim again. A second run is refused (ReadingTaken) and ends as ALREADY_READING without asking the model. A claim on a request that was answered or replaced is refused (NotAsked). Recording or failing the reading ends the claim on that request. A claim on a newer request stays.

**A late result never overwrites an earlier answer.** `failReading` for a request that is no longer open changes nothing. `setCallDate` doesn't add a date equal to one the call already holds. These guard against runs made before the claim existed, and against any other overlap.

## Consequences

- Run history for the morning lives in one run with a step per job. The reminder mail comes at 08:30 as before. The other jobs run from 07:00 instead of being spread from 06:00 to 09:00.
- The two read-call workflows and the two refresh workflows stay. Each pair needs two triggers.
- A server upgraded from the 13-workflow layout keeps its old workflows until the seed runs with `--force` or the publisher creates the morning workflow. Now's "Grant jobs aren't set up" notice names it in the meantime.
