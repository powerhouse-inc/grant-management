# 0002. Six document types

Status: built on; confirm before the first real document exists
Date: 2026-12-17

## Context

The state could be split one type per concept, with separate documents for briefs, evaluations, budgets or packages.

## Decision

Six types: settings, company, evidence, source, call and application. An application holds its brief, judgements, rows, budget, findings, packages, submission, requests, result and lessons.

## Consequences

- One application is one document, so its rules about stages, AI text and who may act are checked in one reducer, in one place.
- Splitting a type later needs a migration.
- Evidence is its own type because one certificate serves many applications.
