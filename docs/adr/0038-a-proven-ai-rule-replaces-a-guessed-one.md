# 0038. A proven AI rule replaces a guessed one

Status: accepted
Date: 2026-12-18
Amends: [0015](0015-choices-in-the-call-model.md)

## Context

A job could only make a call's AI rule stricter: BANNED, then NOT_STATED, then DISCLOSE, then ALLOWED. NOT_STATED is what a reading records when it finds no rule, and it counts as stricter than DISCLOSE. On a real call, the first reading found nothing, and a later reading quoted the funder's form, which asks applicants to declare AI use. The quoted DISCLOSE was ignored without an error, so the call stayed "Not stated" and drafting stayed blocked until a person noticed. The same order let a ban that no words proved replace a rule a person had set.

## Decision

`setCallAiRule` weighs proof before strictness:

- A rule the funder's words prove (a source with words) replaces one no words prove, whatever the two are.
- A rule no words prove never replaces a proven one.
- Between two proven rules, or two unproven ones, only a stricter one replaces the held one, as before.
- A rule a person set stays, except against a proven ban. A ban no words prove is a model's guess, and the person's rule stands.

## Consequences

- A reading that missed the rule no longer holds it against a reading that found it. A weak re-reading can't undo a proven rule.
- Stored operations replay through the new reducer. A call whose proven rule was ignored gets it on its next write, and a guessed ban that replaced a person's rule gives the rule back. Both are the intended corrections.
- A job can still loosen a guessed rule only with the funder's words, which a person can check on the page.
