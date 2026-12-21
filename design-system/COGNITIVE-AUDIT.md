# Grant Management · Six Minds design audit

## Cognitive audit checkpoints

Grant Management serves two groups of people working in short windows:

- **One person preparing applications beside another job** (such as Marta Silva, operations lead). They watch for calls, confirm facts, gather certificates, draft answers, and clear check findings between other duties.
- **People who decide and sign** (such as Tomasz Kowalski, managing director, and Nadia Okafor, technical director). They rarely open the full app. They arrive to answer one specific question, review a call's conditions and own share, record Go or No-go, or sign a declaration — often on a phone.

This audit is a design hypothesis grounded in that workflow. Test it with both groups before shipping.

| Mind       | Question on arrival                                                            | Design response                                                                                                                                                                                                                                                    |
| ---------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Vision     | What needs my attention right now?                                             | Pin one overdue Go/No-go decision at the top of Now. Put what a person has to check on a yellow card and everything else on a plain one.                                                                                                                           |
| Wayfinding | Which screen, company and person am I working as?                              | Keep the five screens in a fixed sidebar (Now, Calls, Applications, Company, Settings) and show the active company in the top bar. Keep the stage strip on top of every application.                                                                               |
| Memory     | Where did that number or rule come from?                                       | Show the source file, page number, exact quote and date seen beside every condition, finding and proposed result. Keep the same call id and stage order everywhere.                                                                                                |
| Language   | Is this fact checked, who wrote it, and what is the deadline?                  | Use plain words from `CONTEXT.md`: Call, Condition, Requirement, Row, Finding, Decider, Signer. Show both the funder's time zone and our time zone, or say time not given or no deadline.                                                                          |
| Decision   | Can we win this as this company, and is it safe to send?                       | Show own share, total cost, AI rule, numbered conditions with quotes and past awards before the Go/No-go box. Block packaging until every blocking finding is fixed or dismissed with a reason and every row is confirmed.                                         |
| Emotion    | Did AI sneak into a banned call? Did a file leak? Did a source break silently? | Remove AI buttons and show a red banner when a funder bans AI. Keep AI text marked Written by AI even after a person edits it. Default every uploaded file to Confidential and ask before accepting Not confidential. Keep failed or empty sources visible on Now. |

## Divergent concepts evaluated

We sketched three divergent concepts using Buxton's method before settling on the layout:

1. **Concept A — Task queue (minimalist inbox).** Every overdue decision, question, expiring certificate and open finding lands in one flat checklist sorted by urgency. This makes quick phone triage fast for a decider, but strips away the context needed to judge a call: own share, company facts, quoted conditions and past awards sit behind extra clicks.
2. **Concept B — Grant dossier (conventional workspace).** Five stable sections (Now, Calls, Applications, Company, Settings) with structured records, tables and forms. This matches how teams keep folders of calls, company proof and active bids, and keeps sources beside every claim. On its own, a conventional workspace forces a busy director to hunt through lists to find the one thing waiting on them.
3. **Concept C — Guided application journey (immersive stepper).** One linear wizard walks a person from call reading to submission with celebratory progress states and full-screen prompts. This eases anxiety for a first-time writer, but breaks down when two applications run at once, a funder asks a post-submission question, or a director only wants to answer one item and leave.

## Decisions taken

Blend **Concept B** with the focus of **Concept A** and the one-step clarity of **Concept C**:

- **Five screens, each with one job.** Now handles triage. Call answers whether this company should apply. Application runs preparation through result. Company holds proof and signers. Settings holds people, privacy boundaries, watched sources and the AI cap.
- **One thing first on Now.** An overdue Go/No-go decision stays pinned at the top until a decider records a reason and chooses Go or No-go. Funder requests, proposed results, open questions, expiring files, missed grants, at most five suggestions and failed sources follow in fixed order.
- **Confirmed vs unconfirmed is structural, not decorative.** Unconfirmed readings, proposed facts, AI drafts and proposed results sit on a yellow surface (`--gm-unconfirmed`) with a solid label and no outline. Only a person's confirmation moves them to a plain surface. We compared badges alone (unconfirmed work no longer stood out) and yellow on every card that shows an unconfirmed fact (nothing stood out). Yellow marks only the card where the person acts.
- **One question at a time.** When sources cannot support a draft, the row highlights one clear question named for one person, with the exact call quote beneath it and a single answer box.
- **Never show a score or chance of winning.** Suggestions explain why a call fits in one plain sentence and show own share, deadline and AI rule. Fit scores order suggestions internally and never appear on screen.
- **No undo controls.** Decisions, confirmations and turned-down suggestions are permanent signed records. Every irreversible box states that there is no undo. If a change is undone outside the app through revision history, Now flags the affected item for review.
- **AI boundaries stay visible.** A banned call removes AI drafting and AI review buttons and places a reminder beside every text field. An AI-written statement keeps its `Written by AI` mark even after a person edits it. Reaching the monthly AI spending cap pauses AI drafting and review while manual work stays open.

## First visit and daily overview

A bare form asks for an Ethereum address before explaining who needs it. A wizard gives more guidance but makes people repeat steps if another team member has already set up the drive. The guide follows Power BD’s overview pattern. It shows the next task and updates progress from the shared records. Once setup is complete, Now opens directly on the work.

- **Vision.** A single priority card leads the queue. The four counts above it stay quiet except for overdue decisions.
- **Wayfinding.** Each nonzero count opens the applications list or moves focus to the first matching item. Upcoming dates open their related records.
- **Memory.** The same counts, date list and priority action appear on desktop and phone. On narrow screens, dates and service notices follow the work list.
- **Language.** The first form explains what a decider can do and whose address to enter.
- **Decision.** The next task and the next date can belong to different applications. Showing them together helps the team plan the day.
- **Emotion.** An error identifies the affected field. A failed refresh cannot produce an all-clear message.

These are design hypotheses. Test whether a new preparer can identify the right decider and whether a returning signer can find the nearest deadline without scrolling through the full queue.

## Organizing the daily work

A single table fits many rows but leaves little room for the reason behind a suggestion. A stage board works for applications but has no clear place for expiring evidence or a failed source. The chosen overview groups work by what a person can do next.

- Keep one priority task, with one filled action. Place overdue decisions first in **Decisions**, then show calls and results that need judgment.
- Group documents, answers and dates under **Follow-up**. Each row gives the relevant context and opens the record or dialog needed to act.
- Keep the next dates, unfinished requests and source problems visible alongside the work. Label each unfinished operation and link back to its record. Source problems share one link to Settings.
- Check keyboard focus after selecting a count. On phones check that every action remains reachable without horizontal scrolling.

## What the vault made of a write-back

After a person sends an application back to the vault, the question is whether the vault kept it and what it learned. Three layouts were compared:

- **A line in the Sent callout** ("Open the source", "4 notes"): least weight, but the notes hide behind a click and the callout mixes two answers.
- **The source with its notes hanging from one rule (chosen):** the source is the anchor, the rule shows the notes come from it (as the vault's `DERIVED_FROM` links do), and each note keeps its one-line description. It reads the same on a phone.
- **A grid of note cards with type chips and a count:** the most visual, but cards on cards inside a panel, and the note types are the vault's words, not the team's.

Every vault title is a link in link green with the vault's book icon, the one shown beside the vault in Settings. It opens the vault app in this window, which a note under the heading says, so nobody looks for a new tab; Back returns. "No notes yet" says the vault's pipeline makes them, with **Check again**, rather than an empty list that reads as lost work. A cited note on a row or a condition links the note and the source it came from in the same way, and a decided application on Applications carries an "In the vault" link.

## Long lists as tables

A call reads into a hundred items and as many conditions, and each was a full card: a person scrolled thousands of pixels to find the three items still to go. Three layouts were compared:

- **A folded card per entry** (a native `<details>`, as the call's items had): cheapest, but each summary line has its own shape, so state, AI and files can't be compared down the list.
- **A table whose lines open to the card (chosen):** one line per entry with the facts a person scans for in aligned columns, and the name as the toggle that opens the same card, unchanged, in a full-width row under it. It reads like a register, and every action stays inside the card.
- **A list beside a detail pane:** fastest for keyboard triage on a wide screen, but it halves the width a person writes an answer in, and on a phone becomes two screens and a Back.

- **Vision.** Columns line up the state, who wrote it, files and open findings, so the three items to go stand out among a hundred confirmed. An open line keeps a soft background, tying it to its card.
- **Wayfinding.** "Go to item", a funder's request and a blocking finding's link to the call open the named line and bring it to the top; the side menu's entries still go to each section, now with **Give back to the vault** among them once that panel shows.
- **Memory.** Every long list on Call and Application uses the same table, so the chevron, the columns and the open card look the same everywhere. The one question that waits starts open, so the one-question-at-a-time flow is unchanged.
- **Language.** Column headings are plain words, and a part going to the vault is named once, by its kind and what it is about ("Lesson: 1.1 Describe the pilot line."), never "Lesson: Lesson".
- **Decision.** Every card's actions stay inside it; nothing is decided from a line. Each part going to the vault keeps its box on its line, and opening it shows exactly the text the vault gets, days in words.
- **Emotion.** Closed by default makes a long call look finite; the count above the table ("101 confirmed, 3 to go") says how much is left.

Test with people whether a state shown as an icon alone (words on hover and for screen readers) is still read on a phone, where there is no hover, and whether a person finds the question that waits when it isn't the first line.

## Six Minds mapping by screen

| Screen      | Attention and orientation                                         | Familiar terms and conventions                       | Decision and reassurance                                                                  |
| ----------- | ----------------------------------------------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Now         | Priority task, then decisions and follow-up                       | Counts in sidebar, plain headings, last-worked dates | Shows failed or empty sources openly; limits suggestions to five; flags external undos    |
| Call        | AI rule banner, own share and deadline above numbered conditions  | Company, role and AI rule pickers; past awards table | Quotes exact call words and pages; requires a reason for Go/No-go; guards non-deciders    |
| Application | Stage strip with dates across top, then AI rule and project brief | Required items list, check findings, package box     | One question at a time; keeps AI mark on edit; blocks packaging on open blocking findings |
| Company     | Company name, size and Upload file button above facts and files   | Company switcher, issue and expiry dates, signers    | Defaults uploads to Confidential and asks again before accepting Not confidential         |
| Settings    | Single-column list of people, the vault, AI blocks and sources    | Checkboxes, euro spending meter (no percentages)     | Protects the last decider; the vault is one choice, read with each reader's own access    |

## Test with people

Run these tasks with someone preparing grants part-time and with a director or signer before rollout:

1. **First-time phone task (core test).** Hand a phone to **someone who has never seen the app and ask them to answer a question and make a decision on a phone**. Give them no tour. Watch whether they find the open question from Now, read the quoted call rule, submit an answer, return to the pinned overdue decision, inspect the own share and AI ban, and record Go or No-go with a reason. Measure time to completion, wrong taps, and whether they notice the AI ban without prompting.
2. **Confirmed vs unconfirmed.** Ask both groups to point to everything on Call and Company that a person has not confirmed yet. Check that they spot the yellow frames without reading every badge.
3. **AI ban and AI attribution.** On a call where AI is banned, ask a preparer whether they can paste text from an external AI tool. On a call where AI must be disclosed, ask them to edit an AI-drafted row and say whether it still counts as AI-assisted.
4. **Confidentiality gate.** Ask a preparer to upload a register extract and mark it Not confidential. Watch whether they read the confirmation step and can explain what Not confidential permits.
5. **Failed source and missed grant.** Ask a preparer whether Nordic Grant Bulletin has any new calls today (it returned 0 calls and is marked `Came back empty`). Ask them to explain why the missed grant closed without a submission.
6. **Non-decider guardrail.** Switch to Marta Silva (`Prepares only`) and ask her to record Go on an undecided call. Verify she sees why the buttons are locked and who can decide.

Record time to first correct action, any confusion between Confirmed and Unconfirmed, any missed AI ban or time-zone error, and whether participants trust the record without an undo button.

## Deliberate preview limits

- The far-left Connect rail simulates the host shell (other apps, profile, appearance). The live drive app renders only the Grant Management sidebar and workspace inside Connect.
- Switching between Tomasz Kowalski, Nadia Okafor and Marta Silva in the preview bar simulates different signed-in people. In the live app, document reducers verify the action's signature directly and reject unauthorized operations.
- All companies, people, funders, calls and euro figures in the preview are fictional.
