# 0009. The app has a repository of its own

Status: accepted; changes the specification's proposal
Date: 2026-12-17

## Context

The specification proposed building inside the Power BD repository. The project was started as its own repository instead.

## Decision

Grant Management is the package `@powerhousedao/grant-management` in its own repository, published like Billing: a public package on the Powerhouse registry with the manifest listing its models, its drive app and, later, its processors, subgraph and configuration.

## Consequences

- Code the specification points to in Power BD, such as its server writes and its sensitivity check, is not importable here. This app writes its own or depends on a published package.
- The repository is public under AGPL-3.0, so the specification, company data and anything about live applications stay out of Git (0010).
