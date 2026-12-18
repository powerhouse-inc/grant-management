/**
 * The model port, over HTTP. It speaks the chat completions format, which
 * most AI providers offer, and takes everything else from the connection:
 * the endpoint, the key, the two model names and their prices. It sends
 * text and nothing else. A request has no tools, so a model can call none.
 *
 * Only `wire.ts` builds it, and only `ask-model.ts` calls the port.
 */
import { z } from "zod";
import type { GrantsConnection } from "../auth.js";
import {
  type ModelChoice,
  ModelFailed,
  type ModelPort,
  ModelRefused,
  refusalOf,
} from "../ports.js";
import type { Fetch } from "./http.js";

const Answer = z.object({
  model: z.string().nullish(),
  choices: z
    .array(z.object({ message: z.object({ content: z.string() }) }))
    .min(1),
  usage: z
    .object({
      prompt_tokens: z.number().nullish(),
      completion_tokens: z.number().nullish(),
      /** What the request cost, when the provider says (OpenRouter: in US dollars). */
      cost: z.number().nonnegative().nullish().catch(null),
    })
    .nullish(),
});

/** OpenRouter tells a request's cost when asked; other providers may refuse the field. */
const tellsCost = (endpoint: string) => {
  try {
    return new URL(endpoint).hostname.endsWith("openrouter.ai");
  } catch {
    return false;
  }
};

/**
 * Tokens of a text when the provider doesn't count them: one for every
 * three characters. That is more than most texts take, so the monthly limit
 * is reached early, not late.
 */
const guessTokens = (text: string) => Math.ceil(text.length / 3);

/** How long one request may take. A long call's part is read in about a minute. */
export const MODEL_TIMEOUT_MS = 180_000;
/** How often a request is sent at most, when the failure may pass. */
const TRIES = 3;
/** How long to wait before the second and the third try. */
const WAITS_MS = [2_000, 10_000];
/** The longest wait, whatever the service asks: a job mustn't sit for an hour. */
const LONGEST_WAIT_MS = 30_000;

/** Statuses that may pass on their own: no time, a conflict, a rate limit, a server error. */
const passes = (status: number) =>
  status === 408 ||
  status === 409 ||
  status === 425 ||
  status === 429 ||
  status >= 500;

/** OpenRouter and others answer 400, not 404, for a model name they don't know. */
const UNKNOWN_MODEL = /model/i;
const NOT_KNOWN =
  /not (a )?valid|not found|does not exist|no endpoints|unknown/i;

async function namesUnknownModel(response: { text(): Promise<string> }) {
  try {
    const body = await response.text();
    return UNKNOWN_MODEL.test(body) && NOT_KNOWN.test(body);
  } catch {
    return false;
  }
}

/** The wait a Retry-After header asks for, in milliseconds, or null. */
function retryAfter(header: string | null): number | null {
  if (header === null) return null;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  const at = Date.parse(header);
  return Number.isNaN(at) ? null : Math.max(0, at - Date.now());
}

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

export function modelPort(
  connection: GrantsConnection,
  fetch: Fetch,
  /** Waits between tries; tests pass one that doesn't. */
  wait: (ms: number) => Promise<void> = sleep,
): ModelPort {
  const name = (which: ModelChoice) =>
    (which === "REVIEWER"
      ? connection.reviewerModelName
      : connection.modelName
    ).trim();
  const prices = (which: ModelChoice) =>
    which === "REVIEWER"
      ? {
          in:
            connection.reviewerPriceInEurPerMillion ??
            connection.priceInEurPerMillion,
          out:
            connection.reviewerPriceOutEurPerMillion ??
            connection.priceOutEurPerMillion,
        }
      : {
          in: connection.priceInEurPerMillion,
          out: connection.priceOutEurPerMillion,
        };

  return {
    name,
    async complete({ which, system, user }) {
      const body = JSON.stringify({
        model: name(which),
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        ...(connection.maxOutputTokens == null
          ? {}
          : { max_tokens: connection.maxOutputTokens }),
        ...(tellsCost(connection.modelEndpoint)
          ? { usage: { include: true } }
          : {}),
      });
      for (let tried = 1; ; tried++) {
        const last = tried >= TRIES;
        const pause = (asked: number | null = null) =>
          wait(Math.min(asked ?? WAITS_MS[tried - 1], LONGEST_WAIT_MS));
        let response: Awaited<ReturnType<Fetch>>;
        try {
          response = await fetch(connection.modelEndpoint, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${connection.modelKey}`,
            },
            body,
            signal: AbortSignal.timeout(MODEL_TIMEOUT_MS),
          });
        } catch {
          // No answer in time, or the connection broke.
          if (last) throw new ModelFailed(null, true);
          await pause();
          continue;
        }
        if (response.status < 200 || response.status >= 300) {
          // The body may repeat what was sent, so it stays out of the error.
          const refusal =
            refusalOf(response.status) ??
            (response.status === 400 && (await namesUnknownModel(response))
              ? "MODEL_NOT_FOUND"
              : null);
          if (refusal !== null) {
            throw new ModelRefused(refusal, response.status);
          }
          if (!passes(response.status)) {
            throw new ModelFailed(response.status, false);
          }
          if (last) throw new ModelFailed(response.status, true);
          await pause(retryAfter(response.headers.get("retry-after")));
          continue;
        }
        let answer: z.infer<typeof Answer>;
        try {
          answer = Answer.parse(JSON.parse(await response.text()));
        } catch {
          // A broken or cut answer from the service, not from the model.
          if (last) throw new ModelFailed(response.status, true);
          await pause();
          continue;
        }
        const text = answer.choices[0].message.content;
        const price = prices(which);
        const tokensIn =
          answer.usage?.prompt_tokens ?? guessTokens(system + user);
        const tokensOut = answer.usage?.completion_tokens ?? guessTokens(text);
        const priced =
          (tokensIn * price.in + tokensOut * price.out) / 1_000_000;
        // The provider's own figure counts when it gives one (ADR 0044). A
        // dollar is counted as a euro, so the limit is reached early, not late.
        const told = answer.usage?.cost ?? 0;
        return {
          text,
          model: answer.model?.trim() || name(which),
          costEur: Math.max(told, priced),
        };
      }
    },
  };
}
