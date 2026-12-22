/**
 * Everything a job reaches outside its own code, as ports. A job is a pure
 * function over these, so a test runs it with stand-ins and no server, no
 * model and no network. `wire.ts` builds the real ones for a workflow step.
 *
 * Two rules hold the promises together:
 * - Only `write.ts` uses `writer`. It holds the fixed list of what a job may write.
 * - Only `ask-model.ts` uses `model`. It checks what a model may read.
 * A test fails if any other file touches either.
 */
import type { Action } from "document-model";

/** A document as a job reads it: its id, its type, its name and its global state. */
export type Doc<State = unknown> = {
  id: string;
  type: string;
  name: string;
  state: State;
};

/**
 * A drive as a job sees it. `preferredEditor` comes from the drive's header
 * and says whether it is a Grant Management drive (ADR 0023). The slug and
 * the name are the owner's to choose, and no job decides anything by them.
 */
export type Drive = {
  id: string;
  slug: string;
  name: string;
  preferredEditor: string | null;
};

/** Reads documents and drives. It never writes. */
export interface DocumentsPort {
  /** The document, or null when there is none with this id. */
  get(id: string): Promise<Doc | null>;
  /** Every document of a type, in one drive or in all of them. */
  find(search: { type: string; driveId?: string }): Promise<Doc[]>;
  drives(): Promise<Drive[]>;
  /** The drive that holds the document, or null when no drive does. */
  driveOf(documentId: string): Promise<string | null>;
}

/** An action the document refused, with the reducer's message. */
export type Rejected = { type: string; message: string };

/** Writes to the reactor. Only `write.ts` may call it. */
export interface WriterPort {
  /** Runs the actions on one document and reports the ones it refused. */
  execute(documentId: string, actions: Action[]): Promise<Rejected[]>;
  /** Creates an empty document in a drive and returns its id. */
  create(type: string, driveId: string, name: string): Promise<string>;
  remove(documentId: string): Promise<void>;
}

/** The pages of text the `grants-files` processor keeps for a file. */
export interface PagesPort {
  /**
   * The text of each page, in order.
   * @param fileId the file of a call, or null for an evidence document, which has one file
   * @param count how many pages the document says the file has
   */
  read(
    documentId: string,
    fileId: string | null,
    count: number,
  ): Promise<string[]>;
}

/** A note of the knowledge vault. `topics` decides whether a model may read it. */
export type VaultNote = {
  id: string;
  title: string;
  topics: string[];
  text: string;
  /**
   * The title of the vault source the note was derived from, when read by id.
   * A write-back's title says how that application fared (ADR 0043).
   */
  from?: string | null;
  /** True for a scope of work: what a team plans and has delivered, not a note. */
  plan?: boolean;
  /** The day the note was written, when read by id and known. */
  writtenOn?: string | null;
  /** When read by id: a newer note replaces this one, or another note contradicts it. */
  doubt?: "REPLACED" | "DISPUTED" | null;
};

/** Reads the knowledge vault over GraphQL. It has no way to change it. */
export interface VaultPort {
  /** Notes that match the words, best first. */
  search(driveId: string, words: string, limit: number): Promise<VaultNote[]>;
  /** The vault's scopes of work. A vault that keeps none gives an empty list. */
  plans(driveId: string): Promise<VaultNote[]>;
  /** The notes with these ids, as the vault holds them now. A missing one is left out. */
  notes(driveId: string, ids: string[]): Promise<VaultNote[]>;
}

/** A new source for the knowledge vault: the vault drive, a title and the text. */
export type NewVaultSource = {
  driveId: string;
  title: string;
  content: string;
  /** What it covers and why it is in the vault: the vault never leaves a source without one. */
  description: string;
  /** Who wrote it: the company we applied as, when known. */
  author: string | null;
  /** When it was written: the day a person approved it. */
  publishedAt: string;
};

/** Why the vault's intake didn't take a source. */
export type IntakeRefusal =
  /** The connection names no intake address and key. */
  | "NOT_SET_UP"
  /** The vault refused the source as it was (400). Nothing was written. */
  | "REFUSED"
  /** The vault refused the jobs' access (401 or 403). */
  | "NO_ACCESS"
  /** The vault couldn't be reached at all. */
  | "UNREACHABLE"
  /** Any other answer, such as a 502 after the vault rolled the source back. */
  | "FAILED";

export type IntakeAnswer =
  | {
      ok: true;
      sourceId: string;
      /** False when the vault wrote the source but couldn't read it back yet. */
      confirmed: boolean;
    }
  | {
      ok: false;
      why: IntakeRefusal;
      status: number | null;
      /** The vault's own words, for a refusal it explains. */
      message: string | null;
    };

/**
 * Adds a source to the knowledge vault through the vault's own intake, so
 * the vault's pipeline makes notes of it. Only the Give back job uses it,
 * and it can do nothing else to the vault: no note, link or other write.
 */
export interface VaultIntakePort {
  add(source: NewVaultSource): Promise<IntakeAnswer>;
}

export type WebLink = { href: string; text: string };

export type WebPage = {
  status: number;
  /** The visible text of the page. */
  text: string;
  /** Its links, made absolute. */
  links: WebLink[];
};

export type WebRequest = {
  url: string;
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  /** Parts of a multipart form, each sent with its own content type. */
  form?: { name: string; value: string; contentType: string }[];
};

/** Fetches from the web. A request that can't be made at all throws. */
export interface WebPort {
  page(url: string): Promise<WebPage>;
  request(request: WebRequest): Promise<{ status: number; text: string }>;
  /** A file as bytes, such as a zip of winners. Larger than a page may be. */
  file(url: string): Promise<{ status: number; bytes: Uint8Array }>;
}

/** Which model answers: the main one, or the separate one that reviews. */
export type ModelChoice = "MAIN" | "REVIEWER";

/** What a model is sent. There is no field for tools, so it can be given none. */
export type ModelRequest = {
  which: ModelChoice;
  /** Our own instructions. */
  system: string;
  /** The question and the marked data blocks. */
  user: string;
};

export type ModelAnswer = {
  text: string;
  /** The model's name, as the provider reports it. */
  model: string;
  /** What this answer cost, in euros. */
  costEur: number;
};

/** The AI provider. Only `ask-model.ts` may call it. */
/** Why the model service refused a request that trying again won't fix. */
export type ModelRefusal = "KEY_REFUSED" | "NO_CREDIT" | "MODEL_NOT_FOUND";

/**
 * The model service refused the request for a reason trying again won't
 * fix: the key, the account's credit or the model name. The settings record
 * it, so every screen says what an admin must change.
 */
export class ModelRefused extends Error {
  constructor(
    readonly why: ModelRefusal,
    readonly status: number,
  ) {
    super(`The model endpoint answered ${status}.`);
    this.name = "ModelRefused";
  }
}

/**
 * The model service gave no usable answer, after the adapter tried again
 * where that may help. `passing` is true for what may pass on its own: no
 * answer in time, a lost connection, a rate limit, a server error or a
 * broken answer. False for a request the service refused as it was, such
 * as one too long for the model. The service's body is never kept: it may
 * repeat what was sent.
 */
export class ModelFailed extends Error {
  constructor(
    readonly status: number | null,
    readonly passing: boolean,
  ) {
    super(
      status === null
        ? "The model endpoint didn't answer."
        : `The model endpoint answered ${status}.`,
    );
    this.name = "ModelFailed";
  }
}

/** The refusal an HTTP status means, or null when trying again may help. */
export function refusalOf(status: number): ModelRefusal | null {
  if (status === 401 || status === 403) return "KEY_REFUSED";
  if (status === 402) return "NO_CREDIT";
  if (status === 404) return "MODEL_NOT_FOUND";
  return null;
}

export interface ModelPort {
  /** The configured name of a model, known before any call. */
  name(which: ModelChoice): string;
  complete(request: ModelRequest): Promise<ModelAnswer>;
}

export interface ClockPort {
  /** Now, as a full ISO date-time in UTC. */
  now(): string;
}

export interface IdsPort {
  /** A new id that nothing else has. */
  next(): string;
}

export type Mail = { to: string[]; subject: string; text: string };

/**
 * Sends email, for the Remind job. A piece can't call another piece, so the
 * real side hands the mail to the workflow's next step, which is the SMTP
 * piece's.
 */
export interface MailPort {
  send(mail: Mail): Promise<void>;
}

/**
 * Asks the server to erase a deleted document, for the Clean up job. It
 * throws when the server can't be asked, and the job then reports the
 * document so an admin can ask.
 */
export interface ErasurePort {
  request(documentId: string): Promise<void>;
}

/** An undo the index recorded: the platform took an operation back without asking a reducer. */
export type Undo = {
  documentId: string;
  documentType: string;
  /** RETRACT, UNDO or REDO. */
  actionType: string;
  /** The operation's place in its scope. */
  index: number;
  at: string;
  by: string | null;
};

/** Reads the undos on a company drive's applications, evidence and settings. */
export interface UndosPort {
  on(driveId: string): Promise<Undo[]>;
}

/**
 * Brings one application up to date with its call, its company and the
 * coded checks. Find facts, Read evidence, Watch, Read call and Suggest end
 * with it. The Refresh application job answers, in the same step.
 */
export interface RefreshPort {
  application(applicationId: string): Promise<void>;
}

export type Ports = {
  documents: DocumentsPort;
  writer: WriterPort;
  pages: PagesPort;
  vault: VaultPort;
  vaultIntake: VaultIntakePort;
  web: WebPort;
  model: ModelPort;
  clock: ClockPort;
  ids: IdsPort;
  mail: MailPort;
  erasure: ErasurePort;
  undos: UndosPort;
  refresh: RefreshPort;
};
