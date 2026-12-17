# 0016. Choices in the Application model where the specification is silent

Status: accepted
Date: 2026-12-17

## Context

The specification gives the Application model's state, its operations, how an application moves and the rules its reducers keep. Building it showed places where it says nothing. Its open points went to the product owner, who took the recommended option on each. This record now states every choice as decided.

## Decision

**AI**

- A model may judge a condition under every AI rule except banned, as the specification says. Drafting and review need allowed or must-disclose.
- A ban removes every statement a model wrote, edited ones too, a model's judgements and findings, the list of what the reviewer wasn't shown, and a row's question. The person's answer stays. Those rows reopen, except rows that aren't needed.
- "Before submission" means no submission is recorded. Undoing a submission under a ban removes AI text again.
- While answering, a ban covers the rows of open requests. So recording a request under a ban removes AI text from the rows it names, and so does correcting a request to name other rows.
- Undoing a result under a ban removes AI text from the rows of a request that is open again. Why: a ban set after the decision removed nothing, because nothing could change then. Without this, those rows would open with a model's text under a ban.
- A job that sets the ban does reopen confirmed rows. This is the second exception to "a person's work wins", beside a changed call.

- `finishReview` records a plain-language stop reason only for the matching open request through `askedAt`, ignores late stops for newer requests, and keeps earlier findings. A retry or a successful review clears the stop reason.
- Coded finding ids stay stable across Refresh and the screen using check, row and text fingerprint, with counters for duplicate ids, so dismissals stick and no fault is lost.

**Rows**

- A row that isn't needed leaves that state only by being reopened, by a change of applicant or by a changed call.
- A draft adds evidence to a row and never removes any, because the state doesn't say who attached it.
- Writing in a confirmed row un-confirms it.
- Removing an extra item deletes its row. This is the one place a row is deleted: an orphan row could never be told from a call's row.
- A lead's item can be set and removed while preparing. A funder's item only after submission.
- Assigning a row doesn't make the checks stale.

**Changed calls and deadlines**

- A changed call is matched while considering and preparing, and after a no-go, so a no-go turned into a go is decided on the call as it is now. A missed application keeps the deadline it missed until a person gives a later one.
- **Reopening a missed application empties its go or no-go and the reason it was missed.** It is considered again, so a go made before the missed deadline no longer stands: a decider decides again, and a second miss asks why again. Why not keep them in the state: the model has no list of earlier decisions, and the document's history of operations already keeps the earlier `decide` and `explainMissed` with who signed them and when. Keeping the old go let the screens show "Decided go" while the application was being considered and hid the overdue decision on Now.
- A condition that is gone loses its judgement, like a changed one.
- A decide-by date after the deadline is refused.

**Packages and submission**

- **Recording a submission needs a package built to submit.** Any other package is refused with `WrongPackagePurpose`. Why: only that package has passed the checks, with no open blocker and every mandatory row confirmed. Accepting a review package let a person record as sent something that was never checked.
- **Recording an answer to a request needs a package built to answer the funder,** for the same reason: only that package needs the request's rows confirmed.
- **A package to submit can be built while preparing, and for a missed application.** It needs current checks, no open blocker and every mandatory row confirmed or not needed. Why the missed application: someone may have submitted in time and recorded it late. Since the record now needs a package to submit, a missed application must be able to get one. Its rows can't change, so the package holds what stood at the deadline.
- **A submission can't be undone once any request exists, even an answered one.** A request proves the funder has the submission. This traps nobody: a request recorded by mistake can be removed first, and then the submission can be undone.

**After submission**

- **A person can correct a request that isn't answered yet** with `correctRequest`: when it came, when it is due and in which time zone, its text, its letter and the rows that answer it. A field left out is unchanged, and a null letter empties it. The corrected request must still name at least one row that exists, and can't be due before it came.
- **A person can remove a request that isn't answered yet** with `removeRequest`. Why both: a correction keeps the request and the work in its rows, and a removal is for a request that never was.
- **An answered request can be neither corrected nor removed.** Both are refused with `RequestAnswered`. Its answer went to the funder and is part of the record.
- **Removing the last open request returns an answering application to submitted,** as answering the last one does. A decided or withdrawn application keeps its stage. Correcting a request never changes the stage.
- **Both work in any stage,** as recording an answer does, because a wrong request can be noticed after the decision.
- Once a person has rejected a proposed result, no further result is proposed for that application.

**Checks**

- New coded checks replace all earlier coded findings. A finding that doesn't block keeps a person's dismissal when it returns under the same id, so jobs use stable finding ids.

**People**

- Two entries with the same address count once, the first.

## Consequences

- Every operation that only a person or a decider may run is tested in every stage: unsigned, signed by the server, and signed by someone not on the list. `correctRequest` and `removeRequest` are among them.
- A row that a request no longer names, or whose request was removed, can't change any more and isn't put back as it was. The submitted package stays the record of what was sent. So confirm a row before taking it out of a request.
- A missed application that was never ready, with a mandatory row unconfirmed, can't get a package to submit, so a submission made outside the app can't be recorded for it.
- A person who submitted with only a review package built must build the package to submit before recording the submission. The screen builds it with the checks in one step.
