/**
 * The web port: fetches a funder's page or a public API. An address comes
 * from a person or from a page, so it is not trusted. Only http and https
 * are fetched, and a host that resolves to a private, loopback or
 * link-local address is refused, on the first request and on every
 * redirect. An answer is cut off at a size and at a time.
 *
 * A request that can't be made throws. Watch records that as a failed
 * check of the source.
 */
import type { WebLink, WebPort, WebRequest } from "../ports.js";
import type { Fetch } from "./http.js";

export const MAX_PAGE_BYTES = 5 * 1024 * 1024;
/** A list of winners comes as one packed file, far larger than a page. */
export const MAX_FILE_BYTES = 96 * 1024 * 1024;
export const WEB_TIMEOUT_MS = 30_000;
export const MAX_REDIRECTS = 5;

/** Names the client without saying who runs it. */
const USER_AGENT = "grants-watch/1.0";

export type WebDeps = {
  fetch: Fetch;
  /** Every address a host name resolves to. */
  lookup: (host: string) => Promise<string[]>;
  isPrivateAddress: (address: string) => boolean;
  /** The bytes of a page as text, in the charset the server or the page names. */
  decode: (bytes: Uint8Array, contentType: string | null) => string;
  readHtml: (
    html: string,
    baseUrl: string,
  ) => { text: string; links: WebLink[] };
};

/** A multipart form as text, so each part carries its own content type and no file name. */
export function multipart(
  form: NonNullable<WebRequest["form"]>,
  boundary: string,
): string {
  const parts = form.map(
    (part) =>
      `--${boundary}\r\nContent-Disposition: form-data; name="${part.name}"\r\nContent-Type: ${part.contentType}\r\n\r\n${part.value}\r\n`,
  );
  return `${parts.join("")}--${boundary}--\r\n`;
}

export function webPort(deps: WebDeps): WebPort {
  async function assertPublic(address: string): Promise<void> {
    const url = new URL(address);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      throw new Error("Only http and https addresses are fetched.");
    }
    const addresses = await deps.lookup(url.hostname.replace(/^\[|\]$/g, ""));
    if (addresses.length === 0) {
      throw new Error(`The server ${url.hostname} couldn't be found.`);
    }
    if (addresses.some(deps.isPrivateAddress)) {
      throw new Error(
        `The address ${url.hostname} points into a private network, so it wasn't fetched.`,
      );
    }
  }

  /** Makes the request, and follows a GET's redirects one checked step at a time. */
  async function open(
    address: string,
    init: { method: string; headers: Record<string, string>; body?: string },
  ) {
    const signal = AbortSignal.timeout(WEB_TIMEOUT_MS);
    let url = address;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      await assertPublic(url);
      const response = await deps.fetch(url, {
        ...init,
        redirect: "manual",
        signal,
      });
      const next = response.headers.get("location");
      const redirected =
        response.status >= 300 && response.status < 400 && next !== null;
      if (!redirected || init.method !== "GET") return { response, url };
      url = new URL(next, url).href;
    }
    throw new Error("The address redirects too many times.");
  }

  async function bytesOf(
    response: Awaited<ReturnType<Fetch>>,
    most = MAX_PAGE_BYTES,
  ) {
    const declared = Number(response.headers.get("content-length") ?? "");
    if (declared > most) throw new Error("The answer is too large.");
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength > most) throw new Error("The answer is too large.");
    return bytes;
  }

  const fine = (status: number) => status >= 200 && status < 300;

  return {
    async page(address) {
      const { response, url } = await open(address, {
        method: "GET",
        headers: { Accept: "text/html", "User-Agent": USER_AGENT },
      });
      if (!fine(response.status)) {
        return { status: response.status, text: "", links: [] };
      }
      const html = deps.decode(
        await bytesOf(response),
        response.headers.get("content-type"),
      );
      return { status: response.status, ...deps.readHtml(html, url) };
    },
    async request(request) {
      const boundary = `grants-${Date.now().toString(36)}`;
      const { response } = await open(request.url, {
        method: request.method ?? "GET",
        headers: {
          "User-Agent": USER_AGENT,
          ...request.headers,
          ...(request.form === undefined
            ? {}
            : { "Content-Type": `multipart/form-data; boundary=${boundary}` }),
        },
        ...(request.form === undefined
          ? {}
          : { body: multipart(request.form, boundary) }),
      });
      if (!fine(response.status)) return { status: response.status, text: "" };
      return {
        status: response.status,
        text: new TextDecoder().decode(await bytesOf(response)),
      };
    },
    async file(address) {
      const { response } = await open(address, {
        method: "GET",
        headers: { "User-Agent": USER_AGENT },
      });
      return {
        status: response.status,
        bytes: fine(response.status)
          ? await bytesOf(response, MAX_FILE_BYTES)
          : new Uint8Array(0),
      };
    },
  };
}
