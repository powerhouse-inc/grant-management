# 0004. All grant documents live in one drive

Status: accepted
Date: 2026-12-17

## Context

The specification leaves open whether calls live in their own drive or with the company's documents. Switchboard creates one Grant Management drive for the app, and the app is designed like Power BD: a drive app opens its own drive and keeps its documents there.

## Decision

Sources, calls, settings, companies, evidence and applications live together in the single Grant Management drive on the server. Screens read calls through the subgraph, and write to them straight on the server, signed by the person. No extra drive is created.

## Consequences

- An application refers to its call by id and copies what its reducer needs, because a reducer can't read another document.
- The drive is opened and set up by the app; a new drive needs no calls-drive step.
- If one drive becomes too large for a phone, calls can move out later with one change of drive.
