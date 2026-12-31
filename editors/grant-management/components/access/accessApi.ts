/**
 * The server calls behind Access: reading the drive the way every view will,
 * and asking whether the person may change it. Signed with the person's
 * Renown identity.
 */
import { ambientRenownTokenProvider } from "@powerhousedao/reactor-browser";
import {
  mayChange,
  probeVerdict,
  readAnswer,
  type Answer,
  type Grant,
  type Level,
  type Probe,
} from "../../kit/access/access.js";
import {
  DRIVE_TREE_QUERY,
  serverDriveFrom,
} from "../../kit/drive/server-drive.js";
import type { DriveSnapshot } from "../../kit/init-drive.js";
import { strings } from "../../ui/strings.js";

type Reply = { status: number; body: unknown } | { failed: string };

async function post(
  url: string,
  query: string,
  variables: Record<string, unknown>,
): Promise<Reply> {
  let token: string | undefined;
  try {
    token = await ambientRenownTokenProvider();
  } catch {
    token = undefined;
  }
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ query, variables }),
    });
    const body: unknown = await res.json().catch(() => null);
    return { status: res.status, body };
  } catch (error) {
    return { failed: error instanceof Error ? error.message : String(error) };
  }
}

const unreachable = (failed: string) =>
  strings.server.offline.replace("{detail}", failed);

/**
 * Asks to read the drive: allowed, signed out, refused, or unreachable. It asks
 * for relations of a type no document has: the server checks the same right as
 * for the drive itself, but `document` would load every child whole.
 */
export async function probeDrive(base: string, driveId: string): Promise<Probe> {
  const reply = await post(
    `${base}/graphql`,
    `query Probe($id: String!) {
       documentOutgoingRelationships(sourceIdOrSlug: $id, relationshipType: "grant-management/access-probe") {
         items { id } } }`,
    { id: driveId },
  );
  return "failed" in reply
    ? { kind: "unreachable", detail: unreachable(reply.failed) }
    : probeVerdict(reply.status, reply.body);
}

async function auth<T>(
  base: string,
  query: string,
  variables: Record<string, unknown>,
): Promise<Answer<T>> {
  const reply = await post(`${base}/graphql/auth`, query, variables);
  return "failed" in reply
    ? { error: unreachable(reply.failed) }
    : (readAnswer(reply.status, reply.body) as Answer<T>);
}

/** The drive's grants. Answers only an admin of the drive. */
export const askGrants = (base: string, driveId: string) =>
  auth<{ documentAccess: { permissions: Grant[] } }>(
    base,
    `query A($id: String!) { documentAccess(documentIdOrSlug: $id) {
       permissions { documentId userAddress permission grantedBy createdAt } } }`,
    { id: driveId },
  );

/** Gives an address a level on the drive, replacing the one it held. */
export const grantAccess = (
  base: string,
  driveId: string,
  address: string,
  level: Level,
) =>
  auth(
    base,
    `mutation G($id: String!, $a: String!, $p: DocumentPermissionLevel!) {
       grantDocumentPermission(documentIdOrSlug: $id, userAddress: $a, permission: $p) {
         userAddress permission } }`,
    { id: driveId, a: address, p: level },
  );

/** Removes an address's grant on the drive. */
export const revokeAccess = (
  base: string,
  driveId: string,
  address: string,
) =>
  auth(
    base,
    `mutation R($id: String!, $a: String!) {
       revokeDocumentPermission(documentIdOrSlug: $id, userAddress: $a) }`,
    { id: driveId, a: address },
  );

/**
 * The drive as its server holds it: its tree and its icon. Throws, saying
 * why, when the server won't hand it over, so a set-up built on it makes
 * nothing rather than guessing.
 */
export async function readServerDrive(
  base: string,
  driveId: string,
): Promise<DriveSnapshot> {
  const reply = await post(`${base}/graphql`, DRIVE_TREE_QUERY, { id: driveId });
  if ("failed" in reply) throw new Error(unreachable(reply.failed));
  const read = serverDriveFrom(reply.status, reply.body);
  if ("problem" in read) throw new Error(read.problem);
  return read.drive;
}

/** Whether the person may change the drive: the server's own answer, as every write gets it. */
export async function askMayChange(
  base: string,
  driveId: string,
): Promise<boolean | undefined> {
  return mayChange(
    await auth(
      base,
      `query C($id: String!) { canExecuteOperation(documentIdOrSlug: $id, operationType: "ADD_FILE") }`,
      { id: driveId },
    ),
  );
}
