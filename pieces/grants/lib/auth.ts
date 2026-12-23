/**
 * The piece's connection: everything it needs to reach the world outside
 * the reactor. No AI provider is fixed in code. The connection names the
 * endpoint, the two models and what they cost, so the provider can change
 * without a release.
 *
 * The mail server's own sign-in is not here. It belongs to the connection
 * of the mail piece, which sends what Remind hands over.
 */
import { PieceAuth, Property } from "@powerhousedao/pieces-framework";

/** The connection's values, as a step reads them from `context.auth.props`. */
export type GrantsConnection = {
  modelEndpoint: string;
  modelKey: string;
  modelName: string;
  reviewerModelName: string;
  priceInEurPerMillion: number;
  priceOutEurPerMillion: number;
  reviewerPriceInEurPerMillion?: number | null;
  reviewerPriceOutEurPerMillion?: number | null;
  maxOutputTokens?: number | null;
  vaultUrl?: string | null;
  vaultKey?: string | null;
  vaultIntakeUrl?: string | null;
  vaultIntakeKey?: string | null;
  mailFrom?: string | null;
  appUrl?: string | null;
  erasureUrl?: string | null;
  erasureKey?: string | null;
};

const isWebAddress = (value: string) => {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
};

/**
 * The key the workflow seed stores until a person pastes a real one. The
 * check refuses it, so the connection shows what is missing before a job
 * fails on it. `scripts/lib/seed-workflows.mjs` stores the same text.
 */
export const PLACEHOLDER_MODEL_KEY = "local-open-mode";

/** What the check says while the model key is missing or still the seed's placeholder. */
export const MODEL_KEY_MISSING =
  "Paste your OpenRouter API key into “OpenRouter API key”. The AI jobs can't run without it.";

const isPrice = (value: number | null | undefined) =>
  value == null || (Number.isFinite(value) && value >= 0);

/** Why the connection can't be used, or null when it can. */
export function problemWith(connection: GrantsConnection): string | null {
  const key = connection.modelKey.trim();
  if (key === "" || key === PLACEHOLDER_MODEL_KEY) return MODEL_KEY_MISSING;
  if (!isWebAddress(connection.modelEndpoint)) {
    return "The model endpoint must be a web address that starts with http or https.";
  }
  if (connection.modelName.trim() === "") return "Name the main model.";
  if (connection.reviewerModelName.trim() === "") {
    return "Name the reviewer model.";
  }
  // A review by the model that wrote the draft would be no second opinion.
  if (connection.modelName.trim() === connection.reviewerModelName.trim()) {
    return "The reviewer must be a different model from the main one.";
  }
  const prices = [
    connection.priceInEurPerMillion,
    connection.priceOutEurPerMillion,
    connection.reviewerPriceInEurPerMillion,
    connection.reviewerPriceOutEurPerMillion,
  ];
  if (!prices.every(isPrice)) return "A price can't be negative.";
  const most = connection.maxOutputTokens;
  if (most != null && !(Number.isInteger(most) && most > 0)) {
    return "The most output tokens must be a whole number above zero.";
  }
  const vault = connection.vaultUrl?.trim() ?? "";
  if (vault !== "" && !isWebAddress(vault)) {
    return "The vault address must start with http or https.";
  }
  if (vault === "" && (connection.vaultKey?.trim() ?? "") !== "") {
    return "A vault key needs the address of the vault on the other server. For the vault on this Switchboard, leave both empty.";
  }
  const intake = connection.vaultIntakeUrl?.trim() ?? "";
  const intakeKey = connection.vaultIntakeKey?.trim() ?? "";
  if (intake !== "" && !isWebAddress(intake)) {
    return "The vault intake address must start with http or https.";
  }
  if (intake !== "" && intakeKey === "") {
    return "Give the vault intake its key too, or leave both empty.";
  }
  const from = connection.mailFrom?.trim() ?? "";
  if (from !== "" && !/^[^\s@<>]+@[^\s@<>]+$/.test(from)) {
    return "The sender must be a plain email address, such as grants@company.example.";
  }
  const app = connection.appUrl?.trim() ?? "";
  if (app !== "" && !isWebAddress(app)) {
    return "The app's address must start with http or https.";
  }
  const erasure = connection.erasureUrl?.trim() ?? "";
  if (erasure !== "" && !isWebAddress(erasure)) {
    return "The erasure address must start with http or https.";
  }
  if (erasure !== "" && (connection.erasureKey?.trim() ?? "") === "") {
    return "Give an admin's key with the erasure address. The server lets only an admin erase.";
  }
  return null;
}

export const grantsAuth = PieceAuth.CustomAuth({
  description:
    "The AI provider the jobs ask, the knowledge vault they read and give back to, who the daily reminder comes from, and how Clean up asks the server to erase a file. The endpoint must speak the chat completions format that most providers offer.",
  required: true,
  props: {
    modelEndpoint: Property.ShortText({
      displayName: "Model endpoint",
      description:
        "The full address that takes a chat completions request, such as https://provider.example/v1/chat/completions.",
      required: true,
    }),
    modelKey: PieceAuth.SecretText({
      displayName: "OpenRouter API key",
      description:
        "Paste your OpenRouter API key here, from openrouter.ai/keys. It is the one thing the AI jobs need. With another provider in Model endpoint, paste that provider's key.",
      required: true,
    }),
    modelName: Property.ShortText({
      displayName: "Main model",
      description: "The model that reads and drafts.",
      required: true,
    }),
    reviewerModelName: Property.ShortText({
      displayName: "Reviewer model",
      description:
        "A different model, which reviews what the main one drafted.",
      required: true,
    }),
    priceInEurPerMillion: Property.Number({
      displayName: "Price of input",
      description: "Euros for a million input tokens of the main model.",
      required: true,
    }),
    priceOutEurPerMillion: Property.Number({
      displayName: "Price of output",
      description: "Euros for a million output tokens of the main model.",
      required: true,
    }),
    reviewerPriceInEurPerMillion: Property.Number({
      displayName: "Reviewer's price of input",
      description:
        "Euros for a million input tokens of the reviewer. Left empty, the main model's price counts.",
      required: false,
    }),
    reviewerPriceOutEurPerMillion: Property.Number({
      displayName: "Reviewer's price of output",
      description:
        "Euros for a million output tokens of the reviewer. Left empty, the main model's price counts.",
      required: false,
    }),
    maxOutputTokens: Property.Number({
      displayName: "Most output tokens",
      description:
        "The longest answer a model may give. Leave empty unless the provider needs it.",
      required: false,
    }),
    vaultUrl: Property.ShortText({
      displayName: "Vault on another server: address",
      description:
        "Leave empty when the knowledge vault runs on this Switchboard: the jobs read it directly. Only for a vault on another Switchboard, give its knowledge graph address, such as https://vault.example/graphql/knowledgeGraph, and its key below.",
      required: false,
    }),
    vaultKey: PieceAuth.SecretText({
      displayName: "Vault on another server: key",
      description:
        "Leave empty when the knowledge vault runs on this Switchboard. For a vault on another Switchboard, a bearer token that may read it; it is never used to write.",
      required: false,
    }),
    vaultIntakeUrl: Property.ShortText({
      displayName: "Vault intake: address",
      description:
        "Leave empty when the knowledge vault runs on this Switchboard: Give back then uses the server's own PUBLIC_URL. For a vault on another one, its address, such as https://switchboard.example.",
      required: false,
    }),
    vaultIntakeKey: PieceAuth.SecretText({
      displayName: "Vault intake: key",
      description:
        "A bearer token of an account that may write to the vault drive and nothing else. It is used for nothing but adding a source through the vault's intake. Left empty, nothing is given back and the application says so.",
      required: false,
    }),
    mailFrom: Property.ShortText({
      displayName: "Reminder's sender",
      description:
        "The email address the daily reminder comes from. The mail server must accept it. Left empty, the Remind job fails on a day it has something to send.",
      required: false,
    }),
    appUrl: Property.ShortText({
      displayName: "App address",
      description:
        "The web address people open Grant Management at. The reminder links to it. Left empty, the reminder has no link.",
      required: false,
    }),
    erasureUrl: Property.ShortText({
      displayName: "Erasure address",
      description:
        "The GraphQL address of the Switchboard that holds the documents, such as https://switchboard.example/graphql. Clean up asks it to erase the personal files it deleted. Left empty, Now asks an admin to do it.",
      required: false,
    }),
    erasureKey: PieceAuth.SecretText({
      displayName: "Erasure key",
      description:
        "A bearer token of an admin of that Switchboard. It is used for nothing but asking to erase a deleted document.",
      required: false,
    }),
  },
  validate: ({ auth }) => {
    const problem = problemWith(auth);
    return Promise.resolve(
      problem === null ? { valid: true } : { valid: false, error: problem },
    );
  },
});
