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
    })
    .nullish(),
});

/**
 * Tokens of a text when the provider doesn't count them: one for every
 * three characters. That is more than most texts take, so the monthly limit
 * is reached early, not late.
 */
const guessTokens = (text: string) => Math.ceil(text.length / 3);

export function modelPort(
  connection: GrantsConnection,
  fetch: Fetch,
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
      const response = await fetch(connection.modelEndpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${connection.modelKey}`,
        },
        body: JSON.stringify({
          model: name(which),
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
          ...(connection.maxOutputTokens == null
            ? {}
            : { max_tokens: connection.maxOutputTokens }),
        }),
      });
      if (response.status < 200 || response.status >= 300) {
        // The body may repeat what was sent, so it stays out of the error.
        const refusal = refusalOf(response.status);
        if (refusal !== null) throw new ModelRefused(refusal, response.status);
        throw new Error(`The model endpoint answered ${response.status}.`);
      }
      const answer = Answer.parse(JSON.parse(await response.text()));
      const text = answer.choices[0].message.content;
      const price = prices(which);
      const tokensIn =
        answer.usage?.prompt_tokens ?? guessTokens(system + user);
      const tokensOut = answer.usage?.completion_tokens ?? guessTokens(text);
      return {
        text,
        model: answer.model?.trim() || name(which),
        costEur: (tokensIn * price.in + tokensOut * price.out) / 1_000_000,
      };
    },
  };
}
