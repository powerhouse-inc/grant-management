# 0004. Calls live in their own drive

Status: accepted
Date: 2026-12-17

## Context

There are far more open and upcoming calls than a phone should load, and a company drive syncs to the phone.

## Decision

Sources and calls live in a Grant calls drive on the server only. Settings, companies, evidence and applications live in a company drive. Screens read calls through the subgraph, and write to them straight on the server, signed by the person.

## Consequences

- An application refers to its call by id and copies what its reducer needs, because a reducer can't read another document.
- Cheap to change: one drive would also work.
