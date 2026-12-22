# Grant Management

Grant Management takes a company from "which grant?" to an application ready to submit. It watches for calls, shows whether the company can win one, builds the application one required item at a time, and checks it the way the funder will. A person decides, answers what only they know, and submits. The context ends when the funder's decision is recorded.

## Language

### People and who acts

**Person**:
Someone listed in the settings of a company drive, with a name and usually an address and an email.
_Avoid_: User, member, account

**Decider**:
A person who may decide: go or no-go, the AI rule, who is on the list, recording a submission and a result.
_Avoid_: Admin, owner, approver

**Signer**:
Someone who may sign documents for a company, such as its director. A signer is a name on the company, not a person on the list, and never the signer of an action.
_Avoid_: Signatory, decider

**Job**:
Work the server does without a person: watching sources, reading calls, drafting, reviewing, reminding. The server signs what a job writes, so a job's address is never on a people list.
_Avoid_: Agent, bot, automation

**Signature**:
Who signed an action. The app learns who did something from the signature, never from what the action says.

### Companies and proof

**Company**:
A legal entity we might apply as. Each has its own facts, awards and signers.
_Avoid_: Organization, applicant (until it applies), entity

**Fact**:
One value about a company, such as its size or the day it was registered, with the source it came from.

**Confirmed**:
A person agreed with it. A confirmed fact, a confirmed brief and a confirmed row look different from unconfirmed ones on every screen.
_Avoid_: Approved, verified, validated

**Source** (of a value):
Where a value came from: an evidence file, a vault note, a call, a web page or a person, with the page and the exact words when there are any.
_Avoid_: Reference, citation (as a noun for the record)

**Profile**:
Short lines on what a company builds, has done and plans, each with the vault note it rests on. A job proposes it and a decider confirms it. Calls are ranked with it.
_Avoid_: Description, about, summary

**Evidence**:
One file kept as proof, such as a register extract or a certificate, with its issue and expiry dates.
_Avoid_: Attachment, document (alone), upload

**Confidential**:
A file no AI model may read. Every file starts confidential.

**Personal file**:
A file about a person, such as a CV or an employment form. It is always confidential, and it is deleted when its keeping period ends.

**Award**:
A grant a company has received. A past award can rule a call out.
_Avoid_: Win, funding

**Knowledge vault**:
The team's shared notes. The jobs read it, and add to it only a write-back a person approved. AI reads it with the reader's own access, except what is kept from models.

**Write-back**:
What a decided application gives back to the vault as one source, once a person approves it: confirmed answers, the confirmed brief, the decision and the lessons, never files, the budget or anything private. Its title says how the application fared.
_Avoid_: Export, sync

**Kept from models**:
A document or a text that AI must not read, even in the vault.

### Calls

**Source** (of calls):
A place we watch for calls or for lists of winners, such as a funder's portal or web page.
_Avoid_: Feed, provider

**Call**:
A funder's invitation to apply, with its dates, files, conditions, requirements and criteria.
_Avoid_: Grant (for the invitation), opportunity, tender, programme

**Programme**:
The series a call belongs to. A reopened call is recognised by its programme.

**Funder**:
The body that publishes a call and decides on applications.

**Cascade call**:
A call an EU-funded project runs with money it got for that, listed on the EU portal as cascade funding. Its funder is the project, and its programme the EU topic the project was funded under.
_Avoid_: Competitive call, open call (for the kind)

**Reading**:
Turning a call's files into numbered conditions, requirements and criteria, each with its page and exact words.
_Avoid_: Parsing, extraction, analysis

**Condition**:
Something the applicant must be or have, such as "registered after 1 January 2025".
_Avoid_: Eligibility rule, criterion

**Requirement**:
Something the applicant must send: an answer, a document, a declaration or a budget.
_Avoid_: Deliverable, item (alone), condition

**Criterion**:
Something the funder scores, with its points.
_Avoid_: Condition, requirement

**Point**:
What a call says about what the funder wants, outside its numbered items: an aim, what it pays for, what it doesn't, how it decides, who it funded before or a technology it names.
_Avoid_: Insight, highlight, condition

**Quote**:
The exact words of a call that an item rests on, with their page. An item whose words aren't on that page is rejected.

**Cut-off**:
A deadline of a call. A call can have several, and an application aims for one.
_Avoid_: Due date (for a call)

**Rolling**:
A call open all year, with no deadline.

**Funding rate**:
The share of eligible costs the funder pays, as a percentage. A call gives one rate for everyone, or a **rate by size**: the most it pays a micro, small, medium-sized or large company. A rate by size is a maximum, so the screens say "up to"; the company's size fact picks the one that holds.
_Avoid_: Aid intensity, co-financing rate

**AI rule**:
What the funder says about AI in an application: banned, must be disclosed, allowed, or not stated. From strictest: banned, not stated, must be disclosed, allowed.

**Fit**:
Whether a call suits a company, with a reason. Its score only orders suggestions and is never shown.
_Avoid_: Match score, chance, probability

**Match**:
Whether the company and a grant suit each other, as the vault and the company's facts show: its technology can deliver what the grant wants, the funder, the people it serves and the company all gain, and no condition stands in the way. The money is a gain for the company when it pays for work on a product or plan of ours; a grant that pays nothing is no match. The verdict is match, no match, or **not sure yet** when nothing speaks against it and something is unproven. Code derives it from answers a model gives with quotes. It is the only evaluation of an application. A condition that is only a step or a promise, such as creating an account, is something to do and never decides the match. The verdict carries no score, percentage or chance of winning.
_Avoid_: Fit score, probability, go or no-go

**Ruled out**:
A call we can't apply to, with the reason: a condition we fail, another call in the same group, or a past award.

**Past award**:
Who won this or a similar call before, for what and how much.

### Applications

**Application**:
Our work on one call, for one company, in one role, from considering it to the funder's decision.
_Avoid_: Proposal, submission (for the whole thing), bid

**Role**:
How we apply: alone, as the lead of a group, or as a partner in someone else's application.

**Lead**:
The group member who submits. When we are a partner, our rows come from what the lead asks for, and we hand our part to the lead.

**Suggestion**:
An application a job created for a call that fits. At most five wait at once.
_Avoid_: Recommendation, match

**Standing**:
How the package stands on one criterion at a review: strong, weak or missing. Never a score.
_Avoid_: Rating, grade, points

**Judgement**:
Whether a company meets one condition: met, not met, not known, or to be declared by the signer. Code, AI or a person makes it.
_Avoid_: Assessment, evaluation, check

**Reading check**:
A person confirming our reading of the call, for one version of the call. Deciding go needs it.

**Left-out file**:
A file of the call the last reading didn't read whole: it didn't fit in the parts one reading asks, or its part gave no answer. A person can read it and mark it "checked by hand", with who and when; the mark goes when the file gets new text.
_Avoid_: Unread document, skipped file

**Conflict**:
A detail, such as the funding rate, that two parts of one reading proved with different values. The first part's value is kept; the call keeps the others with their quotes until a person sets the detail.
_Avoid_: Mismatch, discrepancy

**Decision**:
A decider's go or no-go, with a reason. It is due on the decide-by date.
_Avoid_: Approval

**Decide-by date**:
The day the go or no-go is due: three weeks before the cut-off unless a person chose another day.

**Missed**:
An application whose cut-off passed without a submission. The app asks why once.

**Brief**:
The short description of the project: the problem, the work, the result, how long and how much. A person confirms it before anything is drafted.

**Row**:
One thing we must send, tracked from to-do to confirmed. Every requirement and every extra item has exactly one row.
_Avoid_: Task, section, field

**Extra item**:
Something asked for that the call doesn't mention: by the lead, or by the funder after submission.

**Statement**:
One claim in a row's answer, with its sources and who made it. AI text stays marked as AI's after a person edits it.

**Question**:
What the app asks a person when the sources don't support a draft. One question at a time.

**Finding**:
A fault in the application found by code or by the reviewer. A blocking finding stops the final package.
_Avoid_: Issue, error, warning

**Check**:
A coded test of the application: missing, expired, unsigned, over a limit, wrongly added up.

**Review**:
A separate AI model reading the package as the funder would, knowing only the call and the package.

**Package**:
The files and texts built to be sent: for review, for submission, or as the answer to a funder's request.
_Avoid_: Bundle, export

**Submission**:
A person's record that they submitted, or handed our part to the lead, with the time and the reference number.

**Funder's request**:
What the funder asks for after submission, with its deadline.

**Result**:
The funder's decision: funded or not, with the reason, points and comments.
_Avoid_: Outcome (used for judgements), award (used for past grants)

**Lesson**:
What we learned from a result, shown when a later application meets the same kind of item.

**Closed**:
An application that ended: no-go, missed, withdrawn or decided. Closing starts the keeping period of its personal files.

## Relationships

- A company drive holds one settings document, its companies, their evidence and the applications. The calls drive holds sources and calls, and lives on the server only.
- An application points at one call and one company. It copies the people list from the settings when it is created.
- A row belongs to a requirement of the call or to an extra item of the application.
- A judgement belongs to a condition of the call, for the company the application applies as. Changing the company removes every judgement.
- A call's version goes up only when its dates, its AI rule or its numbered items change. An application remembers the version it last matched, and marks each item a newer version changed until a person acts on it.
