# 0037. A model request tries again; a job does not

Status: accepted
Date: 2026-12-18

## Context

Every job's step had ten minutes and three attempts. A job that asks a model can ask many times: a long call is read in up to six parts, twice. The request to the model service had no time limit of its own, and every status but 401, 402, 403 and 404 threw. So a rate limit, a server error, a slow answer or a broken body ended the whole job, and the workflow ran it again from the start. Each attempt paid again for every ask before the failure. A reading that took most of its ten minutes could never finish, and its claim made the next attempt stop anyway. OpenRouter answers a model name it doesn't know with 400, not 404, so that problem was tried three times and never shown.

## Decision

- **The adapter tries again, for one request.** Each request has three minutes. A lost connection, no answer in time, 408, 409, 425, 429, a 5xx or a broken answer is sent again, up to three times, after 2 s and then 10 s, or after the wait the service asks for (Retry-After), never longer than 30 s.
- **When the service stays down, the job stops; it doesn't throw.** The adapter throws `ModelFailed`, and `askModel` returns the stop `MODEL_FAILED`. A reading stops asking further parts and keeps what it read. A reading with no items fails with `MODEL_FAILED`, which the Call screen and Now explain. Draft stops at the first row. Review records why. Suggest asks for no more readings that run. The settings record nothing: the key and the account are fine.
- **A request the service refuses as it was** (400, 413, 422 for anything but the model name) isn't sent again. It counts as a bad answer (`BAD_ANSWER`): that one request gave nothing, and a reading goes on to its next part, which may be shorter. A reading that gets nothing from any part fails and says so.
- **An unknown model name is a refusal.** A 400 whose body names the model as not valid or not found counts as `MODEL_NOT_FOUND`, like 404. The settings record it and the workflow status turns red.
- **A job that asks a model runs once.** Its action has `maxAttempts: 1` and a step limit as long as the job can take: read call, draft and suggest 3600 s; review and refresh 1800 s; find facts, read evidence and watch a source 900 s. Jobs that ask no model keep ten minutes and three attempts.
- The service's body never goes into an error: it may repeat what was sent.

## Consequences

- A rate limit or a short outage no longer costs a job, and never costs three.
- A job that throws for any other reason fails once, and the run says why in Workflow Studio. Its claim and requests must still be released: the jobs end every failure they can foresee with a recorded reason (ADRs 0032, 0034).
- A request can take up to about ten minutes in the worst case (three tries of three minutes), which the step limits allow for.
- A provider may bill a request it was still answering when the adapter gave up on it after three minutes, or one whose answer arrived broken. Only the answer that is used is costed, so in those rare cases the month's spending counts low.
