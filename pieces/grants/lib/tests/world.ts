/**
 * A whole world for a job to run in, held in memory: documents that run the
 * real reducers, drives, pages, a vault, the web, a model that records
 * everything it is sent, a clock and ids. Every write a job makes is signed
 * by the server, as on a running Switchboard, so a reducer that wants a
 * person refuses it here too. Nothing in it is a real company or funder.
 */
import type { Action } from "document-model";
import { GrantApplication } from "../../../../document-models/grant-application/index.js";
import { GrantCall } from "../../../../document-models/grant-call/index.js";
import { GrantCompany } from "../../../../document-models/grant-company/index.js";
import { GrantEvidence } from "../../../../document-models/grant-evidence/index.js";
import { GrantSettings } from "../../../../document-models/grant-settings/index.js";
import { GrantSource } from "../../../../document-models/grant-source/index.js";
import { GRANTS_EDITOR_ID } from "../../../../editors/grant-management/kit/drive/grants-drive.js";
import { ALICE, SERVER, signed } from "../../../../tests/support/signed.js";
import {
  TYPES,
  type ApplicationState,
  type CallState,
  type CompanyState,
  type DocumentType,
  type EvidenceState,
  type SettingsState,
  type SourceState,
} from "../documents.js";
import type {
  Doc,
  Drive,
  IntakeAnswer,
  Mail,
  ModelAnswer,
  ModelRequest,
  NewVaultSource,
  Ports,
  Rejected,
  Undo,
  VaultNote,
  WebPage,
  WebRequest,
} from "../ports.js";

type AnyDocument = {
  state: { global: unknown };
  operations: { global: { error?: string; action: { id: string } }[] };
};
type Reduce = (document: AnyDocument, action: Action) => AnyDocument;
type Module = { reducer: Reduce; create: () => AnyDocument };

// Each model's reducer takes its own document type. The world holds them all
// behind one loose shape, and only ever hands a reducer its own documents.
const module = (model: {
  reducer: unknown;
  utils: { createDocument: () => unknown };
}): Module => ({
  reducer: model.reducer as Reduce,
  create: () => model.utils.createDocument() as AnyDocument,
});

const MODULES: Record<DocumentType, Module> = {
  [TYPES.company]: module(GrantCompany),
  [TYPES.evidence]: module(GrantEvidence),
  [TYPES.call]: module(GrantCall),
  [TYPES.application]: module(GrantApplication),
  [TYPES.source]: module(GrantSource),
  [TYPES.settings]: module(GrantSettings),
};

type Entry = {
  id: string;
  type: DocumentType;
  name: string;
  driveId: string;
  document: AnyDocument;
};

/**
 * The world's one Grant Management drive. It holds every grant document, as
 * ADR 0004 has it, and is known by its preferred editor (ADR 0023), so its
 * slug is the team's own and not `grant-management`.
 */
export const COMPANY_DRIVE = "drive-company";
export const NOW = "2027-03-01T06:00:00.000Z";

/** How a file is labelled when it is added. */
export type Labels = {
  kind: NonNullable<EvidenceState["kind"]>;
  confidential: boolean;
  personal: boolean;
};

/** A file a model may read. */
export const OPEN: Labels = {
  kind: "REGISTER_EXTRACT",
  confidential: false,
  personal: false,
};

/** The four kinds of file no model may read, by name. */
export const PRIVATE: [string, Labels][] = [
  [
    "a confidential file",
    { kind: "OTHER", confidential: true, personal: false },
  ],
  ["a CV", { kind: "CV", confidential: true, personal: true }],
  [
    "an employment form",
    { kind: "EMPLOYMENT_FORM", confidential: true, personal: true },
  ],
  ["a personal file", { kind: "LETTER", confidential: true, personal: true }],
];

/** One write a job made, as the writer port saw it. */
export type Written = { documentId: string; type: string; action: Action };

export class World {
  readonly entries = new Map<string, Entry>();
  readonly drives: Drive[] = [
    {
      id: COMPANY_DRIVE,
      slug: "northwind",
      name: "Northwind",
      preferredEditor: GRANTS_EDITOR_ID,
    },
  ];
  readonly pageTexts = new Map<string, string[]>();
  /** Every read of pages, so a test can see that a private file was never opened. */
  readonly pagesRead: string[] = [];
  /** The vault's scopes of work. */
  plans: VaultNote[] = [];
  notes: VaultNote[] = [];
  /** Every source a job gave the vault's intake. */
  readonly intake: NewVaultSource[] = [];
  /**
   * What the intake answers next, in order. With none left it takes the
   * source and names it `vault-source-` and a number.
   */
  readonly intakeAnswers: (IntakeAnswer | Error)[] = [];
  readonly webPages = new Map<string, WebPage | Error>();
  readonly webAnswers: ((request: WebRequest) => {
    status: number;
    text: string;
  })[] = [];
  readonly webRequests: WebRequest[] = [];
  /** Files the web serves as bytes, by address. */
  readonly webFiles = new Map<string, Uint8Array | Error | number>();
  /** Everything any model was sent. */
  readonly sent: ModelRequest[] = [];
  /** The plan of a draft and the review by criterion, which `side` answers. */
  readonly asides: ModelRequest[] = [];
  /**
   * What a model answers to the plan of a draft and to the review by
   * criterion, so a test of the rows or the findings needn't. Null puts
   * that ask in line with the others.
   */
  readonly side: { plan: object | null; criteria: object | null } = {
    plan: { items: [], plans: [] },
    criteria: { criteria: [] },
  };
  readonly replies: (string | Error | ((request: ModelRequest) => string))[] =
    [];
  costEur = 0.25;
  standingReply: string | undefined = undefined;
  modelNames = { MAIN: "main-model-1", REVIEWER: "review-model-1" };
  now = NOW;
  readonly written: Written[] = [];
  readonly created: string[] = [];
  readonly removed: string[] = [];
  readonly refreshed: string[] = [];
  /** The refreshes that were asked to run by code only. */
  readonly mails: Mail[] = [];
  readonly erased: string[] = [];
  /** When set, asking the server to erase a document fails with this. */
  erasureFails: Error | null = null;
  /** What the index holds of undos, by drive. */
  undos: (Undo & { driveId: string })[] = [];
  /**
   * Who signs what a job writes. The server, unless a test wants to know
   * what happens when a job's action carries a person's address.
   */
  signAs = SERVER;
  private counter = 0;

  /**
   * Adds a drive with any slug. It is a Grant Management drive unless
   * `grants` is false; then it has another app's preferred editor.
   */
  drive(
    id: string,
    { slug = id, grants = true }: { slug?: string; grants?: boolean } = {},
  ): this {
    this.drives.push({
      id,
      slug,
      name: id,
      preferredEditor: grants ? GRANTS_EDITOR_ID : "some-other-app",
    });
    return this;
  }

  /** Moves documents into another drive: every document when no id is given. */
  moveTo(driveId: string, ...ids: string[]): this {
    for (const entry of this.entries.values()) {
      if (ids.length === 0 || ids.includes(entry.id)) entry.driveId = driveId;
    }
    return this;
  }

  /** Adds a document and runs the actions on it as they are: sign them to act as a person. */
  put(
    type: DocumentType,
    id: string,
    driveId: string,
    ...actions: Action[]
  ): this {
    const entry: Entry = {
      id,
      type,
      name: id,
      driveId,
      document: MODULES[type].create(),
    };
    this.entries.set(id, entry);
    for (const action of actions) this.apply(entry, action, true);
    return this;
  }

  /** Runs more actions on a document, as a person or the files processor would. */
  act(id: string, ...actions: Action[]): this {
    const entry = this.entry(id);
    for (const action of actions) this.apply(entry, action, true);
    return this;
  }

  private entry(id: string): Entry {
    const entry = this.entries.get(id);
    if (entry === undefined)
      throw new Error(`The world has no document ${id}.`);
    return entry;
  }

  /** Applies one action. In a test's own setup, a refusal is a mistake in the test. */
  private apply(entry: Entry, action: Action, strict: boolean): string | null {
    entry.document = MODULES[entry.type].reducer(entry.document, action);
    const last = entry.document.operations.global.at(-1);
    const error =
      last?.action.id === action.id ? (last.error ?? null) : "Not applied.";
    if (error !== null && strict) {
      throw new Error(`Setup: ${entry.id} refused ${action.type}: ${error}`);
    }
    return error;
  }

  state(id: string): unknown {
    return this.entry(id).document.state.global;
  }
  company = (id: string) => this.state(id) as CompanyState;
  evidence = (id: string) => this.state(id) as EvidenceState;
  call = (id: string) => this.state(id) as CallState;
  application = (id: string) => this.state(id) as ApplicationState;
  source = (id: string) => this.state(id) as SourceState;
  settings = (id: string) => this.state(id) as SettingsState;

  /** The types of the actions jobs wrote to a document, in order. */
  wrote(documentId: string): string[] {
    return this.written
      .filter((each) => each.documentId === documentId)
      .map((each) => each.action.type);
  }

  /** The pages of a file: an evidence document's one file, or a file of a call. */
  pages(documentId: string, fileId: string | null, pages: string[]): this {
    this.pageTexts.set(`${documentId}|${fileId ?? ""}`, pages);
    return this;
  }

  /** Adds an evidence document whose file was labelled and split into pages. */
  file(id: string, labels: Labels, pages: string[]): this {
    return this.put(
      TYPES.evidence,
      id,
      COMPANY_DRIVE,
      GrantEvidence.actions.setFile({
        file: { ref: REF_A, name: `${id}.pdf`, mimeType: "application/pdf" },
        at: NOW,
        ...labels,
      }),
      GrantEvidence.actions.setFileText({ pages: pages.length }),
    ).pages(id, null, pages);
  }

  /** What the model answers next. Replies are used in order. */
  reply(
    ...replies: (object | string | Error | ((r: ModelRequest) => string))[]
  ): this {
    for (const each of replies) {
      this.replies.push(
        typeof each === "object" && !(each instanceof Error)
          ? JSON.stringify(each)
          : each,
      );
    }
    return this;
  }

  /** What the model answers once the replies given in order are used up. */
  alwaysReply(reply: object): this {
    this.standingReply = JSON.stringify(reply);
    return this;
  }

  /** Everything that reached a model, as one text. */
  sentText(): string {
    return [...this.asides, ...this.sent]
      .map((each) => `${each.system}\n${each.user}`)
      .join("\n");
  }

  private toDoc(entry: Entry): Doc {
    return {
      id: entry.id,
      type: entry.type,
      name: entry.name,
      state: structuredClone(entry.document.state.global),
    };
  }

  readonly ports: Ports = {
    documents: {
      get: (id) => {
        const entry = this.entries.get(id);
        return Promise.resolve(entry ? this.toDoc(entry) : null);
      },
      find: ({ type, driveId }) =>
        Promise.resolve(
          [...this.entries.values()]
            .filter(
              (each) =>
                each.type === type &&
                (driveId === undefined || each.driveId === driveId),
            )
            .map((each) => this.toDoc(each)),
        ),
      drives: () => Promise.resolve([...this.drives]),
      driveOf: (id) => Promise.resolve(this.entries.get(id)?.driveId ?? null),
    },
    writer: {
      execute: (documentId, actions) => {
        const entry = this.entry(documentId);
        const rejected: Rejected[] = [];
        for (const action of actions) {
          this.written.push({ documentId, type: entry.type, action });
          const error = this.apply(entry, signed(action, this.signAs), false);
          if (error !== null) {
            rejected.push({ type: action.type, message: error });
          }
        }
        return Promise.resolve(rejected);
      },
      create: (type, driveId, name) => {
        const id = `created-${++this.counter}`;
        this.put(type as DocumentType, id, driveId);
        this.entry(id).name = name;
        this.created.push(id);
        return Promise.resolve(id);
      },
      remove: (id) => {
        this.entries.delete(id);
        this.removed.push(id);
        return Promise.resolve();
      },
    },
    pages: {
      read: (documentId, fileId) => {
        const key = `${documentId}|${fileId ?? ""}`;
        this.pagesRead.push(key);
        return Promise.resolve(this.pageTexts.get(key) ?? []);
      },
    },
    vault: {
      search: (_driveId, _words, limit) =>
        Promise.resolve(this.notes.slice(0, limit)),
      plans: () => Promise.resolve(this.plans),
      notes: (_driveId, ids) =>
        Promise.resolve(
          [...this.notes, ...this.plans].filter((note) =>
            ids.includes(note.id),
          ),
        ),
    },
    vaultIntake: {
      add: (source) => {
        this.intake.push(source);
        const answer = this.intakeAnswers.shift() ?? {
          ok: true,
          sourceId: `vault-source-${this.intake.length}`,
          confirmed: true,
        };
        return answer instanceof Error
          ? Promise.reject(answer)
          : Promise.resolve(answer);
      },
    },
    web: {
      page: (url) => {
        this.webRequests.push({ url });
        const page = this.webPages.get(url);
        if (page === undefined)
          return Promise.reject(new Error("fetch failed"));
        return page instanceof Error
          ? Promise.reject(page)
          : Promise.resolve(page);
      },
      request: (request) => {
        this.webRequests.push(request);
        const answer = this.webAnswers.shift();
        return answer === undefined
          ? Promise.reject(new Error("fetch failed"))
          : Promise.resolve(answer(request));
      },
      file: (url) => {
        this.webRequests.push({ url });
        const file = this.webFiles.get(url);
        if (file === undefined || file instanceof Error) {
          return Promise.reject(file ?? new Error("fetch failed"));
        }
        return Promise.resolve(
          typeof file === "number"
            ? { status: file, bytes: new Uint8Array(0) }
            : { status: 200, bytes: file },
        );
      },
    },
    model: {
      name: (which) => this.modelNames[which],
      complete: (request) => {
        const aside = request.system.includes("Plan our application")
          ? this.side.plan
          : request.system.includes('each line of "criteria"')
            ? this.side.criteria
            : null;
        if (aside !== null) {
          this.asides.push(request);
          return Promise.resolve({
            text: JSON.stringify(aside),
            model: this.modelNames[request.which],
            costEur: this.costEur,
          });
        }
        this.sent.push(request);
        const reply = this.replies.shift() ?? this.standingReply;
        if (reply === undefined) {
          return Promise.reject(new Error("The test gave the model no reply."));
        }
        if (reply instanceof Error) return Promise.reject(reply);
        const answer: ModelAnswer = {
          text: typeof reply === "function" ? reply(request) : reply,
          model: this.modelNames[request.which],
          costEur: this.costEur,
        };
        return Promise.resolve(answer);
      },
    },
    clock: { now: () => this.now },
    ids: { next: () => `id-${++this.counter}` },
    mail: {
      send: (mail) => {
        this.mails.push(mail);
        return Promise.resolve();
      },
    },
    erasure: {
      request: (id) => {
        if (this.erasureFails !== null)
          return Promise.reject(this.erasureFails);
        this.erased.push(id);
        return Promise.resolve();
      },
    },
    undos: {
      on: (driveId) =>
        Promise.resolve(
          this.undos
            .filter((each) => each.driveId === driveId)
            .map(({ driveId: _drive, ...undo }) => undo),
        ),
    },
    refresh: {
      application: (id) => {
        this.refreshed.push(id);
        return Promise.resolve();
      },
    },
  };
}

export const DAY = "2027-03-01T00:00:00.000Z";

/** A world with a company drive whose settings have one decider, Alice. */
export function world(): World {
  return new World().put(
    TYPES.settings,
    "settings",
    COMPANY_DRIVE,
    GrantSettings.actions.setPerson({
      id: "person-alice",
      name: "Alice Example",
      address: ALICE,
      mayDecide: true,
    }),
  );
}

/** A settings action, signed by Alice, who may decide. */
export const asAlice = <T extends Action>(action: T): T =>
  signed(action, ALICE);

export const SETTINGS = GrantSettings.actions;
export const COMPANY = GrantCompany.actions;
export const EVIDENCE = GrantEvidence.actions;
export const CALL = GrantCall.actions;
export const APPLICATION = GrantApplication.actions;
export const SOURCE = GrantSource.actions;

export const REF_A = `attachment://v1:${"a".repeat(64)}` as const;
export const REF_B = `attachment://v1:${"b".repeat(64)}` as const;
