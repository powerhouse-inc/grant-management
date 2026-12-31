/**
 * Fetching a funder's file from its link, safely. A link comes from a web
 * page or from a person, so it is not trusted: it may point at the server's
 * own network, never answer, or send a file without end.
 *
 * Only http and https are fetched. Every host is looked up first, and a
 * private, loopback or link-local address is refused, on the first request
 * and on every redirect. The answer is cut off at a size and at a time.
 *
 * It never throws. A failure comes back as a sentence a person can read.
 *
 * Known limit: the host is looked up here and again by the request itself,
 * so a name server that changes its answer in between can still point the
 * request inward. The server's own egress rules are the second barrier.
 */
import { plainError } from "../../editors/grant-management/kit/plain-words/plain-error.js";

export const MAX_FILE_BYTES = 25 * 1024 * 1024;
export const FETCH_TIMEOUT_MS = 30_000;
export const MAX_REDIRECTS = 5;

export type FetchPorts = {
  fetch: (
    url: string,
    init: {
      signal: AbortSignal;
      redirect: "manual";
      headers: Record<string, string>;
    },
  ) => Promise<Response>;
  /** Every address a host name resolves to. */
  lookup: (host: string) => Promise<string[]>;
};

export type Fetched =
  | {
      ok: true;
      bytes: Uint8Array;
      mimeType: string | null;
      /** Where the file came from in the end, after redirects. */
      url: string;
    }
  | { ok: false; problem: string };

export type FetchLimits = {
  maxBytes?: number;
  timeoutMs?: number;
  maxRedirects?: number;
};

const megabytes = (bytes: number) => Math.round(bytes / (1024 * 1024));

function ipv4Parts(address: string): number[] | null {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(address);
  if (match === null) return null;
  const parts = match.slice(1).map(Number);
  return parts.every((part) => part <= 255) ? parts : null;
}

function privateIpv4([a, b, c]: number[]): boolean {
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113) ||
    a >= 224
  );
}

/** The eight groups of an IPv6 address, or null when it isn't one. */
function ipv6Groups(address: string): number[] | null {
  let text = address.split("%")[0];
  const tail = /^(.*:)(\d+\.\d+\.\d+\.\d+)$/.exec(text);
  if (tail !== null) {
    const parts = ipv4Parts(tail[2]);
    if (parts === null) return null;
    const hex = (high: number, low: number) => ((high << 8) | low).toString(16);
    text = `${tail[1]}${hex(parts[0], parts[1])}:${hex(parts[2], parts[3])}`;
  }
  const halves = text.split("::");
  if (halves.length > 2) return null;
  const read = (half: string) => (half === "" ? [] : half.split(":"));
  const head = read(halves[0]);
  const rest = halves.length === 2 ? read(halves[1]) : [];
  const missing = 8 - head.length - rest.length;
  if (halves.length === 2 ? missing < 1 : missing !== 0) return null;
  const groups = [...head, ...Array<string>(missing).fill("0"), ...rest];
  if (!groups.every((group) => /^[0-9a-f]{1,4}$/i.test(group))) return null;
  return groups.map((group) => Number.parseInt(group, 16));
}

/**
 * True for an address a fetched link must never reach: loopback, private,
 * link-local, multicast and reserved ranges, and anything that isn't an
 * address at all.
 */
export function isPrivateAddress(address: string): boolean {
  const bare = address.replace(/^\[|\]$/g, "");
  const v4 = ipv4Parts(bare);
  if (v4 !== null) return privateIpv4(v4);
  const groups = ipv6Groups(bare);
  if (groups === null) return true;
  const [first, second] = groups;
  const embedded = [
    groups[6] >> 8,
    groups[6] & 255,
    groups[7] >> 8,
    groups[7] & 255,
  ];
  const leadingZeros = groups.slice(0, 5).every((group) => group === 0);
  // An IPv4 address written as IPv6 is judged as the IPv4 address it is.
  if (leadingZeros && (groups[5] === 0xffff || groups[5] === 0)) {
    return groups[5] === 0 && groups[6] === 0 && groups[7] <= 1
      ? true
      : privateIpv4(embedded);
  }
  if (first === 0x64 && second === 0xff9b) return privateIpv4(embedded);
  return (
    (first & 0xfe00) === 0xfc00 ||
    (first & 0xffc0) === 0xfe80 ||
    (first & 0xff00) === 0xff00 ||
    (first === 0x2001 && second === 0xdb8)
  );
}

const LOCAL_NAMES = /(^|\.)(localhost|local|internal|localdomain|home|lan)$/i;

/** Why a link must not be fetched, or null when it may be. */
async function refusal(
  url: URL,
  lookup: FetchPorts["lookup"],
): Promise<string | null> {
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return "The link isn't a web address, so it wasn't fetched.";
  }
  if (url.username !== "" || url.password !== "") {
    return "The link carries a user name or a password, so it wasn't fetched.";
  }
  const host = url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "");
  const inward = "The link points to a private address, so it wasn't fetched.";
  if (host === "" || LOCAL_NAMES.test(host)) return inward;
  if (ipv4Parts(host) !== null || host.includes(":")) {
    return isPrivateAddress(host) ? inward : null;
  }
  let addresses: string[];
  try {
    addresses = await lookup(host);
  } catch {
    return "The website in the link couldn't be found.";
  }
  if (addresses.length === 0)
    return "The website in the link couldn't be found.";
  return addresses.some(isPrivateAddress) ? inward : null;
}

/** Why a website gave no file, for the person who added its link. */
function refusedBy(status: number): string {
  if (status === 401 || status === 403)
    return "The website doesn't let us fetch this file. Download it yourself and add it here.";
  if (status === 404 || status === 410)
    return "There is nothing at this link any more. Check the link.";
  return "The website couldn't give us this file. Try again later.";
}

/** Reads the answer's body, and stops once it is larger than allowed. */
async function readCapped(
  response: Response,
  maxBytes: number,
): Promise<Uint8Array | null> {
  const declared = Number(response.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > maxBytes) return null;
  if (response.body === null) return new Uint8Array(0);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

export async function safeFetch(
  link: string,
  ports: FetchPorts,
  limits: FetchLimits = {},
): Promise<Fetched> {
  const maxBytes = limits.maxBytes ?? MAX_FILE_BYTES;
  const timeoutMs = limits.timeoutMs ?? FETCH_TIMEOUT_MS;
  const maxRedirects = limits.maxRedirects ?? MAX_REDIRECTS;
  const controller = new AbortController();
  // One clock for the whole fetch, redirects and body included.
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let url: URL;
    try {
      url = new URL(link);
    } catch {
      return {
        ok: false,
        problem: "The link isn't a web address, so it wasn't fetched.",
      };
    }
    for (let hop = 0; hop <= maxRedirects; hop += 1) {
      const refused = await refusal(url, ports.lookup);
      if (refused !== null) return { ok: false, problem: refused };

      const response = await ports.fetch(url.href, {
        signal: controller.signal,
        redirect: "manual",
        headers: { accept: "*/*", "user-agent": "grant-management" },
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        await response.body?.cancel();
        if (location === null) {
          return {
            ok: false,
            problem: "The link leads nowhere.",
          };
        }
        try {
          url = new URL(location, url);
        } catch {
          return {
            ok: false,
            problem: "The link leads nowhere.",
          };
        }
        continue;
      }
      if (!response.ok) {
        await response.body?.cancel();
        console.warn(
          `[grants-files] ${url.hostname} answered ${response.status}`,
        );
        return {
          ok: false,
          problem: refusedBy(response.status),
        };
      }
      const bytes = await readCapped(response, maxBytes);
      if (bytes === null) {
        return {
          ok: false,
          problem: `The file is larger than ${megabytes(maxBytes)} MB, so it wasn't fetched.`,
        };
      }
      if (bytes.byteLength === 0) {
        return { ok: false, problem: "The website sent an empty file." };
      }
      const type = response.headers.get("content-type");
      return {
        ok: true,
        bytes,
        mimeType: type === null ? null : type.split(";")[0].trim() || null,
        url: url.href,
      };
    }
    return {
      ok: false,
      problem: "The link redirects too many times, so it wasn't fetched.",
    };
  } catch (error) {
    if (controller.signal.aborted) {
      return {
        ok: false,
        problem: `The website didn't answer within ${Math.round(timeoutMs / 1000)} seconds.`,
      };
    }
    return {
      ok: false,
      problem: plainError(error, "fetch this file"),
    };
  } finally {
    clearTimeout(timer);
  }
}
