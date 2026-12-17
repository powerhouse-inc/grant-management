# 0008. Files are read with packages, not server tools

Status: accepted
Date: 2026-12-17

## Context

The app reads the text of PDF, DOCX, XLSX and HTML files, and writes zip files. A job on the server reads a call's files. The drive app in the browser reads a form a person uploads. Both must get the same text from the same file, because a quote is checked against the page it names.

The app could call tools installed on the server instead, such as `pdftotext` or LibreOffice. Then the browser couldn't read a file at all, and every server would need the same tools in the same versions.

## Decision

Use three packages from the project's dependencies. All three take and give bytes, and run the same in Node and in a browser.

- **`unpdf` for PDF.** It is PDF.js packed to run without a worker file and without native code. It gives the text of each page in the order the page draws it, where each line ends, how wide each gap is, and what a person typed into a form's fields.
- **`fflate` for DOCX, XLSX and zip.** A DOCX or XLSX file is a zip of XML files. `fflate` unpacks and packs zips in one synchronous call, has no dependencies and is small. The XML is read by a small reader of our own in `kit/files/xml.ts`, since the app only needs the text and a few attributes.
- **`node-html-parser` for HTML.** It builds a tree without a browser's DOM, so the same code runs in a job.

Packages that were not chosen:

- `pdfjs-dist` used directly needs one build for Node, another for the browser, and a worker file that the app must serve.
- `mammoth` turns a DOCX into HTML, which is more than the app needs.
- `exceljs` and SheetJS are large and do much more than read the values a sheet shows.
- `jszip` does the same as `fflate` with more code, and only asynchronously.
- `cheerio` and `jsdom` are larger, and `jsdom` is made for Node. The browser's own `DOMParser` doesn't exist in a job.

All reading goes through `editors/grant-management/kit/files/`. Other code imports that folder and never the three packages, so a package can be swapped in one place.

## Consequences

- A scanned file without text can't be read. `readFileText` says so, and a person enters its items or its facts by hand. A scanned page among typed ones comes back as an empty page, so the page numbers still match the file.
- Old `.doc` and `.xls` files aren't read. The app asks for a DOCX, XLSX or PDF copy.
- A file is known by its bytes first and by its name second, so a DOCX that is named `.doc` is read.
- A PDF gives one string per page. A DOCX gives one page, because a Word file has no pages until it is printed. An XLSX gives one page per visible sheet, starting with the sheet's name.
- A wide gap in a line of a PDF, a cell of a Word table and a cell of a sheet are each separated by a tab. A count in one column and an amount in the next are then not read as one number.
- An XLSX formula gives the value the file saved for it. A number is shown rounded as its format shows it, without thousands separators, and a date as `2026-11-01`. Hidden sheets are left out.
- HTML text leaves out scripts, styles and elements the page itself marks as hidden. Text hidden by a rule in a style sheet is still read, since no style sheet is loaded.
- Text that isn't UTF-8 is read as Windows-1250, the older encoding of Slovenian pages.
- A zip built from the same files in the same order has the same bytes on every run and in every time zone, so a package can be compared by its hash.
- PDF.js is about 2 MB before it is minified. The drive app loads it the first time it reads a PDF.
- A password-locked PDF, a damaged file and a file of an unknown kind each come back with a reason and no pages. `readFileText` never throws.
