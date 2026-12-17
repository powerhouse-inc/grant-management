# 0019. Five checks on a running Switchboard

Status: observed

Date: 2026-12-17

Evidence comes from previous local runs with invented data under development config 6.3.0-dev.27.

| #   | Check                                 | Observation                                                                                                                                                                                                                                                            |
| --- | ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Workflow and processor action signing | Workflow and processor actions were signed by Switchboard. Open mode allowed an unverified address. authEnforcement refused an untrusted signer. No verified wallet trial.                                                                                             |
| 2   | Stored PDF and grantsPage             | A processor stored a public test PDF and grantsPage read it. Local addresses were refused. @equals on spending month broke attachment schema compilation. Validation moved into the reducer and six schemas were rechecked. Authenticated download remains unverified. |
| 3   | Growth and indexing                   | Grew from 6 calls to 1,200. 1,194 creates in 331.4 s with six concurrent and zero failures. The last call indexed 150 ms after the last write. Only 3 of 120 file answers appeared at one sampling point. No final backlog, daily update, or restart results.          |
| 4   | Read call and spending                | The read call contacted a local stub and recorded spending. Live AI, mail, vault, and erasure untested.                                                                                                                                                                |
| 5   | Retractions                           | Open policy allowed RETRACT. With documentDecisions and authEnforcement plus explicit document deny, attempted retractions were rejected, including a workflow action. Admin overrides and real delegated signers unverified.                                          |

## Implications

Before deployment, repeat the checks with verified wallet trials, authenticated download checks, live service testing, real delegated signers, admin override checks, final backlog and restart runs.
