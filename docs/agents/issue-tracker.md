# Local Markdown issue tracker

Keep one folder per feature in `.scratch/<feature>/`. Put the specification in `spec.md` and give each ticket its own file under `issues/`, starting at `01-short-title.md`. Include a `Status:` line near the top. Append dated updates under `## Comments`.

To publish a work item, create its local file. To retrieve a ticket, open the requested path or look up its number in the feature folder. No hosted tracker is connected.

`.scratch/` is not tracked by Git. The product specification is private, and this repository is public, so the specification, company data and anything about live applications stay there. Copy a decision into a numbered record under `docs/adr/` once it is made, without the private detail.

Triage labels are words on a ticket's `Labels:` line. `ready-for-agent` means a ticket needs no more triage.
