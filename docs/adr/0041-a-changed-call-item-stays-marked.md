# 0041. A changed call item stays marked until a person acts on it

Status: accepted
Date: 2026-12-18

## Context

FR-8 asks the screens to show which of our answers a change of the call affects. The Application screen listed the changed items only until the refresh ran: an item remembers the call version that last changed it (`changedIn`), and the application the version it last matched (`callVersion`). `syncCall` moves `callVersion` up to the call's, so afterwards no item is newer and nothing says which rows the change reopened or which judgements it removed. The list also named requirements only, not conditions.

The state can't rebuild it: `syncCall` empties the reading check, and nothing else keeps the version matched before.

## Decision

- **The application keeps a mark for each item a newer version added or changed.** `syncCall` stores `{ itemId, changedIn }` in the optional `changedByCall` for each requirement and condition with `changedIn` above the version matched before, and forgets the mark of an item that is gone. The first match marks nothing, because every item is new to the application. A partner's rows don't follow the call, so only conditions get marks.
- **A mark ends when a person acts on the item.** `writeRow`, `confirmRow` and `skipRow` end a row's mark, and `judgeCondition` a condition's. A job's draft or judgement doesn't, nor does giving the row to someone.
- **The screens show a mark from one of two places** (`lib/application/call-changes.ts`). Before the refresh, while the application follows its call: an item with `changedIn` above `callVersion`, said as not taken in yet. After it: the stored mark. A gone item gets no mark, because the screens already say it is gone.
- **A condition's mark also ends when a person confirms our reading of that version or a later one,** since the reading step showed them what changed. A condition not for our role gets no mark, because nobody judges it.
- **The list of changes before the refresh names conditions too**, after the requirements.

For the mark we compared an amber "Changed in version n" badge in the item's head with one sentence under its title (chosen: it sits on the item it qualifies, on a phone too, like the "Corrected by a person" badge), a callout listing every changed item at the top (far from the item on a phone, and it said nothing after the refresh), and the dashed unconfirmed style (it already means "nobody confirmed this").

## Consequences

- `changedByCall` is optional: no new model version. An application kept before it, or one no call change reached since, holds null and shows marks only before a refresh.
- A row a job drafts after a change keeps its mark until a person confirms it.
- A condition judged again by code after the change keeps its mark until a person judges it or confirms the reading.
