# 0003. A company's facts are one list

Status: built on; confirm before the first real document exists
Date: 2026-12-17

## Context

A company's facts could be typed fields, one per fact. Then a value has no room for where it came from, and a missing value can't become a question.

## Decision

Facts are a list. Each has a key, a value kept as text, a source and, once a person agrees, who confirmed it. The reducer checks that a value fits its key: a size is one of four words, a country is two capital letters, a day is `YYYY-MM-DD`, a figure is a number of zero or more.

## Consequences

- We lose typed fields and gain a source on every value.
- Code that needs a number parses the text. The rules in code do this in one place.
- Changing to typed fields later needs a migration.
