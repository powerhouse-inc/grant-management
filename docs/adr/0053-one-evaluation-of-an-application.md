# 0053. One evaluation of an application

Status: accepted  
Date: 2026-12-22

## Context

Two jobs judged the same conditions. Refresh asked a model with a few notes found by the company's name, and Match asked again with its own searches. One screen could say "not known" and "met" about the same condition.

The match check had weak spots of its own. It read our summary of the call and not the call. It took no uploaded file, no scope of work and no public code. One ask decided. A condition nobody had recorded showed as a red NO MATCH, although nothing spoke against the company.

## Decision

- **Match is the only evaluation.** Refresh judges by code and asks no model. A match's answers fill the list of conditions too. What a person settled stands, then what code tested, then the match.
- **The check reads the call's own pages**, the company's readable files, the scopes of work its first ask picks, and what GitHub says in public about the company's repositories. A scope of work counts as a plan, except for what it marks delivered. A note a newer one replaces, or another disputes, is weak: it can't prove an answer by itself.
- **Three verdicts.** NO MATCH when an answer speaks against the company. NOT SURE YET, in amber, when nothing does and something is unproven. MATCH when all are met. Code derives the verdict from the answers. No prompt asks for one.
- **A second ask tries to disprove the answers.** One it disproves becomes unproven, and the card shows the argument against it.
- **Every answer has a fixed shape:** the outcome, why, how strong the proof is, the next step, and quotes that code checks. A gain for the company must name a product or planned work of ours, with every word of the name in the record it quotes. When proof falls short, the reasoning on fit and gain stays on the card with what it lacks.
- **Prompts are short.** A rule is said once, and what code enforces isn't said at all. `proofs/match.ts` runs calls with a known answer several times, so a change to a prompt is measured.

## Consequences

A check asks a model three or four times and costs one to two US cents. The values and fields are additions to v1, so stored matches still load, and an older one shows that it had no second check.

More calls come out as "not sure yet" than before. That is honest: the card names what would settle each doubt, and a fact added on the Company screen often does.
