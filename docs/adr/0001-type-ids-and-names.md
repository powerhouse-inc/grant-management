# 0001. Type ids start with `grant-management/`, names with "Grant"

Status: built on; confirm before the first real document exists
Date: 2026-12-17

## Context

Every document stores its type id, so changing one later means migrating every document. On a shared server a short name such as "Call" could clash with another package's model.

## Decision

The six types are `grant-management/settings`, `/company`, `/evidence`, `/source`, `/call` and `/application`. Their names are "Grant Settings", "Grant Company" and so on, which gives state types such as `GrantCallState`. The `extension` of each model is empty.

## Consequences

- This is the expensive one to change. It is cheap only until a document of a type exists outside tests.
- The scaffold's default prefix, taken from the package name, is not used: the ids are passed with `--id`.
