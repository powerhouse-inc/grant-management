# 0034. A job's bad or late answer takes nothing away

Status: accepted
Date: 2026-12-18
Amends: [0016](0016-choices-in-the-application-model.md), [0018](0018-the-grants-piece.md)

## Context

A review of the jobs found ways a weak model answer, a guessed rule or a late run removes work people did:

- Refresh copied the call's ban onto every open application of the call, also a ban no words prove, which a reading keeps (ADR 0018). The ban then removed every model statement, edited ones too, and setting the rule back restored nothing.
- Draft turned an answer without its lists into "nothing found": the row's text was replaced by none and a person's answer to the row's question was emptied.
- Review stored an answer without findings, such as an error the service passed on, as "the review found nothing". That removed the earlier findings and a person's dismissal with its reason.
- A draft or a review that ended after a person asked again closed the newer request, so the new request never ran.
- A request open when the application closed stayed open. No job answers a closed application and no person can ask again, so Now and the morning mail reported it every day.
- Read evidence asked the model again for every event, and the runtime hands an event over again after a day.
- Find facts dropped the whole answer when one fact had the wrong shape. A refresh asked the model again about every condition it could only call not known, with nothing changed.

## Decision

- **Refresh copies only a proven ban.** It copies the call's ban when the funder's words prove it (the rule has a source) or a person set it. A guessed ban still stops every model, because `askModel` reads the call's own rule, and the coded check blocks the final package while AI text is left.
- **A ban keeps what a person edited.** `applyBan` removes a model's statement that no person edited, its question, its judgements and its findings, as before. A model's statement a person edited stays: it holds the person's words now. It stays marked as the model's, so the check `ai.banned-text` blocks the final package while the funder bans AI, and the person decides what to keep. A statement a person only confirmed is still the model's words, so it goes and its row reopens. That happens only on a ban the funder's words prove, a person sets, or a decider leaves.
- **Draft needs the lists.** An answer without `statements` is BAD_ANSWER, and the row stays as it was. A draft that brings no text and no file never replaces a row's text or files. It doesn't ask "nothing found" of a row that holds a person's answer either. A question of the model's own still goes to such a row. `draftRow` keeps a person's earlier answer when it sets a new question, until the person answers again.
- **Review needs the findings list.** An answer without it stops the review with a reason, and the earlier findings and dismissals stay. A model's finding gets a stable id from its row, its subject and its words, ignoring spaces, capitals and stops. `recordReview` keeps a person's dismissal, with its reason, when a finding returns under the same id, as `recordChecks` does for coded findings.
- **A job ends only the request it answers.** `finishDraft`, `finishRefresh` and `recordReview` take an optional `askedAt`, as `finishReview` does. A request made since the run started stays open for the next run. A review that lands late is still stored, as the latest review there is. An operation stored without `askedAt` ends any open request, as before.
- **Closing ends every request.** A no-go, a missed deadline, a withdrawal and a result clear the refresh, draft and review requests. Now reports a late request only while its application is open.
- **Read evidence reads each file once.** `proposeDetails` takes an optional `readFrom`, the ref of the file the job read, and Grant Evidence keeps it as `detailsReadFrom`. The job skips a file whose current ref it read already (`READ_ALREADY`). It writes the facts first and the details with the ref last, so a failed write lets the next attempt read again. A run that stopped records nothing.
- **One bad item is dropped, not the answer.** Find facts and Read evidence drop a fact, or a detail, in the wrong shape and keep the rest.
- **A refresh doesn't ask twice about the same thing.** A model's judgement id names the condition and a fingerprint of what the model was asked on: the call's version, and the facts, files (with their refs) and notes sent. A refresh doesn't ask again about a condition a model called not known under the same id. A new fact, file, note or call version asks again.

## Consequences

- An application whose call holds only a guessed ban keeps its rule. Drafting, review and judging still stop there, and Now shows a blocking finding where AI text is left. When a person sets the call's rule to banned, the next refresh copies it.
- Text that a guessed ban already removed before this change isn't restored. A decider's "allowed" on such an application now lasts.
- A row that holds a person's answer and nothing else, and for which the model finds nothing, stays as it is. The person writes it or asks again.
- Stored operations replay through the changed reducers. A document whose request was open when it closed, whose ban met an edited statement, or whose new question met an answer, reads differently after replay. Each is the intended correction. One case can lose later work: if history holds a proven ban, a person's edit to a statement before it, AI allowed again and the row drafted anew, replay keeps the edited statement, so the new draft is refused and later operations on its statements fail. It needs all four steps, in that order.
- A vault note changed under the same id doesn't count as new material for the not-known judgements. A person can judge the condition by hand.
