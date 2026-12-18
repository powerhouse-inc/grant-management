# 0029. A reading sends a bounded part of a call, in pages of a bounded size

Status: accepted; the one-ask bound and the order are replaced by [0030](0030-a-long-call-is-read-in-parts.md)
Date: 2026-12-18

## Context

Since a call's page brings the documents it links to (ADR 0028), one reading can send a model a million characters: the page, forms, contract templates and a long strategy from another site. Each of the two asks of Read call sent all of it. The answer came back cut short or malformed, the reading ended `BAD_ANSWER`, and Now said nothing needed a person.

Three more things made readings weak:

- A Word file, a web page, a plain text or a sheet was stored as one "page", sometimes of 240,000 characters. A quote's page number said nothing, and no reading could send part of such a file.
- A call's web page kept the site's menus, footer, cookie notice and sign-in dialog as text.
- Many quotes were thrown away as "not on the page" when they were. A model leaves out a call's footnote marks such as `[6]`, and writes `1.4.2027` for `1. 4. 2027`. Items were also thrown away whole when one optional detail, such as a limit or a test, had the wrong shape.

## Decision

- **Pages of a bounded size.** `readFileText` cuts the text of a Word file, a web page, a plain text and each sheet into pages of at most 5,000 characters (`PAGE_MOST`), at a paragraph break where it can. A PDF keeps its own pages, so a page number matches the printed one.
- **A call's page without the site.** A web page read as a file leaves out the site's header, navigation, footer, search, cookie notice and hidden dialogs. A header or footer inside the page's main content, article or section stays. A page that is nothing but those parts keeps all its text.
- **At most 240,000 characters per ask** (`READING_MOST`, about 70,000 tokens). Read call sends, in this order: the files a person added and the call's own page, the documents on the call's own site, then documents from other sites; within each, the shorter file first. A file that doesn't fit whole sends the first pages that fit. Both asks get the same material.
- **The call says what wasn't read.** `recordReading` and `failReading` take an optional `leftOut` list: each file sent in part or not at all, with how many of its first pages were sent. The call keeps it in `leftOut`. The Call screen lists those files and asks a person to add what matters by hand.
- **The call says why a reading failed.** `failReading` takes an optional `why`, the job's code such as `BAD_ANSWER` or `NO_ITEMS`, and the call keeps it in `readingProblem`. A reading that succeeds, or that will be tried again, empties it.
- **Now shows a failed reading.** A call whose reading failed, with no newer request and an open application, is a `READING_FAILED` item on Now, with the reason in plain words and a way to the call. It counts with the requests to try again, and can be the one thing first.
- **Quotes are checked for what a reader calls the words.** `quoteIsOnPage` ignores white space, list marks, hyphens and dashes, quotation marks and footnote marks, takes words left out with an ellipsis when each part (at least 8 characters) is on the page in order, and finds words that run on from a page onto the next on the page they start on. It also ignores the full stop, comma, semicolon or colon a quote starts or ends with: a model cutting one line from a list ends it with a full stop where the list has a comma. A different letter, digit or other punctuation inside the quote is still a different text.
- **A bad detail drops the detail, not the item.** A condition's test or group, a required item's form, limit, unit, copies, age or formats, and a criterion's points and threshold become empty when the model gave them in the wrong shape. A run reports quotes not on their page, items of the wrong shape and repeated numbers apart.

## Consequences

- No new model version: `leftOut`, `readingProblem` and both input fields are optional, so older calls read as having left nothing out and no problem (as for `modelProblem`, ADR 0024).
- Files already stored as one long page keep it until they are fetched or read again.
- A long call could still lose conditions that sat only in the pages left out. ADR 0030 reads such a call in parts, merged by item number and text, and lets a person mark a left-out file as checked by hand.
- More white space is ignored in quotes, so `35` matches `3 5`. Letters, digits and their order still count.
