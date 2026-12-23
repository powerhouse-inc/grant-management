# 0043. A decided application goes back to the vault, once a person approves it

Status: accepted
Date: 2026-12-18
Amends: [0006](0006-a-vault-note-needs-every-topic-approved.md) (the vault is no longer only read), [0018](0018-the-grants-piece.md) (a job that writes outside the drive)

## Context

Until now the knowledge vault was read and never changed. What a team learned from one application stayed in that application: its confirmed answers, its brief, the funder's points and reasons, and its lessons. The next draft for a similar call could not cite any of it, and lessons reached only the next application to the same funder.

The vault takes new material as a source, through its REST intake (`POST <origin>/api/@powerhousedao/knowledge-note/sources`). Its own pipeline turns a source into notes, gives them topics, and links each note to its source with `DERIVED_FROM`.

## Decision

**After the funder's result, a person approves what goes back.** The Application screen shows a "Give back to the vault" panel on a decided application whose drive names a vault. It shows every part exactly as it would be sent, with a box to leave each out, and the parts that can't go, with why. Approving (`approveWriteBack`) is a person's operation, checked in the reducer (ADR 0005), and only on a decided application. The reducer checks each part: the brief only once confirmed, an answer only for a confirmed row, a lesson only that exists, and no part twice. It works out from the rows whether a part holds AI text; that is never taken from the input.

**What goes:**

- a header naming the call, the funder, the company, the outcome and the day it was decided, and saying that `[Written by AI]` marks AI text;
- the confirmed brief, without its cost;
- each confirmed answer, with each statement a model wrote marked `[Written by AI]` or `[Written by AI, edited by a person]`, and the names of its files that may leave;
- the decision: funded or not and why, the points per criterion with the funder's comments, the total and the day;
- each lesson, with what it is about.

**What never goes:** the files themselves; the budget, its rows and the amount; an answer that rests on a personal, confidential, unlabelled, CV or employment-form file, or on anything kept from models; the name of such a file; anything that quotes text kept from models; and nothing at all of an application kept from models.

**The source's title says how the application fared**, as `Grant application: <call> by <company>, <outcome>, decided <day>`. The vault keeps it as the title each note's `DERIVED_FROM` link names. So when the next draft is given a note derived from it, the note's label carries that title (`askModel` labels a NOTE block "<note> (from <source>)"), and the screen's citation shows it as it shows any note's source.

**The job sends what the person saw.** Approving sets `writeBackAskedAt`, and the workflow "Grants: give back to the vault" starts on `APPROVE_WRITE_BACK`. The `write-back` job builds the parts again from the application as it is now, with the same code the screen uses (`lib/application/write-back.ts`), and sends the approved text only if each approved part is still exactly what may go. A file made confidential since, a row reopened, or a kept text stops the send with a problem a person reads. The job never calls a model. It records `recordWriteBackSent` with the vault's source id, or `recordWriteBackFailed` with the problem; both are job operations, and the chat may send neither.

**The source type is `DOCUMENTATION`.** A write-back is a written record a tool published, not a transcript, a conversation or a person's manual entry.

**A send is tried once.** The action allows one attempt and five minutes. A second attempt after a timeout could add the same source twice, and the vault has no way to tell. A failed or unfinished send is shown on Now and on the panel, and a person approves again to send it.

**Taking the result back** (`undoResult`) removes an unsent write-back and its request, since what it says may no longer hold. A sent one stays: the vault has it, and the application keeps the record of what was sent.

**Without a vault nothing happens.** A drive whose settings name no vault shows no panel, and the job records nothing. A connection without the intake's key makes the job record that the vault isn't set up.

**The words that go are English data, not screen text.** They are written into the vault, which other teams and models read, so they live in the builder and not in the strings file. The screen's own words are in the strings file.

**Topics are the vault's.** The vault's pipeline sets the notes' topics. A note derived from a write-back is read like every other note: with the reader's own access, unless a person kept it from models (ADR 0050).

## Consequences

- The jobs now add to the vault. Only the `write-back` job reaches the intake, through one port (`vaultIntake`) that only adds sources; a structure test checks that nothing else names the intake and that the vault's GraphQL port still sends no mutation.
- The connection gains "Vault intake: address" and "Vault intake: key". Without an address, the intake is the one on this Switchboard, at its `PUBLIC_URL`, so a new domain changes nothing in the connection. The key needs only the right to add sources to the vault drive.
- A person who approves again while a send runs, in the seconds it takes, can leave a source in the vault that the application doesn't record: the job's answer for the older approval is refused as changed. The vault then holds both, and the application names the newer one.
- The chat withholds an answer in a write-back when its row rests on a private source, and every answer in an approval's history, since a write-back copies rows' words without their sources.
- Now shows a send that didn't finish within the hour, and one that failed until a person approves again.
- The source is seeded as the vault asks of every source, and never as notes: a description of what it covers and why it is there, the company as its author, the approval day as when it was written, `write-back` and `@powerhousedao/grant-management` as how and by what it was obtained, queued (`queue: true`) so the vault's own pipeline makes, links and files the notes, and filed in `/sources/Grant applications`, the one folder every write-back shares. A folder the vault can't make leaves the source at the top of `/sources`. The title shortens only the call's and the company's names, at a word, so the outcome and the decision day a later draft quotes are never cut.
- A vault indexes notes, not sources, so its `DERIVED_FROM` link to a source carries no title (none of 125 sampled in a real vault did). The app and the jobs name a note's source from the vault's source list (`knowledgeGraphSources`) instead, so a citation says "from" which source, and a later draft is told which application a note came from and how the funder decided. A vault without that list leaves the source unnamed, and nothing fails.
- Once sent, the application shows the vault's source and the notes the vault made from it (their `DERIVED_FROM` links), read with the person's own access, and Applications marks the application "In the vault". Every vault note or source on a screen, like a cited one in the chat, opens in the vault app in this window: Connect holds the vault's drive, where a new tab on a protected host may not reach it, and Back returns to the application.
