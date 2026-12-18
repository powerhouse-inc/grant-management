# 0023. A Grant Management drive is known by its preferred editor

Status: accepted
Date: 2026-12-18
Replaces: the fixed slug in 0017 ("One copy") and in 0018

## Context

The processors, the `grants` subgraph, the workflow jobs and the app found "the" Grant Management drive by its slug, `grant-management`. ADR 0004 decided that a team's grant documents live in one drive; it never said that drive must have one fixed slug, and nothing recorded why it should. The fixed slug meant a deployment could not name its drive (a drive called `power-grants` opened in the app, but nothing was indexed, served or watched there), and one Switchboard could hold only one grants drive.

## Decision

- **A drive is a Grant Management drive when its preferred editor is `grant-management`.** The rule is one function, `isGrantsDrive` in `editors/grant-management/kit/drive/grants-drive.ts`, and every part uses it. The preferred editor is set when a drive is made for the app and is in the drive's header, which is all a processor factory sees: a new drive holds no Settings yet. The slug and the name are the owner's to choose, and nothing reads them.
- **Each grants drive stands alone.** Its settings, sources, calls, companies, evidence and applications are its own. Nothing of one drive is read for, shown in, written into or ruled by the settings of another. A document outside every grants drive falls under no settings, so no job acts on it; there is no "first drive" fallback.
- **Processors: one per grants drive, each in its own namespace.** The host gives every processor the documents of every drive, so the subgraph keeps only rows whose document is a file of the drive asked about. The files processor fetches and writes only for documents of its own drive, so a file is never fetched or written twice.
- **The subgraph uses the drive it is asked about**: the `driveId` argument every list query already has, checked to be readable and a grants drive. `grantsPage` finds the grants drive that holds the document.
- **The jobs work per grants drive**: Watch writes a source's calls into the source's own drive; Suggest offers a team only the calls of its own drive; Results and Remind read the sources and calls of the drive they are about.
- A local Vetra still creates its own drive with the slug `grant-management`. That is only that drive's address.

## Consequences

- A deployment names its drives freely and may hold several. SETUP.md shows how to create one.
- On the first start after the upgrade the processors build their tables again from history, in one namespace per grants drive. Documents are not touched.
- The preferred editor must be set when the drive is created. The host gives a processor factory the drive's creation header, so a drive switched to `grant-management` later gets no processors. A drive switched away keeps its processors but is no longer served, because the subgraph and the jobs check the drive as it is now; its documents stay as they are.
- The index processor still indexes the grant documents of every drive into its namespace: a document's operations can arrive before its drive lists it, and the subgraph keeps only the drive's own files. The files processor acts only for its own drive's documents, and keeps a document whose drive isn't known yet waiting until the drive lists it.
- The old shared namespaces `GrantsIndex` and `GrantsFiles` stay in the database after the upgrade and are no longer read. They can be dropped by hand.
- A drive made without the app's preferred editor can still be opened in the app, which then says that the server does not work there.
