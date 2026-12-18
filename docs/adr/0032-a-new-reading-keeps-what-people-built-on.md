# 0032. A new reading keeps what people built on, and a reading never stays open

Status: accepted
Date: 2026-12-18
Amends: [0015](0015-choices-in-the-call-model.md) (any difference is a change), [0026](0026-the-morning-jobs-run-as-one-workflow.md) (the claim), [0030](0030-a-long-call-is-read-in-parts.md) (merging and failing)

## Context

Reviews of Read call found it damaging stored work:

- A thin re-reading marked every held item it lacked as gone, and any reworded item as changed. The application refresh then dropped that condition's judgements, a person's too, and reopened confirmed rows. A part cut short, the monthly limit part-way, a file now without text, a shorter list or new wording each did it. Dates went the same way: one of three cut-offs given, the other two removed.
- A throw after the claim (a lowest amount above the held highest, a day such as 30 February) left the claim and the request open for good. Steps no longer retry (ADR 0037), and a server restart ends a run without releasing its claim.
- A late run recorded over a newer run's reading.
- An uploaded file counted as arrived before it had pages, so it was never read.
- One sloppy detail failed the whole details answer, and a failed re-reading turned a good reading into FAILED.
- A ban no words prove, from one part, beat another part's proven rule.

## Decision

- **Held items stay unless the funder dropped them.** Before recording, the job brings each list up against the call. A held item the reading lacks is sent again as held, unless its file was read whole this time and its words are on none of its pages (any page: page numbers move when a file is split again). An item under a held number whose held words are still on their page stays as held when the reading quotes the same words or gives the same text, compared as quotes are and in lower case. A model numbers a call's items its own way from one reading to the next ("1" where the last reading said "6.1.1"), so an item the reading gives under a number the call doesn't hold, quoting the same words in the same file as a held item under a number the reading doesn't use, is that held item, and stays under its number. A held item whose words another item of the list quotes is the same item twice, and goes. The run reports `keptHeld`.
- **Dates the same way.** `planDates` takes `mayGo`: a reading moves or removes a held date only when its file was read whole by the details pass and its words are gone; a date without words only when every file was read whole. A kind of date the reading gives none of keeps its dates (`silentKeeps`). Watch is unchanged: the portal's list is whole, so a kind it no longer lists has gone.
- **Rates by company size the same way.** A held rate for a size the reading doesn't give is sent again while its words are on a page of its file, or while that file wasn't loaded. A failed attempt sends the rates and disagreements that go with the details it already stored.
- **One writer.** `recordReading` and `failReading` take an optional `run`; given, they change nothing unless that run holds the claim. The job reads the call again after the details pass and before recording, and stops as `TAKEN_OVER` when its claim is gone, writing nothing more.
- **Never stuck.** `startReading` takes an optional `at`, kept on the claim. A run that gives `at` may take a claim `CLAIM_LASTS_SECONDS` (3600, the step limit of Read call) old; a claim without a time ages from its request. Anything thrown after the claim ends with `failReading` (`JOB_FAILED`, the claim released), then the step fails so its run says why. An amount that would cross the held one and a day the calendar lacks are left out; a refused write of details or dates is skipped and listed in `refused`. A fetch an hour old no longer holds a reading (ADR 0015). A copy a person uploaded waits for its pages.
- **A failed attempt doesn't hide a good reading.** With `run`, `failReading` on a read call keeps it READ, its items and what it left out, and puts the attempt's reason in `readingProblem`. The Call screen shows an amber notice in the reading step. Details are checked one by one: only the rule on AI must be there.
- **A reading our side stopped is asked again.** The spending limit, a refused model account and a model service that stayed down (`MODEL_FAILED`, ADR 0037) are `tryAgain`. A call not read goes back to not read. On a read call the request stays open and only the claim ends, so the new text is still to read. Suggest asks again, before any new reading, for every request no run has answered in `CLAIM_LASTS_SECONDS` plus an hour, unless a run claimed it within the last hour.
- **A guessed ban loses to proof.** Merging parts, a proven rule wins, the strictest first; a ban no part proves stands only when no part proves any rule. ADR 0038 keeps such a ban from replacing a person's rule.

For the notice we compared an amber callout in the reading step (chosen: beside the reading it qualifies, like the other reading notices), a line under the reading badge (too easy to miss), and a toast (gone before the person reads the call).

## Consequences

- No new model version: `at`, `run` and the claim's `at` are optional, and an operation without them applies as before.
- An item truly dropped, whose words still appear elsewhere in its file, stays until a person marks it gone. A better model's change to an unchanged item's details lands only when the funder's words change, or by a person's correction.
- `CLAIM_LASTS_SECONDS` must not be shorter than Read call's step limit.
- An upload the files processor never reports holds readings of that call, because the file has no time to age from.
- A model service that stays down for days has Suggest ask each morning, and each attempt costs only the requests that got no answer. Nothing turns red: the call shows the attempt's reason, and Now lists the request as late.
