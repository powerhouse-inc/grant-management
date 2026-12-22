# 0056. The company profile comes from the vault, and a person confirms it

Status: accepted  
Date: 2026-12-22

## Context

Suggest ranked calls against the facts on the Company screen. A new company has few, so nothing linked a call to what the company builds. The vault knows, but Suggest never read it.

## Decision

- **A profile has short lines** of three kinds: what the company builds, what it has done and what it plans. Each names the vault note it rests on, with the note's words, checked by code. Scopes of work feed it: delivered work as done, the rest as plans.
- **A job proposes, a person confirms.** The morning job proposes a profile when the notes behind it changed, and a person can ask for one. They correct, leave out or add lines before confirming. Only a person who may decide confirms, dismisses or leaves out a note, and the reducer checks the signature. Nothing uses a line before that.
- **A note can be left out** for good, so an internal one never comes back.
- **Suggest ranks calls with the confirmed lines,** and ranks again when the profile changes. A suggestion's reason names the line, in code's words around it. Draft and the match's plan use the lines too.
- One company has one profile. A second company that applies gets its own on its own document.

## Consequences

Each company costs one ask the first morning, and one more only when its notes change. A line whose note is kept from models is no longer sent.

This settles question 3 of the remaining work: scopes of work feed the profile, and a decider confirms it.
