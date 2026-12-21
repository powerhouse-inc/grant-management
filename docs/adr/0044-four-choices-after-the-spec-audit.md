# 0044. Four choices after the spec audit

Status: accepted
Date: 2026-12-18

## Context

An audit of the spec and the owner's feedback left four questions open. The owner's developer asked for each to be settled.

## Decision

1. **One call for each model request.** Suggest and Translate ask about one call at a time. Before, up to twenty calls shared a request, and a call's own words could sway what the model said about the others: a planted line made the model call a Slovenian call English, so it lost its translation. A request now holds the company and one call, so a call can only speak for itself (FR-37). It costs more tokens, because the company's text is sent again with each call. The run's time limit and the cap of 40 refined calls a company still hold, and what is left waits a day.
2. **The provider's cost counts.** A model request costs the higher of what its prices give and what the provider says it cost. OpenRouter, the seed's default, is asked to tell the cost, so the monthly limit holds without prices. Its figure is in US dollars and is counted as euros, which reaches the limit early, not late. Another provider tells nothing, so it needs its prices, or nothing counts. SETUP and `.env.example` say so.
3. **The chat stays outside the monthly limit and the AI log.** The chat runs on the person's own key or a local model (ADR 0020, 0021), not on the jobs' key that the limit protects. It can't write AI text into an application: rows, answers, the brief and budget lines are the person's words, and a draft goes through the Draft job, which logs it. So the log still shows every AI text a funder will see (FR-25).
4. **Suggestions aren't locked behind the main test.** The test against 508 past applications needs the owner's data, and no runner exists yet. Suggestions start off and only a decider can turn them on (superseded by ADR 0046: they now start on). Settings says they are on trial and haven't passed the test.

## Consequences

- Ranking a company's calls takes up to 40 requests a run instead of two.
- A provider other than OpenRouter without prices leaves the limit open.
- Building the test runner, and then locking the switch on its result, is left for later.

## Ranking in 0.0.10

Suggest stores each fit before asking about another call. It starts no new ranking after 45 minutes of the 60-minute step, leaving ten minutes for one request with retries and five for the remaining work. A malformed answer leaves a coded fit eligible for refinement on another run. Older fits with unknown refinement status keep their previous refresh rules. A spending stop applies to that drive only.
