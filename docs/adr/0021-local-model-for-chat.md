# 0021. A model on the person's own machine for the chat agent

Status: accepted
Date: 2026-12-17

## Context

Power BD and Billing let a person connect the chat agent to a model they run themselves, an OpenAI-compatible server on their own machine (llama.cpp, Ollama, LM Studio) or elsewhere. Grant Management's chat had the server gateway and an OpenRouter key, but no local model option, so a team using a local model could not use the agent.

## Decision

- Add a per-person local server store in `kit/chat/local-model.ts`, next to the existing key and choice stores, with the same base-url normalisation, model-list discovery (`GET <base>/models`), model search and optional key handling as Billing.
- Offer **Connect your own model** in the chat Set-up: presets for this computer (`http://127.0.0.1:8080/v1`), Ollama and LM Studio, plus another address. The server is tried before it is kept; the person picks a model from its list or types one when the server lists none.
- Keep the strict transport rule: the key goes only to that server's `/chat/completions` (and `/models`) as a bearer header, never in a request body or error; requests are refused for any other URL.
- Plain http is accepted only for this machine (`localhost`, `*.localhost`, `127.0.0.1`, `[::1]`, `0.0.0.0`); any other address needs https, since the conversation (records included) would otherwise cross the network unencrypted. A kept server that breaks this rule is dropped when read.
- When a local server is chosen it answers the chat regardless of the server gateway or OpenRouter key; switching back clears the conversation and keeps the person's switches, view and spot. Removing the server returns to the default answerer.
- Keep a pass-through (`scripts/local-model-proxy.mjs`, port 8081) for local servers without CORS headers, and explain the CORS failure (`OLLAMA_ORIGINS`, LM Studio's Enable CORS, or the pass-through command). It listens on 127.0.0.1 only, forwards to an http or https target, and answers only requests whose Origin is one the person named: a request with another Origin, or none (another program on the machine), is refused. The page trusts what answers on port 8081 only as far as a process on the person's own machine; it uses the pass-through only for a server on this machine that it fronts, and only after a model list comes back through it.
- Show honest disclosure: local endpoints keep messages and readable data on this machine; any other address names its host.

## Consequences

- A person can test and use a local model without a server key or OpenRouter key, and their saved local servers and chosen model are remembered in this browser.
- Changing the answerer clears the conversation, so a previous model's history never goes to another server.
- Mixed-content and Private Network Access rules still apply to a hosted https Connect calling an http localhost server; the setup hints name the CORS settings or pass-through to use.
