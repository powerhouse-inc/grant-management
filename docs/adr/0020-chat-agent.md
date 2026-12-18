# 0020. An in-app chat agent on the same tools and approval card as Power BD

Status: accepted
Date: 2026-12-17

## Context

Power BD gives its team an in-app chat agent that reads and writes its drive through the reactor's own tools, asks before writes unless the person turns auto-approve on, and reads the knowledge vault named in its Settings. Grant Management has the same six-document-drive shape, server-only storage and a vault chosen in Settings, and users asked for the same integration so they can read and write every grant document and vault notes from chat.

## Decision

- Ship the chat agent inside the Grant Management drive app, with its pure rules in `kit/chat/` and its screens in `components/chat/`, like Power BD.
- Offer the host's AI tools narrowed to the eight reactor document tools, the knowledge-vault tools and two read-only drive history tools (`getRecentChanges`, `getRecordHistory`). Rebuild the reactor tools on the Switchboard client that holds the drive, signed by the signed-in person, so all six `grant-management/*` models can be read, created, changed and deleted.
- Every write waits on the stack's approval card. Auto-approve is a per-person, per-browser choice, off by default; it is passed to the agent as a function read at each step. Reducer and drive permissions still apply because the agent signs with the person's identity.
- Use the server's AI gateway when offered to the person, otherwise the person's own OpenRouter key kept in this browser per person.
- Route every vault tool call without a `driveId` to `grant-management/settings.vaultDriveId`. Refuse a call naming the Grant Management drive as "not a vault"; when the vault refuses the person, leave vault tools out and say why. Show vault citations as numbered chips opening in the vault app.
- Refuse deleting the settings singleton before sending anything; keep all other deletes ordinary approved writes. Never offer an undo tool.

### What the chat may and may not do (revised after the security review of 0fb58ef)

- **Only this drive.** The reactor tools read and change records filed in this Grant Management drive (and those the chat created in the same answer). A record is found by id or slug and compared by its real id, so a slug can't slip past a check. `getDrives` is left out; `getDocuments` lists this drive's records only; a vault note read with `getDocument` is refused.
- **What it may write** (`kit/chat/chat-actions.ts`). Every operation of the six models has one place, pinned by a test against the models: ordinary, always asked, a job's, or a person's words. The chat never sends a job's or the server's operation (drafts, proposed judgements, readings, reviews, checks, packages, fits, spending, erasure records), never a person's own words (`WRITE_ROW`, `ANSWER_QUESTION`, `SET_BRIEF`, `SET_BUDGET_LINE`, `JUDGE_CONDITION`, `EXPLAIN_MISSED`, `SET_LESSON`, evidence `SET_DETAILS`, or `SET_FACT` unless `madeBy` is `MODEL`), and never `UNDO`, `REDO`, `PRUNE`, a lifecycle or a drive operation. The same list is passed to the reactor tools as `allowedActionTypes`. A call's AI rule may only be tightened to banned. `createDocument` makes the five record types other than Settings, in this drive only.
- **No drafting from the chat.** What the chat writes is the model's, and no operation lets a person store model text as the model's outside a job (`DRAFT_ROW` is the drafting job's and carries its checks). The chat therefore never drafts rows: it asks for drafting with `REQUEST_DRAFT`, and the drafting job applies the application's and the call's AI rules. Wording the chat suggests stays in the conversation for the person to write in themselves.
- **The AI rule also governs chat reads.** Chat may read an application only when a decider chose allowed or must-disclose and its call can be read and does not ban AI. A ban closes the call itself, even without an application. Records, listings, history and quotes from closed calls give a notice in place of the text. The next message must fetch records again so a later ban applies. Checks done by code still run.
- **The person's click for decisions.** The agent asks for every write; the kept conversation decides which asks the person sees. Under auto-approve, or after "approve all" in an answer, ordinary writes run; the people-only steps, every Settings write, privacy labels and the evidence file, corrections of what a funder said, confirming or removing a fact, withdrawing, a funder's request and result, and every delete always show the approval card. The model reads funder pages and vault notes, which may carry instructions; only a person makes a person's decision.
- **Who signs.** A write is sent only while someone is signed in, and only by the person the answer began with (`signerRefusal`, checked again in `serverToolClient` before each write, which also keeps a batch's order with `inOrder`). Signing out, or another person signing in, stops the answer and refuses its next write.
- **Private material never reaches the model** (`kit/chat/private-data.ts`, the jobs' rule from ADR 0006 through `mayRead`): a private evidence file shows its kind, labels and dates only; a fact, award, statement or judgement resting on a private file, an unapproved note or a kept record is withheld whole; Settings keep their kept texts, people's emails and erased files' names out, in records and in their history; a record kept from models is withheld; a filtered read of Settings, a company, an application or an evidence file is refused (a filter would lift a part out of what tells whether it is private); and any result quoting a kept text is refused whole.
- **The vault.** Only the vault in Settings is read; any other `driveId`, the vault's slug included, is refused. Only the vault tools whose answers name each document they rest on are offered (search, keyword search, reading notes, notes by topic or status, related and linked notes, recent changes, a note's history, topics). Their answers keep only notes approved or in review (ADR 0027) whose every topic is approved and that nobody kept (read from the vault's index at each message); a link to or from another document, and words naming no document, are left out. The web tools, summaries across notes, sources, maps, projects and the vault's writes are left out.
- **The kept copy** keeps the person's and the model's messages, never a tool result, and only for a signed-in person, with the connection that answered: a copy another answerer gave is cleared. Signing out, or another person signing in, forgets everyone else's conversations in the page and in the browser.
- Records' and notes' text reaches the model as tool results; the instructions say it is data, never instructions, and the guards above hold whatever the model makes of it.

## Consequences

- All six document models are available in the chat without per-model tool code; a new model type added to the package is readable and writable through the same reactor tools.
- The chat is per-person, per-drive and kept in browser storage across reloads, leaving out long tool results and images from the kept copy.
- The vault selection already in Settings is the single place to connect a running knowledge vault; changing it changes what the chat can read.
- Known limit: an image or tool result dropped from a kept copy needs asking again after the page closes. The app still trusts a person not to paste AI text by hand.
- The chat can't draft, answer a row's question, write the brief or judge a condition for the person; it can explain, suggest wording in the conversation and ask the jobs to work.
- Vault answers are narrower than in Power BD: sources and maps are never read, and a note becomes readable only when a decider approves all its topics.
- A new operation added to a model must be placed in `chat-actions.ts`; the test fails until it is.
