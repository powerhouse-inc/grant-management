/**
 * What GitHub says in public about the company's code: which repositories
 * are open, their licence and when they last changed. Calls for open-source
 * work ask for exactly this, and a vault seldom writes it down.
 *
 * The facts are read each time they are needed and never stored, so none
 * goes stale. A page that can't be read gives nothing: the check goes on
 * without it.
 */
import { z } from "zod";
import type { Ports } from "./ports.js";

/** The most repositories described, the last changed first. */
const MOST = 20;

/** The licences the Open Source Initiative approved that repositories commonly carry. */
const OPEN_LICENCES =
  /^(MIT|MIT-0|ISC|0BSD|Apache-2\.0|BSD-[23]-Clause.*|A?GPL-3\.0.*|GPL-2\.0.*|LGPL-(2\.1|3\.0).*|MPL-2\.0|EPL-2\.0|EUPL-1\.[12]|OSL-3\.0|Artistic-2\.0|Zlib|BSL-1\.0|Unlicense)$/;

const Repository = z.object({
  full_name: z.string(),
  description: z.string().nullish(),
  private: z.boolean().optional(),
  archived: z.boolean().optional(),
  fork: z.boolean().optional(),
  pushed_at: z.string().nullish(),
  stargazers_count: z.number().nullish(),
  forks_count: z.number().nullish(),
  license: z.object({ spdx_id: z.string().nullish() }).nullish(),
});

/** The owner and the repository a GitHub address names, or null for another address. */
export function codeAddress(
  value: string,
): { owner: string; repository: string | null } | null {
  try {
    const url = new URL(value.trim());
    if (!/^(www\.)?github\.com$/i.test(url.hostname)) return null;
    const parts = url.pathname.split("/").filter(Boolean);
    const owner = parts.at(0);
    const repository = parts.at(1);
    const name = /^[A-Za-z0-9._-]+$/;
    if (owner === undefined || !name.test(owner)) return null;
    const plain = repository?.replace(/\.git$/, "");
    if (plain !== undefined && !name.test(plain)) return null;
    return { owner, repository: plain ?? null };
  } catch {
    return null;
  }
}

const line = (each: z.infer<typeof Repository>): string => {
  const licence = each.license?.spdx_id ?? null;
  const licenceSaid =
    licence === null || licence === "NOASSERTION"
      ? "no licence GitHub recognises"
      : `licence ${licence}${OPEN_LICENCES.test(licence) ? ", approved by the Open Source Initiative" : ""}`;
  return [
    `Repository ${each.full_name} is public`,
    licenceSaid,
    each.pushed_at == null
      ? "no known last change"
      : `last changed on ${each.pushed_at.slice(0, 10)}`,
    `${each.stargazers_count ?? 0} stars`,
    `${each.forks_count ?? 0} forks`,
    ...(each.archived === true ? ["archived, so no longer maintained"] : []),
    ...(each.fork === true ? ["a fork of another project"] : []),
    ...(each.description ? [each.description.slice(0, 160)] : []),
  ].join("; ");
};

/** The public repositories behind a GitHub address, one line each. Null when nothing could be read. */
export async function publicCode(
  ports: Pick<Ports, "web">,
  address: string,
): Promise<string | null> {
  const named = codeAddress(address);
  if (named === null) return null;
  const get = async (path: string): Promise<unknown> => {
    const { status, text } = await ports.web.request({
      url: `https://api.github.com/${path}`,
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "grant-management",
      },
    });
    return status === 200 ? JSON.parse(text) : null;
  };
  try {
    const found =
      named.repository !== null
        ? [await get(`repos/${named.owner}/${named.repository}`)]
        : // GitHub answers for organisations and people under one path.
          await get(`users/${named.owner}/repos?sort=pushed&per_page=${MOST}`);
    const lines = z
      .array(z.unknown())
      .catch([])
      .parse(found)
      .flatMap((each) => {
        const repository = Repository.safeParse(each);
        return repository.success && repository.data.private !== true
          ? [line(repository.data)]
          : [];
      });
    return lines.length === 0 ? null : lines.slice(0, MOST).join("\n");
  } catch {
    return null;
  }
}
