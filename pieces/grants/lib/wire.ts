/**
 * Builds the real ports for one workflow step, from the step's reactor
 * client and the piece's connection. This is the only file that knows the
 * adapters, and the only one that builds the model's.
 *
 * To add a port's real side, write its adapter in `adapters/` and set it
 * here. A job never imports an adapter.
 */
import { randomUUID } from "node:crypto";
import type { ReactorClient } from "@powerhousedao/pieces-framework";
import {
  charsetInHtml,
  decodeText,
} from "../../../editors/grant-management/kit/files/decode-text.js";
import { charsetOf } from "../../../editors/grant-management/kit/files/kind-of-file.js";
import { readHtml } from "../../../editors/grant-management/kit/files/read-html.js";
import { isPrivateAddress } from "../../../processors/grants-files/safe-fetch.js";
import { erasurePort } from "./adapters/erasure-http.js";
import type { Fetch } from "./adapters/http.js";
import { mailOutbox, type OutMail } from "./adapters/mail-outbox.js";
import { modelPort } from "./adapters/model-http.js";
import { pagesPort } from "./adapters/pages.js";
import { documentsPort, writerPort } from "./adapters/reactor.js";
import { undosPort } from "./adapters/undos.js";
import { askVaultHere, vaultPort } from "./adapters/vault-graphql.js";
import { vaultIntakePort } from "./adapters/vault-intake-http.js";
import { webPort } from "./adapters/web.js";
import type { GrantsConnection } from "./auth.js";
import {
  refreshApplication,
  type RefreshPorts,
} from "./jobs/refresh-application.js";
import type { Ports } from "./ports.js";

/** What a step's `run` is given, as far as the ports need it. */
export type StepContext = {
  reactor: ReactorClient;
  auth: { props: GrantsConnection };
  /** What the runtime says about the Switchboard the step runs on. */
  server?: { publicUrl?: string };
};

/** This Switchboard's public address, from its PUBLIC_URL; null where the runtime gives none. */
function ownAddress(context: StepContext): string | null {
  try {
    const url = context.server?.publicUrl ?? "";
    return new URL(url).hostname.endsWith(".invalid") ? null : url;
  } catch {
    return null;
  }
}

/** The process's own network, which a test replaces. */
export type Outside = {
  fetch: Fetch;
  lookup: (host: string) => Promise<string[]>;
};

export const outside: Outside = {
  fetch: (url, init) => fetch(url, init),
  lookup: async (host) => {
    // Loaded when first used, so nothing outside the server pulls it in.
    const { lookup } = await import("node:dns/promises");
    const found = await lookup(host, { all: true });
    return found.map((each) => each.address);
  },
};

/** The ports of one step, and the mail the step's job handed over. */
export type WiredPorts = Ports & {
  /** What the mail port was given. The Remind action returns it for the mail step. */
  outbox: OutMail[];
};

export function portsFor(
  context: StepContext,
  net: Outside = outside,
): WiredPorts {
  const { reactor } = context;
  const connection = context.auth.props;
  const outbox = mailOutbox(connection);
  const ports: RefreshPorts = {
    documents: documentsPort(reactor),
    writer: writerPort(reactor),
    pages: pagesPort(reactor),
    vault: vaultPort(
      {
        url: connection.vaultUrl,
        key: connection.vaultKey,
        // The vault on this Switchboard, read as the workflow's publisher.
        inHost: (query, variables) =>
          askVaultHere((subgraph) =>
            reactor.query({ subgraph, query, variables }),
          ),
      },
      net.fetch,
    ),
    // Only an approved write-back goes this way, through the vault's own intake.
    vaultIntake: vaultIntakePort(
      {
        // No address: the vault on this Switchboard, wherever it is deployed.
        url: connection.vaultIntakeUrl?.trim() || ownAddress(context),
        key: connection.vaultIntakeKey,
      },
      net.fetch,
    ),
    web: webPort({
      ...net,
      isPrivateAddress,
      decode: (bytes, contentType) =>
        decodeText(bytes, charsetOf(contentType) ?? charsetInHtml(bytes)),
      readHtml,
    }),
    model: modelPort(connection, net.fetch),
    clock: { now: () => new Date().toISOString() },
    ids: { next: () => randomUUID() },
    mail: outbox.port,
    erasure: erasurePort(
      { url: connection.erasureUrl, key: connection.erasureKey },
      net.fetch,
    ),
    undos: undosPort(reactor),
  };
  return {
    ...ports,
    outbox: outbox.mails,
    // A job may not send `requestRefresh`, which is a person's operation. So
    // a refresh runs here, in the step of the job that asks for it. The
    // Refresh job gets the ports without this one, so it can't ask again.
    refresh: {
      application: async (applicationId) => {
        await refreshApplication(ports, applicationId);
      },
    },
  };
}
