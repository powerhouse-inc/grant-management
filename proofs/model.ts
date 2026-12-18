/**
 * The real model for a proof run with the owner's data. It is built the
 * way the app builds it: the model adapter `wire.ts` uses, from the same
 * settings the workflow seed reads (the `GRANTS_*` variables and `.env`),
 * with the key a person would paste into the Grants connection, and
 * refused by the connection's own check when something is missing.
 */
import { modelPort } from "../pieces/grants/lib/adapters/model-http.js";
import {
  problemWith,
  type GrantsConnection,
} from "../pieces/grants/lib/auth.js";
import type { ModelPort } from "../pieces/grants/lib/ports.js";
import { settingsFrom } from "../scripts/lib/seed-workflows.mjs";

/** The Grants connection the environment describes. The key comes from `GRANTS_MODEL_KEY`. */
export function connectionFrom(env: NodeJS.ProcessEnv): GrantsConnection {
  const settings = settingsFrom(env);
  return {
    modelEndpoint: settings.modelEndpoint,
    modelKey: env.GRANTS_MODEL_KEY?.trim() ?? "",
    modelName: settings.modelName,
    reviewerModelName: settings.reviewerModelName,
    priceInEurPerMillion: settings.priceInEurPerMillion,
    priceOutEurPerMillion: settings.priceOutEurPerMillion,
    reviewerPriceInEurPerMillion: settings.reviewerPriceInEurPerMillion,
    reviewerPriceOutEurPerMillion: settings.reviewerPriceOutEurPerMillion,
    maxOutputTokens: settings.maxOutputTokens,
  };
}

/** The model port, or an error that says what the connection lacks. */
export function realModel(env: NodeJS.ProcessEnv): ModelPort {
  const connection = connectionFrom(env);
  const problem = problemWith(connection);
  if (problem !== null) {
    throw new Error(
      problem.replace(
        "into “OpenRouter API key”",
        "into GRANTS_MODEL_KEY (or the “OpenRouter API key” of the connection)",
      ),
    );
  }
  return modelPort(connection, (url, init) => fetch(url, init));
}
