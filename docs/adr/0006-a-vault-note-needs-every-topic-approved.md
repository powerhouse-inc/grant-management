# 0006. A vault note needs every one of its topics approved

Status: superseded by [0050](0050-ai-reads-the-vault-with-the-readers-own-access.md)
Date: 2026-12-17

## Context

Vault notes carry no confidentiality mark, and most have two or three topics. If one approved topic were enough to open a note, a note about a product that is also about pricing or sales would reach a model.

## Decision

AI may read a vault note only when every one of its topics is approved. A note with no topics is never readable. Vault sources and Maps of Content carry no topics, so they are never read. The approved list starts empty.

## Consequences

- Fewer notes open up than under "any one topic". If too few do, approve more topics. The Settings screen shows how many notes each topic would open and which other topics still block the rest.
- Cheap to change.
