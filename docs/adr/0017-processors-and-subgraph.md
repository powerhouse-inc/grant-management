# 0017. Two processors and one read-only subgraph

Status: accepted; not yet run on a server
Date: 2026-12-17

## Context

Screens need lists that no single document holds: the open calls, the calls ruled out for a company, what needs a person. Files need fetching and splitting into pages. The host makes one processor per drive, and each of them receives the matching operations of every drive.

## Decision

- **One copy.** (Replaced by [0023](0023-grants-drives-by-preferred-editor.md): one processor per drive whose preferred editor is `grant-management`, each in its own namespace.) Both factories build a processor only for the drive with the slug `grant-management`, and both processors use one fixed namespace (`GrantsIndex`, `GrantsFiles`). That one copy still sees companies, applications, evidence and settings in the company drives, because the host's filter has no drive in it.
- **grants-index** keeps `calls`, `ruled_out` and `sources`, and three helper tables: `companies` and `applications` to work out what is ruled out, and `undos`. It works from the state after each operation, so a replay gives the same rows.
- **Undo.** The index records every `RETRACT`, `UNDO` and `REDO` on an application, evidence or settings, with who signed it. The subgraph reads that table, which is one query and not one read per document.
- **grants-files does the work itself.** A processor may dispatch, and the host gives it the full attachment client, so it fetches a call's file, stores it, splits it into pages and reports with `setFileCopy` or `setFileText`. The work is also plain functions that take ports (`work.ts`), so a job can run it if a server turns out not to allow this.
- **A fetch is not trusted.** Only http and https, no credentials in the link, every host on the way must resolve to public addresses only, redirects are followed by hand, and there is a size cap and one timeout. The reason for a failure is recorded on the call's file.
- **Same operation twice changes nothing.** A `files` table records what was asked and what came of it. Neither processor throws: a failure is logged and the next operation tries again.
- **The subgraph has no mutations.** Every query first asks the server whether the caller may read the drive or the document, and index rows are narrowed to what the caller may read.
- **Pages.** Whoever may read a document may read its pages. A job reads with the server's access, so a caller that fetches text for a model must say so (`forModel`), and a confidential, personal, unlabelled or kept-from-models evidence file is then refused.
- **No fit score leaves the server.** Lists may be ordered by it. No type has a field for it, and the call's state is returned without it.

## Consequences

- Without a drive with the slug `grant-management` nothing is indexed (replaced by 0023: without a grants drive). When it is created, the processors replay from the beginning.
- A fetch runs inside the files processor's own queue, so a slow funder site delays other files, not the index.
- `grantsSources` is a sixth query. The specification lists five, but the Settings screen needs the sources.
- Known limit: a host could answer the address check with a public address and the request with a private one. Closing that needs a fetch pinned to the checked address.
- Open: run on a Switchboard to confirm that a processor's upload and dispatch work there, and that the Grant Management drive stays fast at its full size with a daily update.
