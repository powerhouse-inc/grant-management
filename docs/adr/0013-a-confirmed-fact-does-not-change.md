# 0013. A confirmed fact doesn't change

Status: accepted; fills a gap in the specification
Date: 2026-12-17

## Context

People and jobs set facts with the same operation, and the Company reducer can't tell them apart. The specification names an error for a confirmed fact that differs, without saying what it compares.

## Decision

Once a person has confirmed a fact, setting a fact changes nothing about it. The same value under the same id does nothing, source included. A different value is refused, whether it comes under the same id or as a new fact about the same thing: the same key and year, and the same label when the key is "other". The same value under a new id is added as another, unconfirmed fact. To correct a confirmed fact, a person removes it and sets a new one.

## Consequences

- A job can never overwrite what a person agreed to.
- A job that finds a different value can't record it as a fact. Showing such a disagreement to a person is not built.

## Correcting a fact, and who found it

Added 2026-12-17, while fixing how the Company screen saves facts.

- **Saving an unchanged fact sends nothing.** The screen compares the key, year, label and value, and whether the person changed the source. A confirmed fact saved unchanged stays confirmed.
- **A confirmed fact is corrected in one step.** `setFact` takes an optional `replaces`: the id of a fact the new one corrects, confirmed or not. The reducer removes that fact and adds the new one, unconfirmed. A replacement that differs from another confirmed fact about the same thing is still refused. Removing first and then setting still works, as before.
- **A fact says who found it.** A fact has `madeBy`, MODEL or PERSON, and `edited`. `setFact` takes an optional `madeBy`; the screen sends PERSON. Left out, a source other than PERSON means a model, so jobs need no change and older facts without `madeBy` read the same way.
- **A model's value stays the model's after a person changes it.** When a person sets a fact over one a model found, by its id or through `replaces`, the fact keeps `madeBy: MODEL` and gets `edited: true`. The screen shows "Found by AI" and "Edited by a person", as it does for AI text in an application. `edited` doesn't name the person: the Company reducer checks nobody (ADR 0005), and a job signs as the server.
- **The source stays unless the person gives another.** Changing only the value keeps the source a model cited, its page and its words, so the person can check the value against them. A person can cite a web page or a page of an evidence file instead of their own word.
- **A search for facts says how it ended.** `finishFacts` takes an optional time and outcome: FOUND with a count, NOTHING_FOUND, NOTHING_TO_READ, NOTHING_MISSING, or STOPPED with a short reason code. The company keeps it in `factsOutcome` until the next `requestFacts` empties it. Without a time and an outcome it stays empty, as for searches before this was kept.

Why not a new version: every new field and input is optional, and a missing one reads as before.

## A person's own value is confirmed when they save it

Added 2026-12-18, from walking the first-run flow.

A person who types a company's name, or adds a fact of their own, agrees with it by typing it. The screen used to save it unconfirmed, so the same person then had to confirm their own value. Now the screen sends `setFact` and `confirmFact` together when the value is the person's own: a new fact, or one whose `madeBy` is PERSON. A value a model found stays unconfirmed after a person edits it, so it is still checked against the source the model cited. Jobs are unchanged: a job never confirms.
