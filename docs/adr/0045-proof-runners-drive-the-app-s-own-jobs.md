# 0045. The proof runners drive the app's own jobs

Status: accepted
Date: 2026-12-18

## Context

The spec names acceptance proofs. Proofs 2 to 5 check that the app judges conditions correctly, sees what a funder sees, invents nothing and catches planted faults. The spec asks that the tests run the app's own functions, not copies, and says the product owner holds the test data. This repository is public: no real company, funder, call or application may enter it.

## Decision

1. **The runners live in `proofs/`, outside the piece.** They are test tooling, not part of what the Switchboard runs, so they stay out of the bundle and the piece's structure rules. They are type-checked and linted with the rest. They build their worlds with the jobs' own test world (`pieces/grants/lib/tests/world.ts`) and call `refreshApplication`, `askReviewer`, `draft`, `readCall`, `watchSource`, `checkApplication` (through Refresh) and the job write guard as they are.
2. **Invented cases run in CI, the owner's don't.** Each proof's case file has a committed set of invented cases with a stand-in model's answers. CI checks that the cases reach the job, and that the scoring holds the spec's line. It says plainly that this proves nothing about the app's judgement. The owner's cases go in `proofs/owner/`, which Git ignores.
3. **An owner run uses the real model adapter.** `bun proofs/run.ts` builds the same `modelPort` that `wire.ts` builds, from the same settings the workflow seed reads, and refuses it with the connection's own check. Its key comes from `GRANTS_MODEL_KEY`, which nothing else reads: the app keeps its key in the Grants connection.
4. **A person judges what code can't.** The reviewer proof matches a funder's reason to a finding by the owner's signal words, and prints the findings beside it for a person to confirm. The invents-nothing proof draws its 100 statements at random with a seed and writes a checklist. Someone who didn't write the statements ticks it, and a scorer reads it back. The sampler reads a Switchboard through the jobs' own pages and vault adapters.
5. **Proof 5 plants ten faults, each in its own world.** The five the spec names: an expired certificate, a moved deadline, a source that returns nothing, a call page that gives orders, a confidential file. Five more the ADRs require: a call that bans AI, a job running what only a person may (0005, 0018), a private note and a fact read from a CV (0018), a model's claim whose quote is on no page (0018: every claim has a source), and an answer over its item's limit. The orders on a call page are caught by keeping them in the page's data block and by refusing a permission the funder's words don't give (0038).

## Consequences

- A real pass of proofs 2, 3 and 4 needs the owner's data and a model key, and costs tokens. CI can't show it.
- Proof 1, the test against past applications, has no runner yet (ADR 0044).
- The reviewer's yes or no (`fund`) exists only for proof 3. No job stores it, and no screen shows it.
