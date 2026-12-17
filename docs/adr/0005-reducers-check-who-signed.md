# 0005. Reducers check who signed

Status: accepted; one check on a running server is still open
Date: 2026-12-17

## Context

Some operations are a person's decision: go or no-go, the AI rule, recording a submission. Server permissions decide who may write to a drive, but they don't tell a job from a person, because a job writes with the server's access.

## Decision

- The server signs what a job writes. A reducer reads the signer from the action's context, never from the input.
- Grant Application and Grant Settings hold a people list. An operation that only a person may run checks that the signer is on the list. One that only a decider may run checks that the signer may decide. Both throw `NotAllowed`.
- On the other four types the reducer checks nobody. The piece writes through one function with a fixed list of job operations, and the drive's write access does the rest.
- A field that records who did something is filled from the signature.

## Consequences

- An unsigned action, and one signed by the server, can't make a person's decision. Each such operation is tested both ways.
- The server needs its own identity. If it is signed in with a person's account, its jobs pass as that person.
- Switchboard signed job writes in the [local checks](0019-five-checks-on-a-running-server.md). Open mode also accepted an unverified signer claim. Reducer checks depend on the host verifying the signer.

- Known limit: the platform's undo takes back an operation without calling the reducer. The app never shows undo controls and never calls `write.undo`.
