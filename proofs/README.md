# Proofs

The runners for the spec's acceptance proofs 2 to 5 (ADR 0045). Beside them, the match cases measure whether a change to a prompt, a model or a rule helps. Each one drives the app's own jobs and checks — Refresh, Match, Review, Draft, Read call, Watch, the coded checks and the job write guard — through the ports the jobs run on. None of them copies the app's logic.

| Proof                        | What the app must do                                                                                             | Runner                                                                                           |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| 2. Judges conditions         | No condition judged wrong. "Not known" only when the fact isn't on file.                                         | `conditions.ts`, cases in `cases/conditions.json`                                                |
| 3. Sees what the funder sees | The real reasons of a declined application in the first three findings; 24 of 30 decided proposals called right. | `reviewer.ts`, cases in `cases/reviewer.json`                                                    |
| 4. Invents nothing           | 100 of 100 sampled statements say what their page says; every item answered or asked.                            | `statements.ts` (sampler, checklist, scorer, item check), `switchboard.ts` (reads a Switchboard) |
| 5. Catches planted faults    | All ten faults caught.                                                                                           | `planted-faults.test.ts`                                                                         |

## What CI checks

`npm run test` runs `*.test.ts` here with the rest. Proof 5 is complete in CI: its ten faults are invented and planted with the same stand-ins the jobs' own tests use.

Proofs 2, 3 and 4 run in CI on **invented** cases with a **stand-in model**. That checks the harness and the scoring rules. It proves nothing about the app's judgement: a real pass needs the owner's cases and a real model, run as below.

## Running a proof with the owner's data

The owner's cases go in `proofs/owner/`, which Git ignores except for its README. Never commit them, and never copy them into `proofs/cases/`.

A run with a real model reads the model settings the way the workflow seed does (`GRANTS_MODEL_ENDPOINT`, `GRANTS_MODEL_NAME`, `GRANTS_REVIEWER_MODEL_NAME`, the `GRANTS_PRICE_*` variables, `GRANTS_MAX_OUTPUT_TOKENS`, from the environment or `.env`) and the key from `GRANTS_MODEL_KEY`. The Grants connection's own check refuses an empty key or a reviewer that is the main model. Each run costs model tokens.

```bash
# Proof 2: one case per condition, the owner's answer marked (shape: cases/conditions.json)
bun proofs/run.ts conditions proofs/owner/conditions.json

# Proof 3: the declined application with its reasons, and the 30 decided proposals (shape: cases/reviewer.json)
bun proofs/run.ts reviewer proofs/owner/reviewer.json

# Match cases: calls the owner knows the answer to, each run three times (shape: cases/match.json)
bun proofs/run.ts match proofs/owner/match.json --runs 3

# Proof 4: sample 100 statements of the three applications, then give the file to someone who didn't write them
GRANTS_PROOF_TOKEN=… bun proofs/run.ts sample --url https://<switchboard>/graphql --applications <id>,<id>,<id> [--vault-drive <id>] [--seed 1]
bun proofs/run.ts score proofs/owner/statements.md
GRANTS_PROOF_TOKEN=… bun proofs/run.ts items --url https://<switchboard>/graphql --applications <id>,<id>,<id>
```

`--stand-in` runs proofs 2 and 3 and the match cases on the stand-in answers written in the case file, without a model. A proof that fails exits with 1.

### Writing the cases

- **Proof 2.** One case per condition: the company's facts, earlier awards and files as the app holds them, the condition as the call reading has it (with a `test` when code can judge it), and the owner's `answer`: the right outcome and whether the fact that decides it is on file. Put the words the condition stands on in `page`, if they say more than the condition. A case scores `NOT_KNOWN_ON_FILE`, which fails, when the app answers "not known" or "the signer declares it" though the owner marked the fact on file.
- **Match cases.** One case per call: its text, the company, the vault notes that matter, and the label the owner expects (`MATCH`, `NO_MATCH` or `UNSURE`), with any of the three questions they are sure of. About ten calls are enough. Run them before and after a change to `match.ts` or the model, and keep the better one. A case whose label changes between runs is named, since a shaky answer is no answer.
- **Proof 3.** One case per proposal: the call's items and criteria, the proposal's text by item number, the budget, and the funder's decision. The declined application also lists the funder's `reasons`, each with the `signals` — words a finding about that reason would use. The report prints the first three findings beside each reason: read them, since a signal word only suggests a match.
- **Proof 4.** The sampler draws statements the app wrote (never a person's) at random from the named applications, with a seed so it can be drawn again. Each comes with the text of the page it cites and whether the app's own quote test finds the quoted words there. The checker writes `yes` or `no` after each `Verdict:` and their name after `Checked by:`.
