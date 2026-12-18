# 0046. Suggestions start on

Status: accepted
Date: 2026-12-18
Supersedes: point 4 of ADR 0044, where suggestions started off

## Context

ADR 0044 let suggestions run before the test against past applications, but kept them off until a decider turned them on. In use, a new drive then showed "Suggestions are off" on Now, and the switch sat in a Settings part people didn't find. The owner's developer asked for suggestions to show from the start.

## Decision

A new drive's settings start with suggestions on. A decider can still turn them off in Settings, under "AI spending & suggestions". Settings still says they are on trial and haven't passed the test, and each suggestion is still checked by a person before anyone relies on it.

Only the initial state changes. A drive created before keeps what it has: its settings were created with suggestions off, and that state is stored, not read from the model again.

## Consequences

- Suggest and Translate run in the morning for every new drive, so a new drive spends AI from its first day. The monthly limit, €100 to start, still stops them.
- Now puts calls forward from the first morning after a company and a call are in the drive.
