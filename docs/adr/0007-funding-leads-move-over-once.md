# 0007. Funding leads move over once from Power BD

Status: accepted
Date: 2026-12-17

## Context

Power BD already tracks funding leads. Keeping two apps in step would need a sync between them.

## Decision

The funding leads move over once, for the trial. Each keeps a link to its Power BD record and isn't updated again. Power BD's `opportunity` type doesn't change.

## Consequences

- No sync to build or to trust.
- After the move, the two records can drift. The link shows where a lead came from.
