/**
 * The chat's tools: the host's, narrowed to what Grant Management needs and
 * wrapped so the rules hold whatever the model asks. The reactor's document
 * tools read and change records of this drive only; the vault's read tools
 * read the vault named in Settings; Grant Management's own read the drive's
 * history. Drive administration, workflows, switchboard schemas, the web
 * and the vault's writes are left out.
 *
 * Every result is cleaned before the model reads it (ai-reads.ts, private-data.ts,
 * redact.ts). Every write is checked first (chat-actions.ts): the chat never
 * writes a job's operation, a person's own words, UNDO or a drive operation,
 * never creates or deletes Settings, and stops when nobody, or someone else,
 * is signed in. Writes ask on the stack's approval card; a person's decisions
 * always do (kept-conversation.ts).
 *
 * For the server-only drive the reactor's tools come from Grant Management,
 * built on the drive's Switchboard (tool-client.ts), in place of Connect's.
 */
import type { ZodRawShape } from "zod";
import { actionsRefusal, CREATABLE_TYPES } from "./chat-actions.js";
import { hideByAiRule } from "./ai-reads.js";
import { answer, refused } from "./envelope.js";
import { RECENT_CHANGES_TOOL, RECORD_HISTORY_TOOL } from "./history-tools.js";
import {
  filterRefusedFor,
  FILTER_ON_PRIVATE_REFUSED,
  hidePrivate,
  hidePrivateHistory,
  hidePrivateVault,
  KEPT_TEXT_REFUSED,
  NOTE_REFUSED,
  NOTHING_KNOWN,
  quotesKept,
  vaultNoteReadable,
  type ChatPrivacy,
} from "./private-data.js";
import { redactToolResult } from "./redact.js";
import { routeVaultCall, type VaultDrives } from "./vault-drive.js";

/**
 * A tool as the chat agent takes it. Structurally the stack's
 * `PhAiToolDescriptor`, with the callback as a method so a descriptor whose
 * callback takes `never` is accepted as it is.
 */
export interface ChatTool {
  name: string;
  description?: string;
  /** The arguments, as zod fields (the stack's `PhAiToolDescriptor`). */
  inputSchema: ZodRawShape;
  annotations?: {
    title?: string;
    readOnlyHint?: boolean;
    destructiveHint?: boolean;
    idempotentHint?: boolean;
    openWorldHint?: boolean;
  };
  callback(args: Record<string, unknown>, context?: unknown): Promise<unknown>;
}

/** The reactor's own tools (`reactorTools()` in reactor-mcp) the chat offers. */
const REACTOR_TOOLS = new Set([
  "getDocumentModels",
  "getDocumentModelSchema",
  "getDrive",
  "getDocuments",
  "getDocument",
  "createDocument",
  "addActions",
  "deleteDocument",
]);

/**
 * The vault's tools the chat offers: those whose every answer names the
 * document each part comes from, so what AI may not read can be taken out.
 * The rest (summaries across notes, sources, maps, projects, the web, and
 * the vault's writes) are left out.
 */
export const VAULT_READS = new Set([
  "search_vault",
  "keyword_search",
  "read_note",
  "read_notes",
  "notes_by_topic",
  "notes_by_status",
  "related_notes",
  "linked_notes",
  "recent_changes",
  "document_history",
  "list_topics",
]);

/** Vault tools about one document, named by `documentId`: only a readable note. */
const ABOUT_ONE_NOTE = new Set([
  "read_note",
  "related_notes",
  "linked_notes",
  "document_history",
]);

/** How the vault package marks each of its tools' descriptions. */
const VAULT_MARK = "Knowledge vault — ";

const isVaultTool = (tool: ChatTool) =>
  tool.description?.startsWith(VAULT_MARK) === true &&
  VAULT_READS.has(tool.name);

/** The chat's tools that read or change the Grant Management drive; every other one it offers reads the vault. */
const DRIVE_TOOLS = new Set([
  ...REACTOR_TOOLS,
  "getDrives",
  RECENT_CHANGES_TOOL,
  RECORD_HISTORY_TOOL,
]);

/** Whether a tool the chat offers reads the vault, by its name (as a conversation keeps it). */
export const readsTheVault = (toolName: string) => !DRIVE_TOOLS.has(toolName);

/** A record as `resolve` finds it. */
export interface FoundRecord {
  id: string;
  documentType: string;
  /** Unfiltered global state, for checking a linked call or a history read. */
  global?: unknown;
}

/** Tools Grant Management brings to the chat itself, and what its rules read. */
export interface OwnTools {
  /** The reactor's tools on the drive's Switchboard, in place of the host's. */
  reactor?: readonly ChatTool[];
  /** Grant Management's own tools, such as the drive's history. */
  grant?: readonly ChatTool[];
  /** Leave the vault's tools out: the person may not read the vault. */
  withoutVault?: boolean;
  /** What a model may read now. Without it nothing private is offered. */
  privacy?: () => ChatPrivacy;
  /** A record by id or slug, or null when none is found. Without it nothing is changed. */
  resolve?: (identifier: string) => Promise<FoundRecord | null>;
  /** Read the current rules for a list together on Switchboard. */
  readMany?: (ids: string[]) => Promise<FoundRecord[]>;
  /** Whether a record is filed in this drive. Without it no record is. */
  inDrive?: (documentId: string) => boolean;
  /** Why the agent may not write now (nobody, or someone else, signed in), or null. */
  writeRefusal?: () => string | null;
}

/** The refusals the tools give, as the model reads them. */
export const TOOL_REFUSALS = {
  outside:
    "Refused: that is not a record of this Grant Management drive. The chat reads and changes this drive's records only, and the vault through its own tools.",
  notFound: "Refused: no record of this drive has that id.",
  settingsKept:
    "Refused: the settings document is never deleted; change its values instead.",
  driveKept: "Refused: the Grant Management drive itself is never deleted.",
  applicationKept:
    "Refused: an application is deleted only while it is being considered or after a no-go. Past that it is a record of what we did; Clean up removes what is due.",
  personalFileKept:
    "Refused: a personal file is deleted on the Company screen, which records that it must be erased for good. Ask the person to delete it there.",
  companyKept:
    "Refused: a company is deleted on the Company screen, which first checks that no application applies as it.",
  noTarget: "Refused: say which record, by its documentId.",
  notCreatable: (type: string) =>
    `Refused: the chat may create ${CREATABLE_TYPES.join(", ")} records, not ${type || "that"}. The drive has one settings document already.`,
  otherDrive:
    "Refused: records are created in this Grant Management drive only. Leave driveId out.",
  unchecked:
    "Refused: this result could not be checked for what AI may not read, so it stays out of the chat.",
} as const;

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const targetOf = (args: Record<string, unknown>) =>
  typeof args.documentId === "string" && args.documentId
    ? args.documentId
    : typeof args.id === "string" && args.id
      ? args.id
      : undefined;

/** The tools the chat offers, each wrapped by the rules that apply to it. */
export function grantChatTools(
  tools: readonly ChatTool[],
  drives: VaultDrives,
  own: OwnTools = {},
): ChatTool[] {
  const privacy = own.privacy ?? (() => NOTHING_KNOWN);
  // Records this chat created in this turn: theirs before the drive lists them.
  const created = new Set<string>();
  const inDrive = (id: string) =>
    id === drives.driveId || created.has(id) || own.inDrive?.(id) === true;
  const rules: Rules = { drives, own, privacy, inDrive, created };
  const reactor = (
    own.reactor ?? tools.filter((tool) => REACTOR_TOOLS.has(tool.name))
  )
    .filter((tool) => REACTOR_TOOLS.has(tool.name))
    .map((tool) => reactorTool(tool, rules));
  const vault = own.withoutVault
    ? []
    : tools.filter(isVaultTool).map((tool) => vaultTool(tool, rules));
  const grant = (own.grant ?? [])
    // No new search or page tool until its results can be checked by record.
    .filter(
      (tool) =>
        tool.annotations?.readOnlyHint === true &&
        (tool.name === RECENT_CHANGES_TOOL ||
          tool.name === RECORD_HISTORY_TOOL),
    )
    .map((tool) => grantTool(tool, rules));
  return [...reactor, ...vault, ...grant];
}

interface Rules {
  drives: VaultDrives;
  own: OwnTools;
  privacy: () => ChatPrivacy;
  inDrive: (id: string) => boolean;
  created: Set<string>;
}

type Clean = (value: unknown) => unknown;

/** A refusal in place of a value, from a cleaning step. */
class Refusal {
  constructor(readonly message: string) {}
}

/** Rebuild both forms from one checked value. Extra text, attachments
 * and unchecked error details never go to the model. */
async function cleanResult(
  raw: unknown,
  clean: Clean,
  privacy: ChatPrivacy,
  drive: Rules,
): Promise<unknown> {
  if (isObject(raw) && raw.isError === true)
    return refused(TOOL_REFUSALS.unchecked);
  const content =
    isObject(raw) && Array.isArray(raw.content) ? raw.content : null;
  let structured: unknown = raw;
  if (content && isObject(raw)) {
    structured = raw.structuredContent;
    if (structured === undefined) {
      const text = content.find(
        (part): part is { type: "text"; text: string } =>
          isObject(part) &&
          part.type === "text" &&
          typeof part.text === "string",
      )?.text;
      if (text === undefined) return refused(TOOL_REFUSALS.unchecked);
      try {
        structured = JSON.parse(text) as unknown;
      } catch {
        return refused(TOOL_REFUSALS.unchecked);
      }
    }
  }
  const value = clean(structured);
  if (value instanceof Refusal) return refused(value.message);
  if (quotesKept(value, privacy)) return refused(KEPT_TEXT_REFUSED);
  const checked = await hideByAiRule(value, async (ids) => {
    const here = ids.filter(drive.inDrive);
    const { readMany, resolve } = drive.own;
    if (here.length === 0) return [];
    if (readMany) return readMany(here).catch(() => []);
    if (!resolve) return [];
    const docs = await Promise.all(
      here.map((id) => resolve(id).catch(() => null)),
    );
    return docs.filter((doc) => doc !== null);
  });
  return content ? answer(checked) : checked;
}

/** The result after redact.ts: confidential items and fit scores out. */
function redacted(args: Record<string, unknown>, raw: unknown): unknown {
  return redactToolResult(args, raw);
}

/** Why the agent may not write now, as a refusal, or null. */
function writeBlocked(rules: Rules) {
  const why = rules.own.writeRefusal?.() ?? null;
  return why ? refused(why) : null;
}

/** A record of this drive that the chat may change, or why not. */
async function changeable(
  rules: Rules,
  identifier: string | undefined,
): Promise<FoundRecord | string> {
  if (!identifier) return TOOL_REFUSALS.noTarget;
  if (!rules.own.resolve) return TOOL_REFUSALS.notFound;
  const found = await rules.own.resolve(identifier).catch(() => null);
  if (!found) return TOOL_REFUSALS.notFound;
  if (!rules.inDrive(found.id)) return TOOL_REFUSALS.outside;
  return found;
}

/**
 * What the chat may not delete although the person may: what a screen deletes
 * only after a check of its own, or not at all. The screens are the rule.
 */
function keptFromChat(target: FoundRecord): string | null {
  const global = isObject(target.global) ? target.global : {};
  switch (target.documentType) {
    case "grant-management/application":
      return global.stage === "CONSIDERING" || global.stage === "NO_GO"
        ? null
        : TOOL_REFUSALS.applicationKept;
    case "grant-management/evidence":
      // Unknown counts as personal: deleting one must record the erasure.
      return global.personal === false ? null : TOOL_REFUSALS.personalFileKept;
    case "grant-management/company":
      return TOOL_REFUSALS.companyKept;
    default:
      return null;
  }
}

function reactorTool(tool: ChatTool, rules: Rules): ChatTool {
  // Writes normally return just a receipt. Check any records returned
  // alongside it through the same path as an ordinary read.
  const receipt = (args: Record<string, unknown>, raw: unknown) => {
    const privacy = rules.privacy();
    return cleanResult(
      redacted(args, raw),
      (value) => hidePrivate(value, privacy),
      privacy,
      rules,
    );
  };
  const read = (clean: (args: Record<string, unknown>) => Clean): ChatTool => ({
    ...tool,
    callback: async (args, context) => {
      const raw = redacted(args, await tool.callback(args, context));
      const privacy = rules.privacy();
      return cleanResult(raw, clean(args), privacy, rules);
    },
  });
  switch (tool.name) {
    case "getDocument":
    case "getDrive":
      return read((args) => (value) => {
        const view = isObject(value)
          ? (value.document ?? value.drive)
          : undefined;
        if (!isObject(view) || typeof view.id !== "string")
          return new Refusal(TOOL_REFUSALS.unchecked);
        if (!rules.inDrive(view.id)) return new Refusal(TOOL_REFUSALS.outside);
        if (
          args.filter &&
          (view.id === rules.drives.driveId ||
            filterRefusedFor(view.documentType))
        )
          return new Refusal(FILTER_ON_PRIVATE_REFUSED);
        return hidePrivate(value, rules.privacy());
      });
    case "getDocuments":
      return read(() => (value) => {
        if (!isObject(value) || !Array.isArray(value.documents))
          return new Refusal(TOOL_REFUSALS.unchecked);
        const documents = value.documents.filter(
          (doc: unknown) =>
            isObject(doc) &&
            typeof doc.id === "string" &&
            rules.inDrive(doc.id),
        );
        return hidePrivate({ ...value, documents }, rules.privacy());
      });
    case "addActions":
      return {
        ...tool,
        callback: async (args, context) => {
          const blocked = writeBlocked(rules);
          if (blocked) return blocked;
          const why = actionsRefusal(args.actions);
          if (why) return refused(why);
          const target = await changeable(rules, targetOf(args));
          if (typeof target === "string") return refused(target);
          if (!target.documentType.startsWith("grant-management/"))
            return refused(TOOL_REFUSALS.outside);
          return receipt(args, await tool.callback(args, context));
        },
      };
    case "createDocument":
      return {
        ...tool,
        callback: async (args, context) => {
          const blocked = writeBlocked(rules);
          if (blocked) return blocked;
          const type =
            typeof args.documentType === "string" ? args.documentType : "";
          if (!CREATABLE_TYPES.includes(type))
            return refused(TOOL_REFUSALS.notCreatable(type));
          if (
            args.driveId !== undefined &&
            args.driveId !== rules.drives.driveId
          )
            return refused(TOOL_REFUSALS.otherDrive);
          const raw = await tool.callback(
            { ...args, driveId: rules.drives.driveId },
            context,
          );
          const made =
            isObject(raw) && isObject(raw.structuredContent)
              ? raw.structuredContent.documentId
              : undefined;
          if (typeof made === "string") rules.created.add(made);
          return receipt(args, raw);
        },
      };
    case "deleteDocument":
      return {
        ...tool,
        callback: async (args, context) => {
          const blocked = writeBlocked(rules);
          if (blocked) return blocked;
          const target = await changeable(rules, targetOf(args));
          if (typeof target === "string") return refused(target);
          if (target.id === rules.drives.driveId)
            return refused(TOOL_REFUSALS.driveKept);
          if (target.documentType === "grant-management/settings")
            return refused(TOOL_REFUSALS.settingsKept);
          if (!target.documentType.startsWith("grant-management/"))
            return refused(TOOL_REFUSALS.outside);
          const kept = keptFromChat(target);
          if (kept) return refused(kept);
          return receipt(
            args,
            await tool.callback({ documentId: target.id }, context),
          );
        },
      };
    default:
      // The model reads: what the models are, and their schemas.
      return {
        ...tool,
        callback: async (args, context) =>
          redacted(args, await tool.callback(args, context)),
      };
  }
}

/** Grant Management's own tools: the history, cleaned like the records it describes. */
function grantTool(tool: ChatTool, rules: Rules): ChatTool {
  return {
    ...tool,
    callback: async (args, context) => {
      const raw = redacted(args, await tool.callback(args, context));
      const privacy = rules.privacy();
      return cleanResult(
        raw,
        (value) => hidePrivateHistory(value, privacy),
        privacy,
        rules,
      );
    },
  };
}

/**
 * A vault tool, reading the vault in Settings only, with the person's own
 * access, and every document a person kept from models taken out of its answer.
 */
function vaultTool(tool: ChatTool, rules: Rules): ChatTool {
  return {
    ...tool,
    callback: async (args, context) => {
      const route = routeVaultCall(args, rules.drives);
      if ("refusal" in route) return refused(route.refusal);
      const privacy = rules.privacy();
      if (
        ABOUT_ONE_NOTE.has(tool.name) &&
        !vaultNoteReadable(args.documentId, privacy)
      )
        return refused(NOTE_REFUSED);
      const raw = redacted(args, await tool.callback(route.args, context));
      return cleanResult(
        raw,
        (value) => {
          const { value: kept, withheld } = hidePrivateVault(value, privacy);
          return withheld > 0 && isObject(kept)
            ? { ...kept, withheldFromAi: withheld }
            : kept;
        },
        privacy,
        rules,
      );
    },
  };
}
