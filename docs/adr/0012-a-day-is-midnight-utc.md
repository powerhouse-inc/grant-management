# 0012. A day is stored as midnight UTC

Status: accepted
Date: 2026-12-17

## Context

The platform's `Date` scalar refuses `2026-11-01` and takes a full ISO date-time.

## Decision

A field that holds a day, such as an issue date, an expiry date or a decide-by date, stores midnight UTC of that day: `2026-11-01T00:00:00.000Z`. Code that needs the day takes the first ten characters and never converts it to a local time. A fact's value is text, so a day there is `YYYY-MM-DD`.

## Consequences

- The day an application closes (`closedOn`) is a day too. Whoever closes it names today where they are as `closedOn`; an older action without one closes on the UTC day of its moment. The time it happened stays in the decision's `at`.
- A deadline with a time of day is a different thing: it is a `DateTime` with its time zone and a flag that says whether the time is known.
