export const PIECES: Readonly<{
  grants: "@powerhousedao/piece-grants";
  core: "@powerhousedao/piece-core";
  reactor: "@powerhousedao/piece-reactor";
  smtp: "@activepieces/piece-smtp";
}>;
export const CONNECTORS: Readonly<{
  grants: "@powerhousedao/piece-grants#grants";
  reactor: "@powerhousedao/reactor#reactor";
  smtp: "@activepieces/piece-smtp#smtp";
}>;
export const GRANTS_CONNECTION_NAME: string;
export const REACTOR_CONNECTION_NAME: string;
export const SMTP_CONNECTION_NAME: string;
export const DEFAULT_MODEL_ENDPOINT: string;
export const DEFAULT_MODEL_NAME: string;
export const DEFAULT_REVIEWER_MODEL_NAME: string;
export const DEFAULT_SMTP_HOST: string;
export const DEFAULT_SMTP_PORT: number;
export const DEFAULT_MAIL_FROM: string;
export const LOCAL_TOKEN: string;
export const PLACEHOLDER_KEY_LABEL: string;
export const REPLICA_JITTER_MS: number;
export const SMTP_VERSION_WAIT_MS: number;
export const WORKFLOWS: Array<{
  key: string;
  since?: string;
  name: string;
  description: string;
  trigger: { piece: string; name: string; config: Record<string, unknown> };
  steps: Array<{
    key: string;
    title: string;
    piece: string;
    name: string;
    config: Record<string, unknown>;
  }>;
}>;

export type WorkflowSettings = {
  enabled: boolean;
  openMode: boolean;
  turnOn: boolean;
  egress: boolean;
  modelEndpoint: string;
  modelName: string;
  reviewerModelName: string;
  priceInEurPerMillion: number;
  priceOutEurPerMillion: number;
  reviewerPriceInEurPerMillion?: number;
  reviewerPriceOutEurPerMillion?: number;
  maxOutputTokens?: number;
  vaultUrl: string;
  mailFrom: string;
  appUrl: string;
  erasureUrl: string;
  smtpHost: string;
  smtpPort: number;
  smtpTls: boolean;
  smtpEmail: string;
};

export function settingsFrom(
  env: NodeJS.ProcessEnv,
  defaults?: { origin?: string; appUrl?: string; signed?: boolean },
): WorkflowSettings;
export function envWithDotEnv(
  path: string,
  env?: NodeJS.ProcessEnv,
): NodeJS.ProcessEnv;
export function localGraphqlUrl(server: {
  port: number;
  host?: string;
  basePath?: string;
  https?: boolean;
}): string;

export type Gql = (
  query: string,
  variables?: Record<string, unknown>,
) => Promise<any>;
export type Op = { type: string; input: unknown };
export type ActionSigner = {
  user: { address: string; networkId: string; chainId: number };
  app: { name: string; key: string };
  signAction: (
    action: any,
    target: { documentId: string; branch: string },
  ) => Promise<string[]>;
};

/** The Switchboard's origin from `--url`, which may be the origin or its GraphQL address. */
export function switchboardOrigin(url: string): string;
export function client(url: string, token?: string): Gql;
export function tokenClaims(
  token: string,
  now?: number,
): { iss?: unknown; sub?: unknown; exp?: unknown; [claim: string]: unknown };
export function didOfP256Jwk(jwk: { x?: unknown; y?: unknown }): string;
/**
 * A bearer token for the publisher, made from GRANTS_PUBLISHER_KEY when it
 * holds the key and its Renown login. Null when it holds no login.
 */
export function tokenFromPublisherKey(
  env: NodeJS.ProcessEnv,
  options?: { now?: number; seconds?: number },
): string | null;
export function publisherSigner(options: {
  token: string;
  keypairPath?: string;
  env?: NodeJS.ProcessEnv;
  now?: number;
}): Promise<ActionSigner>;
export function switchboardIdentity(
  gql: Gql,
): Promise<{ key: string | null; address: string | null }>;
export function assertPublisherIsNotSwitchboard(
  signer: ActionSigner,
  server: { key: string | null; address: string | null },
): void;
export const STUDIO_EDITOR: string;
export const NEW_STUDIO: Readonly<{ name: string; slug: string }>;
export function studioDrives(
  gql: Gql,
): Promise<Array<{ id: string; slug: string | null; name: string }>>;
export function isLoopbackUrl(url: string): boolean;
/** Who signed a workflow's latest publish, in lower case; null when nobody did, undefined when unknown. */
export function lastPublisher(
  gql: Gql,
  id: string,
): Promise<string | null | undefined>;
export function readDocument(
  gql: Gql,
  idOrSlug: string,
): Promise<{ id: string; documentType: string; state: any }>;
export function createDocument(
  gql: Gql,
  documentType: string,
  driveId: string,
  name: string,
  signer?: ActionSigner,
): Promise<string>;
export function execute(
  gql: Gql,
  id: string,
  ops: Op[],
  signer?: ActionSigner,
): Promise<void>;
export function createSecret(
  gql: Gql,
  value: string,
  label: string,
  documentId: string,
): Promise<string>;
export function checkConnection(gql: Gql, connectionId: string): Promise<void>;
export function grantsConnectionConfig(
  settings: WorkflowSettings,
): Record<string, unknown>;
export function grantsConnectionOps(
  settings: WorkflowSettings,
  modelKeyRef: string,
  name?: string,
): Op[];
export function reactorConnectionOps(name?: string): Op[];
export function withStatus(ops: Op[], turnOn: boolean): Op[];
export function smtpConnectionOps(
  settings: WorkflowSettings,
  name?: string,
): Op[];

export function seedWorkflows(options: {
  graphqlUrl: string;
  origin: string;
  appUrl?: string;
  env?: NodeJS.ProcessEnv;
  token?: string;
  keypairPath?: string;
  signer?: ActionSigner;
  signed?: boolean;
  log?: (line: string) => void;
  waitMs?: number;
  jitterMs?: number;
  force?: boolean;
  unsigned?: boolean;
  drive?: string;
  createDrive?: boolean;
}): Promise<{
  outcome: "skipped" | "exists" | "created";
  workflowsDriveId?: string;
  grantsConnectionId?: string;
  reactorConnectionId?: string;
  smtpConnectionId?: string;
  workflows?: Record<string, string>;
  createdWorkflows?: string[];
  /** Workflows moved onto the grants piece the server holds. */
  repinned?: string[];
  /** Published again as the publisher, after someone else had published them. */
  republished?: string[];
  /** Workflows rebuilt on the current plan and published again. */
  rebuilt?: string[];
  /** Workflows left as they are: the server's pieces can't run the plan. */
  held?: string[];
  /** Workflows whose rebuild was refused; they run as they were. */
  failed?: string[];
  /** Old schedule workflows switched off, because the morning one runs their jobs. */
  retired?: string[];
  missing?: string[];
  turnedOn?: boolean;
}>;
