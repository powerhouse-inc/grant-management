# 0050. AI reads the vault with the reader's own access

Status: accepted
Date: 2026-12-21
Supersedes: [0006](0006-a-vault-note-needs-every-topic-approved.md), and the topic rule where ADRs 0020, 0027 and 0043 apply it

## Context

ADR 0006 opened a vault note to AI only when a decider had approved every one of its topics. In use it kept most of a working vault closed: most notes carry two or three topics, so approving the obvious ones opened few notes, and the chat answered that the vault held nothing about the company when it held a great deal. Approving topic after topic to get an answer was a chore people worked around.

Two things the rule guarded are settled elsewhere. The team chooses the model itself, a local one or any provider through its own API key, so whether vault text may go to a model is a choice made with the model. And the vault already decides who may read it: the Switchboard shows each caller only what that caller's access to the vault drive allows.

## Decision

AI reads the vault named in Settings fully, with the reader's own access, and the app adds no topic rule of its own.

- **The chat** runs the vault's tools in the browser, signed in as the person asking. Whatever the vault shows that person reaches the model: notes, maps of content, scopes of work and the links between them. A person the vault refuses gets no vault tools, as before.
- **The jobs** read the vault as the workflow's publisher. They still take only knowledge notes approved or in review (ADR 0027), since they cite notes.
- **Kept from models still holds.** A document or a text a person keeps from models in Settings is withheld from the chat's answers and refused to the jobs, inside the vault as elsewhere. Files keep their own rules: unlabelled, confidential and personal files, CVs and employment forms are never read.
- **Settings shows the vault choice only.** The topic list, the counts of notes each topic opens and the question of what happens to approved topics when the vault changes are gone.
- **The Grant Settings model is unchanged.** `approveTopic`, `withdrawTopic` and `approvedTopics` stay, so documents that used them still replay. Nothing reads them, and the screen no longer offers them.

## Consequences

- Everything the vault shows a reader can reach the chosen model. A team that keeps sensitive notes in its vault keeps them from models in Settings, limits who may read the vault, or uses a local model.
- The chat no longer reads the vault's whole index before each message to build a list of readable notes, so an answer starts sooner.
- Find facts, Draft and Refresh can use every note a search returns, so they find company facts the topic rule used to hide.
- The vault's own tools decide what they show: they leave archived notes out unless asked.
