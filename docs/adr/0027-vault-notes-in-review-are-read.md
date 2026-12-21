# 0027. Vault notes in review are read, as well as approved ones

Status: accepted; amended by [0050](0050-ai-reads-the-vault-with-the-readers-own-access.md)
Date: 2026-12-18

## Context

The app read a vault note only once it was approved (`CANONICAL`). In a working vault, notes often wait in review (`IN_REVIEW`) for a long time, while what they say is already what the team holds. Leaving them out made drafts, judgements and citations miss knowledge that was in the vault and had been put forward as finished.

## Decision

A knowledge note is part of the vault for this app once it is approved or submitted for review. Drafts and archived notes stay out. One rule decides it, `isVaultNote` in `kit/rules/vault-note.ts`, which Settings' counts, the jobs and the chat all ask.

The topic rule (ADR 0006) applied on top until ADR 0050 removed it: a note in review is now read unless a person kept it from models.

## Consequences

- Settings counts notes in review among the notes AI may read, so the numbers it shows go up on a vault with notes waiting in review.
- A note in review may still change or be rejected. A draft or a judgement that cites it cites what it said then; a rejected note drops out of what AI may read at the next read, as an archived one does.
- A vault whose team approves every note sees no change.
