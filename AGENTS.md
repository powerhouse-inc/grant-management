<!-- powerhouse:begin — ph rewrites this block. Write project notes below the end marker. -->

# Powerhouse project

Before you write or change code, read the Powerhouse docs installed with this project, and follow them where other code or guidance in this repo differs. Start with `node_modules/@powerhousedao/ph-cli/dist/docs/README.md`, then read the pages it lists for your task.

Read that path directly with your file tool; searches skip `node_modules`. If the file isn't there, read the same path from the workspace root, or install dependencies.

<!-- powerhouse:end -->

## Project notes

- Read `CONTEXT.md` for the vocabulary and `docs/adr/` for the decisions before changing a model, a rule or a screen. `docs/architecture.md` shows how the parts fit.
- Build screens from `design-system/`. Read its `README.md` first. All screen text lives in one strings file, so a translation stays cheap.
- The product specification is private and this repository is public. Never commit the specification, company data, real people's names or anything about live applications. Tests and examples use invented companies, funders and calls.
- A reducer learns who acts from the action's signature, never from the input (`docs/adr/0005-reducers-check-who-signed.md`). A new operation on Grant Application or Grant Settings that only a person or a decider may run must check it in the reducer and be tested unsigned and signed by the server.
- The `Date` scalar takes a full ISO date-time. Store a day as midnight UTC, such as `2026-11-01T00:00:00.000Z`.
- Reducers can't read other documents or the clock. Every id and every time comes in the input.
- Keep every model prompt short, in the jobs and in the chat. Say a rule once, and leave out what code already enforces.
- Never show undo controls or call `write.undo` in this app, and never show a call's fit score.
- After a model change run `ph model check`, `npm run tsc`, `npm run lint` and `npm run test:coverage`. Reducer coverage stays at 95% or more.

## OpenRouter agents

When delegating UI work through OpenCode, include both `six-minds-design-skill` and `vercel-react-best-practices` in the assignment. This applies to every OpenRouter model, including DeepSeek, for UI reviews as well as implementation. Read both skills before making UI recommendations or edits. In the Powerhouse workspace they live under `../billing/.claude/skills/` in their respective `SKILL.md` files. For isolated agents, supply the instructions in the brief.

Check the six user needs and compare three layout options before choosing a design. Follow the applicable React guidance, reuse the design system and check desktop and phone layouts in light and dark themes. The project prohibition on undo controls still applies.
