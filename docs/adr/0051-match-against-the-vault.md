# 0051. Check the match against the vault

Status: accepted, with its verdict rule and searches replaced by [ADR 0052](0052-a-match-asks-whether-both-sides-gain.md)  
Date: 2026-12-21

## Context

Fit orders suggestions. Its hidden score cannot tell a decider which conditions the company meets or what is missing. A decider needs a quick answer on one application and a way to check the evidence behind it.

## Decision

Store a model's proposed **Match** on the application. It has no score and says nothing about the chance of winning. Go or no-go remains the decider's choice. Keep the existing judgements and reading check separate.

- The call reading supplies the funder's terms, including item quotes. If the call has not been read, the automatic check skips it and a requested check reports `NOT_READ`. The company's readable facts and the knowledge vault in Settings supply the evidence about the applicant. A first ask plans searches by theme from the reading. The job adds searches for the company, combines the rankings and takes up to sixteen distinct readable notes under ADR 0050, sending up to 5,000 characters of each. No vault means a failed check.
- A second ask explains each applicable item and the purpose for the applicant's role. Code checks quotes on the pages sent and takes titles and document ids from the material. A fact is labelled FACT because a person can supply it without a vault note or call. The source of a fact is retained so chat can withhold the whole match if that file or note later becomes private. A call alone cannot prove something about the company.
- Code walks the current items. Missing or ambiguous answers and unsupported findings on any item count as unclear. MATCH requires every condition met or very likely met and a purpose that suits the work. Otherwise the verdict is NO MATCH with actions that could close the gaps. Requirements describe what can be supplied and criteria describe strengths and weaknesses. Neither changes the verdict.
- Both asks use `askModel` for JUDGE (ADR 0016 and 0018). Either ban stops the check. No decision allowing drafting is needed. Each ask counts against the spending limit and goes in the AI log. A ban on the application removes the match. Chat explains a readable match first, respects its own stricter read rules (ADR 0020) and can ask for a check. It cannot write the outcome.
- The application workflows start on `SET_CALL` and `REQUEST_MATCH`. A third starts on `RECORD_READING` and lists open applications of that call in the same drive without a verdict, a problem or a pending request. It gives each check its own step. Before asking the model, workers send `CLAIM_MATCH` and read back the winning id. The first claim lasts for the 30-minute step limit. A new request supersedes it. Any listed person can request another check. Results carry the company, role and request time so a late answer cannot clear a newer request. A change of applicant company clears the result. A different role, a changed call version or a failed reading shows a warning and a new check is offered. Changes confined to company facts or notes need a manual recheck.
- The piece allows only jobs to report results. Switchboard signs with an app key and may omit the user or leave the address empty. The reducer accepts that signature and still accepts a signed address outside the people list. It refuses unsigned reports and listed people for both claims and results. The model has no trusted server address. The host must verify signatures and restrict writes, and the job identity must stay off the list (ADR 0005). The match, problem, request time and claim are nullable additions in v1, as with write-back. An old document without them behaves as unchecked.

## Reaching an existing installation

Each new workflow names the first Grants piece version that offers it in `since`. The application triggers date from `0.0.9` and the reading trigger from `0.0.10`. Before moving any pins, the seed records the existing Grant workflows' exact versions, including renamed workflows. When all are older than the introduction, it creates the missing workflow and logs its name and introduction version. A current, newer or unknown pin prevents automatic restoration. The first run still builds the full plan.

Only `subgraphs/grants/auto-seed.ts` forces at startup. With `GRANTS_PUBLISHER_KEY` set it restores the whole plan on every start (ADR 0048). Without that key, `hosts/switchboard/plugins/grants-workflows.js` runs without force on local `ph vetra` and hosts built from this repository.

The host plugin and manual runs without `--force` use the `since` rule. If a run stops after moving pins but before creating new workflows, the updated pins make those workflows look previously offered. Run the seed again with `--force` to create them. Switching new workflows on still follows the seed's turn-on setting.
