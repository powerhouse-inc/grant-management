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

## Consequences

- All six document models are available in the chat without per-model tool code; a new model type added to the package is readable and writable through the same reactor tools.
- The chat is per-person, per-drive and kept in browser storage across reloads, leaving out long tool results and images from the kept copy.
- The vault selection already in Settings is the single place to connect a running knowledge vault; changing it changes what the chat can read.
- Known limit: an image or tool result dropped from a kept copy needs asking again after the page closes. The app still trusts a person not to paste AI text by hand.
