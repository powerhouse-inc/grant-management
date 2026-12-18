# 0030. A long call is read in parts, and a person can check a left-out file by hand

Status: accepted
Date: 2026-12-18

## Context

ADR 0029 bounded what one ask of Read call sends to 240,000 characters. A call whose page brings a dozen documents runs to a million characters, so most of it was never read: the reading left out the funder's explanations, its forms and its model contracts, and the Call screen asked a person to check them all by hand. The order also put the shortest files first, so a long explanations document, the most important file after the page, lost out to a short form.

A person could add a condition, a requirement or a criterion by hand, but had no way to say "I read this file myself": the warning stayed for good.

## Decision

- **Parts.** Read call packs the call's pages, in reading order, into parts of at most `READING_MOST` characters each (`planReading` in `pieces/grants/lib/call-material.ts`). A long file runs on from one part into the next. A part sends each file from its own page on (`firstPage` on the material), so page numbers stay those of the file, and every quote is still checked against the pages it names.
- **At most six parts** (`READING_PARTS_MOST`, 1.44 million characters). What doesn't fit in the sixth part is left out, and only that goes in `leftOut` when every part answers.
- **Reading order.** First the files a person added and the call's own page. Then, on the call's own site, its explanations, guidelines and call text, then the other documents such as forms and sheets, then model contracts. Documents from other sites come last, in the same order. Within each, the shorter file first. A file's kind comes from words in its name and address, in several languages (such as `pojasnila`, `navodila`, `razpis`, `guidelines`, `ausschreibung`, `leitfaden` for a guide, `obrazec`, `form`, `formular` for a form, `pogodba`, `vzorec`, `contract`, `vertrag` for a contract). A contract word wins over a form word, and a form word over a guide word.
- **Two passes.** The details of every part are asked for first and merged, and the rule on AI, the details and the dates are stored, as before, before any items are asked for. Then the items of every part are asked for.
- **Merging the details.** A ban on AI in any part wins, with its quote when a part proved it. Otherwise a proven rule beats a part that says nothing, the strictest first, and a rule no part proves is no rule. For every other detail the first part that gives one wins: the call's own page and its guides come first. A proven amount, rate or threshold beats none; a later part's different proven value is a conflict, which the run reports in `conflicts` while the first part's value stands. Dates are all kept, once per kind, day and time.
- **Merging the items.** Items are kept once per number in their list, the first part's first. A later part's item with the same text as an earlier part's, under another number, is dropped too (for a condition the text and who it applies to, for a required item the text and its kind, for a criterion its name). Within one part only the number counts, because two items of one list may share a text. Both count as `repeated`.
- **A part that fails.** A part whose answer has the wrong shape, or quotes a kept text, gives nothing, and the next part is asked. A stop that holds for every part, such as the monthly spending limit or a refused key, ends the asking. A part counts as read when it gave its items. `leftOut` then also holds the files of the parts not read, each with the first pages read in a row.
- **The limit part-way.** A reading that the monthly limit stops after at least one part gave its items records what it read, with the rest in `leftOut`, and the result says `stoppedEarly`. Throwing it away would waste what was paid for, and the Call screen already says what wasn't read; a person can ask for a new reading once the limit allows. A reading stopped before any part gave its items goes back to not read, as before, and is tried again later.
- **A person checks a file by hand.** `markFileRead` on Grant Call records `{ fileId, by, at }` in `filesReadByHand`, one mark per file, the latest. Who comes from the action's signature: an unsigned action is refused with `NoSigner`. The call has no people list (ADR 0005), so the reducer can't tell the server's signature from a person's; a job can't send it because it isn't on the piece's list of job operations (`write.ts`, tested), and the chat refuses it as a person's own word. A new copy of the file forgets its mark. The call's version doesn't change. A new reading keeps the marks.
- **The Call screen.** In step 1, the notice "Not all of the call was read" lists every left-out file with what was read of it ("Not read", "Only the first page was read", "Only the first 5 pages were read") or "Checked by <name>, <date>". Each unchecked file has "Open" (our copy) and "I checked this file myself". Below the list, "Add a condition, requirement or criterion" opens the item dialog with that file as the source. Once every listed file is checked the notice goes, and a quiet line says a person checked them.
- **Confirming is not blocked.** Confirm reading never depended on `leftOut`, and still doesn't: the reading check is a person's judgement and lives on the application, whose reducer can't read the call. While some left-out file is unchecked, a note beside Confirm says how many, and that the person can still confirm.

## Cost

Each part costs two asks of up to about 70,000 tokens each. A call that fits in one part costs what it did. A call of a million characters now takes five parts, ten asks, about 700,000 tokens in, where it took two asks before; at most a reading sends six parts, twelve asks, about 840,000 tokens. At €3 for a million input tokens that is about €2.50 for the largest reading, against a starting monthly limit of €100. The limit is checked before every ask, so a reading never passes it by more than one ask. A cheaper design, details from the first part only, would miss a ban on AI or a deadline written in a later document, so every part is asked for both.

## UI: three layouts compared

- **A checklist inside the notice** (chosen): each file with its state and its own "I checked this file myself"; one "Add a condition, requirement or criterion" below. The warning, the files and the way out sit together in step 1, where the person checks the call, and it shrinks as they work.
- **Checkboxes and a Save button**: familiar, but a checkbox suggests it can be unticked, and it adds a step before anything is recorded.
- **A column in the files list**: keeps every file in one place, but parts the warning from what it asks, and the left-out files get lost among the others.

The notice uses the amber callout, its rows wrap the actions under the name below 600 px, and long file names break anywhere. The checked state is green with a person icon, as the confirmation marker is.

## Consequences

- No new model version: `filesReadByHand` is optional, so older calls read as no file checked.
- A quote whose words run on from the last page of one part onto the first of the next is not found, as for a quote across two files.
- A guide or contract whose name says nothing about it is read in the middle, by length. The words are a heuristic, and the cap is wide enough that order matters only for the largest calls.
- Conflicts between parts are shown on the Call screen; see below.
- A person can take back a mark (`unmarkFileRead`), such as one set by mistake. Any signed-in person may, so one person can do the whole check alone: usually only one person works on a call. A new copy of the file also drops its mark.

## Where the parts disagree

Added the same day. A conflict was only in the run's result, so nobody saw it.

- **Kept on the call.** `recordReading` and `failReading` take an optional `conflicts`: for each detail (`amountMin`, `amountMax`, `fundingRate`, `threshold`), the value kept with its quote and the other values, once each, with theirs. Every reading replaces them, and a failure that doesn't give them keeps the last. A value must quote words (`MissingWords`); a conflict without another value is dropped. The call's version doesn't change. `conflicts` on the state is optional, so no new model version; a call not read since reads as no conflict.
- **What the job sends.** The run still reports the names of the details in `conflicts`. The call gets only a conflict whose kept value was stored: a lowest amount above the highest stores neither, so nothing was kept to disagree with. Currency, dates and texts aren't proven by a quote, so they can't conflict.
- **The Call screen.** In step 1, an amber notice "The call's files disagree" says, per detail, "Files disagree on the funding rate: we kept 70% from <file>, p. 2; <file>, p. 31 says 50%." Below the sentence are the quotes, the kept one marked "Kept", each with "See the page", and "Correct the funding rate", which opens the details dialog. Saving there sends that detail even when unchanged, so it goes in `setByPerson`, and the notice for it goes. A detail a person had already set shows no notice.

Three layouts were compared. **Quotes side by side in the notice** (chosen): the person's task is to compare two funder quotes, so they are shown at once, in the citation block the screen uses for every source, beside the sentence that says what is in use now. **A sentence with page buttons only**: shortest, but a person has to open each page to see what the files say, and buttons named by file and page are long and alike. **A mark on the amount in the summary rail**: puts the warning beside the value, but the rail is narrow, holds no quotes, and parts the warning from the way to settle it. The quotes sit in a grid that keeps two side by side while each has 240 px and stacks them on a phone; the notice uses the amber callout and tokens, so it holds in light and dark.

## A date the reading doesn't give

The first reading of a real call in parts gave no dates, and the job marked the call's opening date and deadline as no longer given. A model that misses the deadline must not take it away. So a reading, or Watch, marks a held date gone only when it gives other dates of the same kind. When it gives no date of a kind at all, the held dates of that kind stay as they are (`planDates`). A funder who really drops a date and gives none in its place is rare. A person can still mark the date gone with Correct.
