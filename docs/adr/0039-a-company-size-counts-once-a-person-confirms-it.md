# 0039. A company's size counts once a person confirms it

Status: accepted
Date: 2026-12-18

## Context

The specification has a person enter a company's size, with its source (§4.1). Find facts and Read evidence may propose a size, quoting the words that state it, such as an SME declaration. The coded check judged a call's conditions from any fact on file, confirmed or not. Size decides which calls a company may enter and at which rate, so a size a model misread could rule a company out of a call, or in, before anyone looked at it.

## Decision

A model may still propose a size, so the person has the value and its quote ready to confirm. The coded check judges a size condition only from a size a person entered or confirmed. When the only size on file is a model's proposal, the condition is not known, and its judgement says that a person hasn't confirmed the size yet.

Who made a fact comes from its `madeBy`, or, for a fact older than that field, from its source: a source a person gave means a person made it. A caller that gives neither keeps the earlier behaviour. The index that rules calls out per company stores `madeBy` with each fact.

Other facts are judged as before. A wrong figure in them is shown with its quote, and none of them decides eligibility as broadly as size.

## Consequences

- An unconfirmed proposal can't rule a company out of a call or in. The application lists the condition as not known until a person confirms the size.
- A company's rows in the rule-out index pick up `madeBy` on the company's next change. Until then, an older row judges a proposed size as before.
- Find facts and Read evidence are unchanged. Their size proposals now wait for a person, as the specification has it.
