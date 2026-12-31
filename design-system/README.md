# Grant Management design system

[Open the interactive preview](index.html) · [Light](index.html?mode=light) · [Dark](index.html?mode=dark) · [Foundations](index.html#foundations) · [Components](index.html#components) · [Six Minds audit](COGNITIVE-AUDIT.md)

Open `index.html` directly from disk in a browser. The preview includes the local Inter Variable font, Lucide icons and fictional records. It works completely offline. Select **Reset** to restore the starting data. Closing the tab clears edits. The person switcher at the top (Tomasz, Nadia, Marta) is a preview control only.

## Grant Management inside Connect

[Full workspace in light mode](index.html?view=app&mode=light) · [Full workspace in dark mode](index.html?view=app&mode=dark)

The far-left rail simulates Connect, showing Grant Management alongside other Connect apps, Connect home, the Renown profile and appearance settings. The live drive app renders only the Grant Management sidebar and workspace inside Connect.

- **Sidebar** holds the five screens: **Now**, **Calls**, **Applications**, **Company** and **Settings** at the bottom. Collapse it to the labelled icon rail with the panel button or `Ctrl/Cmd + \`. The live app sizes it by its own frame, not the window, since Connect's rail takes 58 px from a 640 px window up: the whole sidebar from 900 px, the rail (84 px, each screen's name under its icon, counts on the icon) from 640 to 899 px, and below 640 px a drawer opened from the menu button. A press of the panel button wins while the frame stays in the same range ([`lib/sidebar.ts`](../editors/grant-management/lib/sidebar.ts)). On a phone, upright or on its side, the app has the whole screen: a swipe to the right or the menu button brings the drawer in from the left with Connect's bar of apps, and a swipe back, a tap beside it, **Back** or `Escape` takes both away ([`phone/`](../editors/grant-management/phone/phone-sidebar.ts), the same files in every app). What stands at the lower edge of the screen adds `--gs-edge`. The offline preview still switches to its drawer at a 760 px window.
- **Top bar** shows the current screen, the active company, **Add call** (link or PDF/DOCX file) and **Full view**. Full view hides the design browser chrome. Press the same button or `Escape` to leave Full view.
- **Person switcher (preview only)** switches between Tomasz Kowalski (`May decide`), Nadia Okafor (`May decide`) and Marta Silva (`Prepares only`) so you can inspect decider guardrails without leaving the browser.

## Read Now

The four counts show open applications, overdue decisions, funder requests and unanswered questions. Select a nonzero count to open the applications list or move focus to the matching work. **Coming up** opens the record for each date. Below the priority task, **Decisions** collects the calls and results awaiting judgment. **Follow-up** groups requests, questions and evidence. On a phone the date list and service notices follow those two groups.

The preview starts with a populated team. The live app also guides a new team through adding a decider, creating the shared calls drive if needed and choosing a company.

## Ask the agent

The top bar's **Ask the agent** button (`.gm-chat-entry`, with the agent's gradient mark `.gm-agent-mark`) opens a per-person conversation. By default it fills the workspace as a **full view**: the conversation in `.gm-chat-view__main` and **Set-up** beside it in `.gm-chat-view__side` (a sheet below 760 px, opened from the `⋯` button). **Open beside** moves the same conversation into a docked side panel (`.gm-chat`), which stays open across screens and floats over narrow viewports. The app holds one conversation per tab: each view places the held DOM (`.gm-chat__held`, the stack's `ChatPanel` styled through its `ph-chat-*` hooks with `--gm-*` tokens) into a slot (`.gm-chat__slot`).

Set-up holds the connection card: the server's OpenRouter key for an admin, the person's own key kept in this browser when the server offers no service, or a model they run themselves. **Connect your own model** offers this computer (`http://127.0.0.1:8080/v1`), Ollama, LM Studio or another OpenAI-compatible server, tries its `/models` list, lets the person pick a model, and keeps the server per person in this browser. A local server without CORS headers can be reached through `scripts/local-model-proxy.mjs` (`.gm-server`). Auto-approve is each person's own choice, off until they turn it on; with it off every write waits on the approval card. The header line `.gm-chat__reads` and the Set-up card show which drive and which knowledge vault (chosen in Settings) the agent reads. Vault citations use the purple chip and "From the vault" row styles. The rules live in `editors/grant-management/kit/chat/`; the chat adds nothing to the five screens. In the offline preview on the **Screens** page, **Ask the agent** opens the same interface with a fictional conversation, approval card, key card and Set-up ([`chat.tsx`](chat.tsx)).

## Walk through one complete application

This walkthrough takes one fictional call from a suggestion on **Now** to a recorded result. Start as **Tomasz Kowalski** (the default preview person) or click **Reset** first.

1. **Open a suggestion on Now.** Find the suggested call under **Decisions** and select **Open** on **Green Workshop Equipment Grant** (Iberian Innovation Board, rolling call with no deadline, €24,000 own share of €60,000).
2. **Check the reading on Call.** The reading panel starts as a yellow card (`Unconfirmed call reading`). Read the summary, rolling deadline, own share and numbered condition with its quoted words. Change the **AI rule** if needed, then select **Confirm reading** (or **Correct reading** to edit and confirm).
3. **Record a Go decision.** Under **Go or no-go decision**, write a short reason (for example, `Covers Lisbon bench upgrade within Q1 budget`) and select **Decide Go — start application**. Notice the permanent-record note: there is no undo. Select **Open application** inside the green Go callout.
4. **Answer the question and confirm every item on Application.** In **Items we must send**, answer the one highlighted question (`Equipment list and workshop site`) and select **Save answer**. Select **Confirm item** on both rows so zero unconfirmed items remain.
5. **Build the package and record submission.** Under **Package and submission**, select **Build package**. Once built, select **Record submission**. The stage tracker updates to **Submitted** with today's date.
6. **Record the funder's result.** Select **Record result** (or first try **Record funder request** to test the **Answering a request** stage). Choose **Funded** or **Not funded**, enter the awarded amount if funded, and select **Save**. The stage tracker finishes on **Decided · Funded** (or **Decided · Not funded**).

You can also try two other built-in cases:

- **AI-banned overdue decision:** On **Now**, open the pinned **Civic Craft & Open Hardware Fellowship** call. AI is banned by the funder, so AI drafting and AI review controls are absent and a reminder sits beside text fields.
- **Partner handoff:** On **Applications**, open **Cross-Border Battery Recycling Corridor**. Because Linden Grid Systems Lda applies as **Partner**, the submitted stage reads **Handed to the lead**.

## The five screens

| Screen      | First decision                                                               |
| ----------- | ---------------------------------------------------------------------------- |
| Now         | What needs my attention first before anything else?                          |
| Call        | Can we win this call as this company, and should we go or no-go?             |
| Application | Which open question, unconfirmed item or blocking finding is next?           |
| Company     | Are our company facts confirmed and our evidence files valid and private?    |
| Settings    | Who may decide, what may AI read, which sources work and what is the AI cap? |

## Theme and palette

The palette grows from the green of the logo. Green carries emphasis: the main button, links, selection and the focus ring. Surfaces carry a faint green cast in light and a deep green-black in dark. A status keeps its own hue and always a labelled icon, so "confirmed" (a pale leaf-green badge) is never mistaken for the main button (solid brand green). The build checks 54 text and outline pairs for contrast in each theme.

The [Foundations](index.html#foundations) view shows Light and Dark side by side. Select any swatch to copy its hex value. Always use semantic `--gm-*` tokens rather than raw hex values.

| Use                          | Token                      | Light                 | Dark                  |
| ---------------------------- | -------------------------- | --------------------- | --------------------- |
| Canvas                       | `--gm-canvas`              | `#F2F7F4`             | `#0B1310`             |
| Surface                      | `--gm-surface`             | `#FFFFFF`             | `#141D19`             |
| Rail and inset card          | `--gm-rail`                | `#F6FAF8`             | `#101815`             |
| Soft control fill            | `--gm-soft`                | `#E9F1ED`             | `#1F2C26`             |
| Unconfirmed surface          | `--gm-unconfirmed`         | `#FFF5D3`             | `#342B0D`             |
| Quiet text on unconfirmed    | `--gm-unconfirmed-muted`   | `#6A5520`             | `#D9CC9F`             |
| Label on unconfirmed (ink)   | `--gm-unconfirmed-tag-ink` | `#5A3900`             | `#2A2005`             |
| Label on unconfirmed (fill)  | `--gm-unconfirmed-tag`     | `#FFDC85`             | `#F2C661`             |
| Primary text                 | `--gm-text`                | `#16211C`             | `#EEF5F1`             |
| Secondary text               | `--gm-muted`               | `#50615A`             | `#B2C4BB`             |
| Divider line                 | `--gm-line`                | `#DBE6E0`             | `#2C3B34`             |
| Input border                 | `--gm-field`               | `#6C7D75`             | `#7F958A`             |
| Primary action               | `--gm-primary`             | `#136F4E`             | `#41CF94`             |
| Text on primary action       | `--gm-on-primary`          | `#FFFFFF`             | `#06201A`             |
| Primary action hover         | `--gm-hover`               | `#0C573C`             | `#66DCAB`             |
| Link and active outline      | `--gm-link`                | `#0E6848`             | `#70DCAF`             |
| Selected surface             | `--gm-selected`            | `#DCF2E7`             | `#173B2D`             |
| Focus ring                   | `--gm-ring`                | `#12805A`             | `#50D69D`             |
| Neutral badge (ink / bg)     | `--gm-slate` / `-bg`       | `#45564E` / `#E8EFEB` | `#CAD8D1` / `#27342E` |
| Active / code (ink / bg)     | `--gm-blue` / `-bg`        | `#175BB5` / `#E8F2FF` | `#9ACAFF` / `#193858` |
| Unconfirmed / cap (ink / bg) | `--gm-amber` / `-bg`       | `#7D4C00` / `#FFF0C9` | `#FBD27C` / `#3F3211` |
| Confirmed / met (ink / bg)   | `--gm-green` / `-bg`       | `#2A6A1E` / `#E3F5D8` | `#A8E58C` / `#21391B` |
| Banned / blocking (ink / bg) | `--gm-red` / `-bg`         | `#AC302C` / `#FFEBE9` | `#FFA9A3` / `#4A262B` |
| AI / request (ink / bg)      | `--gm-purple-ink` / `-bg`  | `#643CAF` / `#F0EAFF` | `#D1B4FF` / `#382955` |

Shared accent tokens: `--gm-brand` (`#157F59`), `--gm-progress` (`#329DFF`), `--gm-success` (`#4FC86F`), `--gm-warning` (`#FFA132`), `--gm-destructive` (`#EA4335`), `--gm-purple` (`#8E55EA`).

The [Grant Management icon](app-icon.svg) is a 512 &times; 512 tile with 68-unit corners on an emerald green gradient (`#1EA070` to `#0F6148`), a white application sheet and a gold check seal (`#FFD25C`).

## Layout and interaction rules

- **Typography and numbers.** Use `Inter Variable` with a system fallback. Use tabular figures (`font-variant-numeric: tabular-nums`) for euro amounts, item numbers and dates. Never display a fit score or anything that reads as a chance of winning.
- **Grid and touch targets.** Space layouts on a 4 px grid (`--gm-1` to `--gm-12`). Default controls are 40 px tall and step up to 44 px on coarse pointers and viewports 600 px or narrower.
- **Confirmed vs unconfirmed.** The card that holds something a person has to check is a plain yellow sheet (`.gm-unconfirmed`) with a solid label and its action on it. It has no outline. Use it on that card only: a card that merely repeats unconfirmed facts stays plain and carries the badge.
- **Depth by tone.** The page is the canvas, a card is the surface, and a part inside a card is a well (`--gm-rail`) without an outline. Never put an outlined card inside another. No line in the app is dashed or dotted, which a test checks.
- **Deleting.** A button that deletes is quiet red text on a page. It turns solid only where a person confirms it in a dialog.
- **Deadlines.** Show both the funder's time zone and our time zone (`Funder time` and `Our time`). When a call gives only a date, show `time not given`. When a call is rolling, show `no deadline`.
- **AI rules and permanence.** When a funder bans AI, hide AI drafting and AI review actions and show a reminder beside every text field. An AI-written statement stays marked `Written by AI` even after a person edits it.
- **Vault links.** A vault note or source is a link with the book icon that opens the vault app in this window (Connect's navigation), never a new tab; a modified click is the browser's. Without a vault its title stays plain text.
- **Long lists are tables.** A list that can pass about ten cards (a call's items, criteria and conditions, an application's items, the parts going to the vault) is an `ExpandableTable` (`editors/grant-management/ui/ExpandableTable.tsx`, `.gm-xt`): one line per entry with the facts to scan in columns, and the name as a toggle (`aria-expanded`, `aria-controls`) that opens the unchanged card in a full-width row under it. Every entry starts closed and its card is built only while open; a link to one entry opens it through the table's `reveal` handle and focuses its toggle. In a workspace of 700 px or less the lines stack, name first, with no sideways scroll.
- **Sources and limits.** Failed or empty sources stay visible on Now and Settings with when they last worked; they never show as "no new calls". Show the monthly AI spend in euros (starting cap €100), not percentages.
- **Privacy defaults.** New evidence files default to `Confidential`. Selecting `Not confidential` opens an explicit confirmation step before accepting the change.
- **No undo.** Never render undo buttons or call `write.undo`. Record reasons for decisions, turned-down suggestions, missed grants and dismissed findings. If an operation is undone outside Grant Management in revision history, flag it on Now.
- **Keyboard, dialogs and motion.** Use native `<dialog>` elements with visible 3 px focus rings (`--gm-ring`) and return focus to the opener on close. Respect `prefers-reduced-motion: reduce`.
- **Responsive breakpoints.** The live app's frame decides the sidebar: a drawer below 640 px, the labelled icon rail below 900 px, the whole sidebar from 900 px (the offline preview uses a 760 px window for its drawer). Inside the workspace container, two- and three-column grids and tables stack at 700 px and below.

## Files and regeneration

| File                                                                  | Responsibility                                                                                                                          |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| [index.html](index.html)                                              | Offline entry page loading the local stylesheets and `showcase.js`                                                                      |
| [tokens.css](tokens.css)                                              | Scoped `--gm-*` tokens for color, type, spacing, radius, focus and motion                                                               |
| [tokens.json](tokens.json)                                            | Generated shared defaults and light/dark token maps                                                                                     |
| [strings.ts](strings.ts)                                              | Single source for all screen copy so translation stays cheap                                                                            |
| [vocabulary.ts](vocabulary.ts)                                        | Tones and Lucide icons for all domain enums, with their labels and descriptions from `strings.ts`                                       |
| [components.tsx](components.tsx) and [components.css](components.css) | Badges, buttons, segments, dialogs, callouts, citations, deadlines, rows, findings and the file preview, where Word files show as pages |
| [shell.tsx](shell.tsx) and [shell.css](shell.css)                     | Connect preview rail, Grant Management sidebar, top bar and responsive drawer                                                           |
| [screens.tsx](screens.tsx)                                            | Interactive Now, Call, Application, Company and Settings screens with fictional data                                                    |
| [showcase.tsx](showcase.tsx) and [showcase.css](showcase.css)         | Design browser, theme switch, Foundations, Components and Guidance views                                                                |
| [build.mjs](build.mjs)                                                | Type-check (`tsc`), 23 contrast checks per theme, `tokens.json` export and Bun bundle                                                   |
| [app-icon.svg](app-icon.svg)                                          | Grant Management 512 &times; 512 SVG mark                                                                                               |
| [assets/](assets/)                                                    | Local Inter Variable font, sample rail icons and third-party license notices                                                            |
| [COGNITIVE-AUDIT.md](COGNITIVE-AUDIT.md)                              | Six Minds audit, three concepts considered, decisions and usability test plan                                                           |

Run the build from the repository root:

```sh
node design-system/build.mjs
```

The script type-checks `design-system/tsconfig.json`, checks 23 foreground-to-background contrast pairs in both Light and Dark themes, verifies both themes define the same keys, writes `tokens.json`, and bundles `showcase.js` with Bun.

## Using the system in Connect

1. **Wrapper and token prefix.** Wrap the drive app root in `.grant-management` and scope all custom properties under the `--gm-` prefix. Import `tokens.css` and `components.css` in the package stylesheet layer so styles never leak into Connect's host chrome.
2. **Host theme inheritance.** With no `data-theme` attribute, `.grant-management` inherits Connect's `.dark` class automatically and resolves shared surface roles from Connect's `--card`, `--foreground`, `--primary`, `--primary-foreground`, `--border` and `--background` tokens (falling back via `light-dark()`). Reserve `data-theme="light"` and `data-theme="dark"` for side-by-side comparisons in the offline showcase.
3. **One drive app, no per-document editors.** Per [ADR 0011](../docs/adr/0011-one-drive-app-no-document-editors.md), Grant Management ships as one drive app in `editors/grant-management/` serving the five screens across the six document models. Render only the Grant Management sidebar and workspace; let Connect own the outer rail, profile and global appearance.
4. **Keep strings in one file.** Reuse `strings.ts` (or mirror its structure in `editors/grant-management/`) so every label, notice and dialog prompt stays in one place for future translation. Chat copy lives under `strings.chat` in the app's strings file.
5. **Never rely on UI controls for authorization.** The preview's person switcher and disabled buttons illustrate decider rules, not security. In the live app, every decider and person check runs inside the document reducers using the action's signature ([ADR 0005](../docs/adr/0005-reducers-check-who-signed.md)), and calls are read from the `grants` subgraph while company data syncs in the company drive ([ADR 0004](../docs/adr/0004-calls-in-their-own-drive.md)).
