# 0010. What the repository tracks

Status: accepted
Date: 2026-12-17

## Context

The repository is public. The product specification is private, and so are company data and anything about live applications. Billing and Power BD track their design system and agent guides.

## Decision

- Tracked: `docs/` (the architecture, the agent guides, these records), `CONTEXT.md` and `design-system/` at the repository root.
- Not tracked: `.scratch/`, the local tracker that holds the specification and the tickets; `.serena/`, a local code index; and installed agent skills.
- Tests, examples and the design system use invented companies, people, funders and calls.

## Consequences

- A decision made in the tracker is copied into a numbered record here, without the private detail.
