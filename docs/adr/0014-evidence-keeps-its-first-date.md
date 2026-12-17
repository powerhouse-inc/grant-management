# 0014. Evidence keeps the date its first file was added

Status: accepted; fills a gap in the specification
Date: 2026-12-17

## Context

A personal file that no application ever used is deleted twelve months after it was added. If replacing the file reset that date, replacing it would put off the deletion for as long as someone kept doing it.

## Decision

Setting a file records the date only the first time. A different file empties what was read from the old one and keeps the date.

## Consequences

- A wrongly labelled file is uploaded again as new evidence, which starts its own period.
