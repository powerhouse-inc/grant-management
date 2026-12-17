# 0011. One drive app, no editor per document type

Status: accepted
Date: 2026-12-17

## Context

The scaffold writes an editor for each document model. The product has five screens that each draw on several documents, and no screen that is one document alone.

## Decision

The package ships one drive app, `grant-management`, and no per-document editors. The six scaffolded editors were removed, and the manifest lists none.

## Consequences

- A Grant document opened outside the drive app has no editor of its own. Opening the drive is the way in.
