# 0022. Findings and file problems are stored in English and said from codes

Status: accepted
Date: 2026-12-17

## Context

All screen text lives in one strings file, so a translation stays cheap. The coded checks of an application and the reasons a file couldn't be read were sentences written in code, in `kit/rules` and `kit/files`. Jobs store those sentences in documents, and the grants piece can't import the screen's strings file. A coded finding's id also rests on its sentence (`codedFindingId`), so a dismissed finding stays dismissed.

## Decision

- **A coded finding carries its code and its values.** `CodeFinding` gains `params`: the item's number, the file's name, the days, the amounts and so on. Its `text` is still the English sentence, made from the same values by `sayFinding` with `FINDING_WORDS`. The stored sentence is byte for byte what it was, so no finding id changes.
- **A screen says a finding from its strings.** `findingSentence(finding, words)` makes the sentence from the strings file when the finding carries its values, and falls back to the stored sentence for one that doesn't, such as a finding read from a document.
- **A personal file is never named in a finding.** `RuleEvidence` gains `personal`. For a personal file the sentence says "A personal file", because a finding stays in the application after the file is deleted. Its file name is still read for the format check.
- **A file problem is found by its sentence.** The reading stores one of the sentences in `kit/files/problems.ts`. `problemCode` finds its code, and the Company screen says it from the strings file. A sentence from elsewhere shows as it is.
- **The English in code doesn't change.** A change to a sentence in `FINDING_WORDS` would change the ids of its findings, so the screen's words go in the strings file instead.

## Consequences

- The English of each sentence is written twice: once in code, for what jobs store, and once in the strings file, for screens. A translation changes only the strings file.
- Findings stored before this carry no values and show in English until the checks run again.
- A caller that passes `personal` for a personal file changes that finding's sentence, and so its id, once.
- The refresh job used to hide a personal file's name by passing "A personal file.pdf" as its name. It now passes the plain name with `personal`, so the stored sentence says "A personal file" without the extension. Open findings about personal files get new ids once, at the next refresh; one dismissed before then shows again and is dismissed again.
- For a personal file the checks leave the name out of the finding's values too, so no screen can name it from them.
