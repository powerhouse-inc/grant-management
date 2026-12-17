# 0013. A confirmed fact doesn't change

Status: accepted; fills a gap in the specification
Date: 2026-12-17

## Context

People and jobs set facts with the same operation, and the Company reducer can't tell them apart. The specification names an error for a confirmed fact that differs, without saying what it compares.

## Decision

Once a person has confirmed a fact, setting a fact changes nothing about it. The same value under the same id does nothing, source included. A different value is refused, whether it comes under the same id or as a new fact about the same thing: the same key and year, and the same label when the key is "other". The same value under a new id is added as another, unconfirmed fact. To correct a confirmed fact, a person removes it and sets a new one.

## Consequences

- A job can never overwrite what a person agreed to.
- A job that finds a different value can't record it as a fact. Showing such a disagreement to a person is not built.
