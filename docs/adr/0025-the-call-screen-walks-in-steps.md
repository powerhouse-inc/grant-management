# 0025. The Call screen walks a person through steps

Status: accepted
Date: 2026-12-18

## Context

The Call screen showed every panel at once: the reading, history, dates and files, who applies, conditions, required items, scoring criteria and the decision, with a section menu to jump between them. Walking the flow, a person couldn't tell what to do next, and three status lines about the reading contradicted each other. The feedback asks that people be led step by step, without being overwhelmed.

## Decision

The body of the Call screen is three numbered steps. Only the current step is open (`StepSection` in the design system):

1. **Check the call**: the reading, dates and files. Done when a person confirmed the current reading.
2. **Check that we can apply**: the AI rule, who applies, conditions, required items, criteria. Done when every condition that applies is judged. A call with no conditions at all isn't done: the summary asks the person to add them by hand, or to open step 3 if the call has none.
3. **Decide**: what we did the last times, then go or no-go. Done once the application leaves Considering.

The rules are in `lib/call/steps.ts`:

- The first step not done is current.
- A decision taken marks every step done.
- Each folded step says in one line where it stands or what it needs.
- A person can open any step. A folded step stays mounted, so typed text survives.
- Opening the screen on the decision (from Now) opens step 3.
- The summary card stays beside the steps as the at-a-glance view.
- The request notices stay above the steps.
- The section menu is gone.

## Three layouts compared

- **Numbered steps, one open** (chosen): it shows progress and the next micro-decision, and lets an expert jump between steps.
- **Tabs per section**: a familiar pattern, but it hides progress and order.
- **A full-screen wizard**: focused, but it traps a person who needs to look back at the call while deciding.
