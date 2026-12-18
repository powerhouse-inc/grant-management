# 0033. A fetch keeps the better copy, and Watch closes only what is gone

Status: accepted
Date: 2026-12-18

## Context

Review found six ways the file fetches and Watch damaged stored data.

- A fetch again kept any 200 answer. A "not found" page served for a PDF's link, a file now without text, or a file of another kind replaced a good copy, its pages were deleted, and the next reading dropped that file's items.
- A copy with other bytes asked for a new reading of a call already read. A call page whose bytes change every day (a token, an advert) had every open call read again each morning.
- A `SET_FILE_COPY` the processor couldn't send was never sent again. The file had no copy and no problem for good, and the reading waited for it.
- Watch created a call, then wrote its source's id with the rest. When that write failed, for example on a portal link that isn't a web address, the call was created again every morning.
- A weaker list from the model closed the calls it left out, and the saved fingerprint kept them closed. An empty middle page from the portal did the same.
- Linked documents were told apart by their whole link, so a signed or `?v=2` link added up to 15 new files at every fetch, each asking for a reading.

## Decision

- **Read before storing.** A fetch reads the new file before it stores it. When the call holds a copy with text, a new file that can't be read, has no text, or is of another kind (`kind` in the `files` table) is not stored: the copy and its pages stay, and the file gets a problem such as "Fetched again, the file has no text, so the copy we hold is kept." The next good fetch clears it.
- **Same words, same copy.** Pages are compared with spacing collapsed, page by page. When they match, nothing is stored, and the held copy is reported again, so the fetch request closes and `copiedAt` moves.
- **`setFileCopy` says whether the text is new.** Optional `newText`: the copy has text, and it differs from the copy we held. Given, it decides: new text asks for a reading on a call already read, or whose reading is asked for or under way (`readAskedAt` set), and forgets a person's mark on the file. The same copy again, once its pages are known, brings nothing new, so a report sent twice asks once. An upload's first pages are new text, so a reading made before they arrived is made again. An operation without `newText` does exactly what it did.
- **A lost report is sent again.** The processor remembers what each report it sent should show. A delivered state that doesn't show it yet is older than what it knows, so that file is left alone: no second fetch or report. A report it couldn't send is tried again on a delivery at least `RECHECK_MS` later. Every call operation it handles, now also `REQUEST_READING`, settles every file of the call, and a file whose call lacks what the `files` table holds gets it sent from the row. That also covers a report lost before a restart.
- **One document, one file.** A link is compared without its query and fragment (`documentKey`), and a linked file's id comes from that. A call gets at most 15 linked files, counted across fetches.
- **Watch names a new call first.** It writes `externalId` and `sourceId` in a write of its own, before anything else, so a call half made is found on the next run, finished, counted as added, and records no changes. A blank call with the same name, left when even that write failed, is taken up instead of making another. A link must be an absolute http or https address and a portal day a day on the calendar; otherwise it is left out, never the call.
- **Watch closes only what is gone.** A call is closed only on a good, whole list that leaves it out, and only when the source no longer shows it: a web page's links (`shown`) keep a call open. When the answer left out an open call that is still linked, the fingerprint isn't saved, so the page is read again the next morning. A portal list that stops before its total, at an empty page or after 40 pages, records `FAR_FEWER`: its calls are added and brought in step, and none is closed. Without a total, the reader goes on until a page comes back short.

## Consequences

- No new model version: `newText` is an optional input, and stored operations replay as before.
- A funder that changes a file's kind at the same link keeps our old copy, with the problem showing. A person adds the new file.
- Words that change every day, such as a date printed on the page, still count as new text.
- Two documents whose links differ only in the query, such as `?lang=en` and `?lang=sl`, are taken as one. A signed link that expires keeps the link first seen; when it fails, the copy we hold stays.
- A page that keeps the link of a call it no longer announces keeps that call open; its dates or a person close it. While such a call is open, the page goes to a model every morning.
- After a restart, a stale operation delivered again may send a report a second time. The reducer takes the same copy twice without a second reading.
- A first fetch has nothing to compare with, so a "not found" page served for a new file's link is still taken. A person sees its text in the file's pages.
- The new problem sentences are stored and shown as they are, like the other fetch problems.
