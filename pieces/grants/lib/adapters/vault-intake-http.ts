/**
 * The vault intake port: adds one source to the knowledge vault through the
 * vault's own REST route, `POST /api/@powerhousedao/knowledge-note/sources`
 * on the Switchboard that holds it (ADR 0043). The vault files the source
 * in its /sources folder and its pipeline makes notes of it, so the vault's
 * own quality rules apply. This adapter holds that one route and nothing
 * else: it can't write a note, a link or anything over GraphQL.
 *
 * The key is a bearer token of an account that may write to the vault
 * drive and to nothing else; SETUP.md says how to make one.
 */
import { z } from "zod";
import type { IntakeAnswer, VaultIntakePort } from "../ports.js";
import type { Fetch } from "./http.js";

export const INTAKE_PATH = "/api/@powerhousedao/knowledge-note/sources";
/** The route that makes a folder within /sources, idempotent on its name. */
export const FOLDER_PATH = `${INTAKE_PATH}/folders`;
/**
 * Every application given back shares one folder under /sources, as the
 * vault asks of one origin that yields many sources. It is navigation only.
 */
export const FOLDER_NAME = "Grant applications";
/** How the text was obtained, and by what, for the source's provenance. */
export const INTAKE_METHOD = "write-back";
export const INTAKE_TOOL = "@powerhousedao/grant-management";

/**
 * The vault's kind for our source. It is our own written record of a piece
 * of work and how it ended, which is documentation: not an article, paper
 * or web page someone published, not a transcript or a conversation, and
 * not a person's manual entry, since a job sends it.
 */
export const SOURCE_TYPE = "DOCUMENTATION";

export const INTAKE_TIMEOUT_MS = 60_000;

const Created = z.object({
  id: z.string().min(1),
  readBack: z.string().nullish(),
});

const Folder = z.object({ id: z.string().min(1) });

const Refusal = z.object({ error: z.string().nullish() }).passthrough();

/** The origin of the Switchboard, whatever path the connection's address has. */
function originOf(address: string): string | null {
  try {
    const url = new URL(address);
    return ["http:", "https:"].includes(url.protocol) ? url.origin : null;
  } catch {
    return null;
  }
}

function messageOf(text: string): string | null {
  try {
    const parsed = Refusal.safeParse(JSON.parse(text));
    return parsed.success ? (parsed.data.error?.trim() ?? null) : null;
  } catch {
    return null;
  }
}

export function vaultIntakePort(
  access: { url?: string | null; key?: string | null },
  fetch: Fetch,
): VaultIntakePort {
  const origin = originOf(access.url?.trim() ?? "");
  const key = access.key?.trim() ?? "";
  return {
    async add(source): Promise<IntakeAnswer> {
      if (origin === null || key === "") {
        return { ok: false, why: "NOT_SET_UP", status: null, message: null };
      }
      // The vault's two intake routes, and nothing else.
      const post = (
        path: typeof INTAKE_PATH | typeof FOLDER_PATH,
        body: object,
      ) =>
        fetch(`${origin}${path}`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${key}`,
          },
          body: JSON.stringify(body),
          redirect: "manual",
          signal: AbortSignal.timeout(INTAKE_TIMEOUT_MS),
        });
      // Without the folder the source still goes, at the top of /sources.
      const folder = await post(FOLDER_PATH, {
        drive: source.driveId,
        name: FOLDER_NAME,
      })
        .then(async (answer) =>
          answer.status >= 200 && answer.status < 300
            ? (Folder.safeParse(JSON.parse(await answer.text())).data?.id ??
              null)
            : null,
        )
        .catch(() => null);
      let response: Awaited<ReturnType<Fetch>>;
      try {
        // Queued, so the vault's own pipeline makes the notes (ADR 0043).
        response = await post(INTAKE_PATH, {
          drive: source.driveId,
          title: source.title,
          content: source.content,
          sourceType: SOURCE_TYPE,
          description: source.description,
          ...(source.author === null ? {} : { author: source.author }),
          publishedAt: source.publishedAt,
          method: INTAKE_METHOD,
          tool: INTAKE_TOOL,
          queue: true,
          ...(folder === null ? {} : { parentFolder: folder }),
        });
      } catch {
        return { ok: false, why: "UNREACHABLE", status: null, message: null };
      }
      const text = await response.text().catch(() => "");
      const { status } = response;
      if (status >= 200 && status < 300) {
        let body: unknown = null;
        try {
          body = JSON.parse(text);
        } catch {
          // An answer we can't read leaves us not knowing the id.
        }
        const created = Created.safeParse(body);
        if (!created.success) {
          return {
            ok: false,
            why: "FAILED",
            status,
            message: "The vault's answer names no source.",
          };
        }
        return {
          ok: true,
          sourceId: created.data.id,
          confirmed: created.data.readBack === "confirmed",
        };
      }
      const why =
        status === 400
          ? "REFUSED"
          : status === 401 || status === 403
            ? "NO_ACCESS"
            : "FAILED";
      return { ok: false, why, status, message: messageOf(text) };
    },
  };
}
