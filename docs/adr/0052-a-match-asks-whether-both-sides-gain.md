# 0052. A match asks whether both sides gain

Status: accepted; its verdicts are extended by [ADR 0053](0053-one-evaluation-of-an-application.md), and its rule on money is replaced by [ADR 0057](0057-the-money-is-a-gain.md)  
Date: 2026-12-21

## Context

ADR 0051 gave MATCH only when every condition and the call's purpose were met. In use this said NO MATCH for the wrong reasons.

- A call's reading lists steps among its conditions, such as creating an account or installing a tool. No note can prove a step nobody has taken yet, so each counted as a gap.
- The purpose was judged by what the company already has. A company that could build what the grant wants failed because the project didn't exist.
- The card didn't say whether the company fails something or the evidence is only silent.

The question a decider asks is another one: can our technology deliver what this grant wants, and do both sides gain from it?

## Decision

- Three questions replace the purpose. **Fit**: can the company's technology deliver what the grant wants and work with what the funder runs or requires? The answer names the parts of the technology, what each would do and what would still have to be built. **The funder's gain** and **the company's gain** follow, and money alone is no gain for the company. The model judges what the company could build with what it has. That the project doesn't exist yet is no gap. Fit and the company's gain need evidence about the company. The funder's gain may rest on the funder's own words, since fit already shows the company can deliver it.
- A condition can be **to do**: a step, a promise or a choice about the project that any applicant can still make. It needs no evidence and never decides the verdict. The screen lists it as something to do. A condition that tests a fact about the applicant, such as its country or its size, can't be to do, and code refuses it.
- MATCH requires all three questions met and every condition met or to do. A condition nobody could confirm still gives NO MATCH. The card says which it is: "You don't meet" or "We couldn't confirm".
- Four fixed searches first find up to six notes on the company's products, architecture, backend, frontend and identity. The planning ask reads those with the call, so it can search for the company's own products by name along with what the grant needs from each. Its searches add up to eighteen notes. Each search first gives its own best note, so a general overview found by every search leaves room for notes on one part of the technology.
- The match job tells steps from conditions, not the reading. Calls already read need no new reading, and the call's own list keeps everything the funder wrote.

## Consequences

The new kinds of reason and the new outcome are additions to the values in v1, so stored matches still load. A match with a purpose reason was made under the old rule. The card says so and offers a new check. Nothing checks it again by itself, since that would spend without anyone asking.

A company with no recorded facts often gets NO MATCH because a condition can't be confirmed. The card names the missing fact, and adding it on the Company screen and checking again settles it.
