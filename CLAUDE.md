@AGENTS.md

## Claude Code

- reactor-mcp tools are named `mcp__reactor-mcp__<tool>`.

## Agent skills

### Issue tracker

Track specs and issues in local Markdown under `.scratch/`, which Git ignores. See `docs/agents/issue-tracker.md`.

### Domain docs

Grant Management uses one context with a root `CONTEXT.md` and decisions in `docs/adr/`. See `docs/agents/domain.md`.

### Design system

Build every screen from `design-system/`. Read `design-system/README.md` first, and keep all screen text in the app's one strings file.
