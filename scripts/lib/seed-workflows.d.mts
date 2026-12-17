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
export const SMTP_VERSION_WAIT_MS: number;
export const WORKFLOWS: Array<{
  key: string;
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
  defaults?: { origin?: string; appUrl?: string },
): WorkflowSettings;
export function envWithDotEnv(
  path: string,
  env?: NodeJS.ProcessEnv,
): NodeJS.ProcessEnv;

export type Gql = (
  query: string,
  variables?: Record<string, unknown>,
) => Promise<any>;
export type Op = { type: string; input: unknown };
export type Marker = {
  workflowsDriveId?: string;
  grantsConnectionId?: string;
  reactorConnectionId?: string;
  smtpConnectionId?: string;
  workflows?: Record<string, string>;
};

export type ActionSigner = {
  user: { address: string; networkId: string; chainId: number };
  app: { name: string; key: string };
  signAction: (
    action: any,
    target: { documentId: string; branch: string },
  ) => Promise<string[]>;
};

export function client(url: string, token?: string): Gql;
export function publisherSigner(options: {
  token: string;
  keypairPath?: string;
  env?: NodeJS.ProcessEnv;
}): Promise<ActionSigner>;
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
export function grantsConnectionConfig(
  settings: WorkflowSettings,
): Record<string, unknown>;
export function grantsConnectionOps(
  settings: WorkflowSettings,
  modelKeyRef: string,
  name?: string,
): Op[];
export function reactorConnectionOps(name?: string): Op[];
export function smtpConnectionOps(
  settings: WorkflowSettings,
  name?: string,
): Op[];

export function seedWorkflows(options: {
  graphqlUrl: string;
  origin: string;
  appUrl?: string;
  markerPath: string;
  env?: NodeJS.ProcessEnv;
  token?: string;
  keypairPath?: string;
  signer?: ActionSigner;
  log?: (line: string) => void;
  waitMs?: number;
  force?: boolean;
}): Promise<{
  outcome: "skipped" | "exists" | "created";
  workflowsDriveId?: string;
  grantsConnectionId?: string;
  reactorConnectionId?: string;
  smtpConnectionId?: string;
  workflows?: Record<string, string>;
  createdWorkflows?: string[];
}>;
