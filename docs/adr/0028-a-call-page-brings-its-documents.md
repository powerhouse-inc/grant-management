# 0028. A call's web page brings the documents it links to

Status: accepted
Date: 2026-12-18

## Context

A person added a call by the link to its web page. The page became the call's one file, and the reading saw only the page. The funder's guide, forms and budget sheet, linked from that page, were never fetched, so details such as the funding rate stayed unknown. The specification says Suggest "adds the call's files" before it asks for a reading, but nothing turned a call's page into those files.

## Decision

- **The files processor adds them.** When `grants-files` fetches a call's file and it is a web page, it adds each document the page links to as a file of the call with `addCallFile`, before it reports the page's copy. Each new file's own `ADD_CALL_FILE` is then fetched like any other: the same address checks, size cap and timeout, and a failure recorded on the file.
- **The reading waits for them.** Read call starts only once every file has a copy or a problem, and the documents are on the call before the page's `setFileCopy`, so the reading sees the page and its documents together.
- **What counts as a document:** a link ending in `.pdf`, `.docx`, `.docm`, `.xlsx`, `.xlsm` or `.zip`, the kinds the readers take, and old `.doc` and `.xls` files (since 2026-12-18, see below). Pictures, pages and links that aren't http or https are left out. So are links in the site's header, navigation and footer, and hidden ones. Documents on another site count, because funders often keep their files elsewhere.
- **At most 15 from one page,** the first ones in the page's order. Fetching the page again takes the same first 15, so the limit holds.
- **Once each.** A link the call already has is skipped, and a document's id comes from its link.
- **No following further.** A file whose link names a document is never treated as a page, so a document's own links are never followed.
- **Only when the page is fetched by link** and the result is reported. Building the pages again from a stored copy adds nothing.

## Consequences

- A call added by link, a call Suggest has read, and a call whose files are fetched again ("Fetch the files", or Watch for a call with an open application) all get the page's documents. A document new on the page is added on the next fetch, and its first copy on a call already read asks for a new reading (ADR 0015).
- No call's files are fetched unless a person or Suggest added a file with a link to it, as before.
- A reading can now send many more pages to the model. The spending limit still holds; a very long call may need a size limit on what one reading sends.
- A link to a document without a file name ending, such as a download script, isn't recognised. A person adds that file on the Call screen.
- The processor writes `addCallFile` with the server's signature. The call's reducer checks nobody (ADR 0005), and `addCallFile` is open to jobs.

## Old Word and Excel forms

Added 2026-12-18, from an audit against the specification.

Old `.doc` and `.xls` files were left out, so a funder's form in an old format vanished without a word and nobody learned it existed. Now the page brings them like the other documents. The readers still don't read them (ADR 0008): the fetch keeps the copy, and the file gets the problem a person-added `.doc` or `.xls` gets, which asks for a DOCX, XLSX or PDF copy. The Call screen lists the file with that problem, and among the files the AI couldn't read, so a person can download the form, read it and add a copy. They count toward the 15, and no model or job changes.
