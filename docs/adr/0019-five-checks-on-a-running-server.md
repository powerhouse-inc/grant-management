# 0019. Five checks on a running Switchboard

Status: observed

Date: 2026-12-17

Evidence comes from previous local runs with invented data under development config 6.3.0-dev.27.

| #   | Check                                 | Observation                                                                                                                                                                                                                                                            |
| --- | ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Workflow and processor action signing | Workflow and processor actions were signed by Switchboard. Open mode allowed an unverified address. authEnforcement refused an untrusted signer. No verified wallet trial.                                                                                             |
| 2   | Stored PDF and grantsPage             | A processor stored a public test PDF and grantsPage read it. Local addresses were refused. @equals on spending month broke attachment schema compilation. Validation moved into the reducer and six schemas were rechecked. Authenticated download remains unverified. |
| 3   | Growth and indexing                   | Grew from 6 calls to 1,200. 1,194 creates in 331.4 s with six concurrent and zero failures. The last call indexed 150 ms after the last write. A follow-up checked every update and file response below.                                                               |
| 4   | Read call and spending                | The read call contacted a local stub and recorded spending. Live AI, mail, vault, and erasure untested.                                                                                                                                                                |
| 5   | Retractions                           | Open policy allowed RETRACT. With documentDecisions and authEnforcement plus explicit document deny, attempted retractions were rejected, including a workflow action. Admin overrides and real delegated signers unverified.                                          |

## Daily updates and file responses

In a local development check with six concurrent clients and invented calls, all 1,200 daily-update calls succeeded in 34.9 s, with a median latency of 143 ms and p95 of 169 ms. One outlier took 34.8 s. All 1,200 summaries and amounts were checked, and a 50-row query took 49 to 81 ms. The test helper erroneously advanced timestamps per action. Some file answers sorted before file entries. We recorded 27, then reran 1,173 `REQUEST_FETCH` calls with current timestamps, yielding 1,200 answers. Loopback was deliberately blocked, so no actual downloads occurred. This used the earlier check server. Restart time remains unmeasured.

## Implications

Before deployment, repeat the checks with verified wallet trials, authenticated download checks, live service testing, real delegated signers, admin override checks, and a timed restart.
