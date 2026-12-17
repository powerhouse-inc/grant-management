/** A stand-in for the network: it records each request and answers from a list. */
import type { Fetch } from "../adapters/http.js";

export type Sent = {
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: string;
};

export type Canned = {
  status?: number;
  body?: string | Uint8Array;
  headers?: Record<string, string>;
};

export function net(...answers: (Canned | Error)[]) {
  const sent: Sent[] = [];
  const fetch: Fetch = (url, init) => {
    sent.push({
      url,
      method: init.method,
      headers: init.headers ?? {},
      ...(init.body === undefined ? {} : { body: init.body }),
    });
    const next = answers.shift();
    if (next === undefined) return Promise.reject(new Error("No answer left."));
    if (next instanceof Error) return Promise.reject(next);
    const bytes =
      typeof next.body === "string"
        ? new TextEncoder().encode(next.body)
        : (next.body ?? new Uint8Array(0));
    const headers = new Map(
      Object.entries(next.headers ?? {}).map(([name, value]) => [
        name.toLowerCase(),
        value,
      ]),
    );
    return Promise.resolve({
      status: next.status ?? 200,
      headers: {
        get: (name: string) => headers.get(name.toLowerCase()) ?? null,
      },
      text: () => Promise.resolve(new TextDecoder().decode(bytes)),
      arrayBuffer: () =>
        Promise.resolve(
          bytes.buffer.slice(
            bytes.byteOffset,
            bytes.byteOffset + bytes.byteLength,
          ) as ArrayBuffer,
        ),
    });
  };
  return { fetch, sent };
}

/** A connection with invented values. */
export const CONNECTION = {
  modelEndpoint: "https://models.example/v1/chat/completions",
  modelKey: "test-key",
  modelName: "main-model-1",
  reviewerModelName: "review-model-1",
  priceInEurPerMillion: 2,
  priceOutEurPerMillion: 10,
};
