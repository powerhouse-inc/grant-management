import {
  AppConnectionType,
  createMockActionContext,
} from "@powerhousedao/pieces-framework";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { grants } from "../../index.js";
import { grantsCleanUpAction } from "../actions/clean-up.js";
import { grantsDraftAction } from "../actions/draft.js";
import { grantsCompanyProfileAction } from "../actions/company-profile.js";
import { grantsFindFactsAction } from "../actions/find-facts.js";
import { grantsMatchAction } from "../actions/match.js";
import { grantsReadCallAction } from "../actions/read-call.js";
import { grantsReadEvidenceAction } from "../actions/read-evidence.js";
import { grantsRefreshApplicationAction } from "../actions/refresh-application.js";
import { grantsRemindAction } from "../actions/remind.js";
import { grantsResultsAction } from "../actions/results.js";
import { grantsReviewAction } from "../actions/review.js";
import { JOB_DEFAULTS } from "../actions/settings.js";
import { grantsSuggestAction } from "../actions/suggest.js";
import { grantsWatchOpenCallsAction } from "../actions/watch-open-calls.js";
import { grantsWatchSourceAction } from "../actions/watch-source.js";
import { grantsWatchSourcesAction } from "../actions/watch-sources.js";
import { grantsWriteBackAction } from "../actions/write-back.js";
import { grantsAuth } from "../auth.js";
import { TYPES } from "../documents.js";
import { portsFor, type StepContext, type WiredPorts } from "../wire.js";
import { CONNECTION } from "./net.js";
import { scene } from "./scene.js";
import {
  APPLICATION,
  CALL,
  COMPANY,
  COMPANY_DRIVE,
  EVIDENCE,
  NOW,
  REF_A,
  SETTINGS,
  SOURCE,
  asAlice,
  world,
  type World,
} from "./world.js";

// The actions are tested on the in-memory world. `wire.test.ts` tests the real ports.
vi.mock("../wire.js", () => ({ portsFor: vi.fn() }));

const reactor = {} as StepContext["reactor"];
// A step is given every field of the connection, the empty ones too.
const auth = {
  type: AppConnectionType.CUSTOM_AUTH,
  props: {
    ...CONNECTION,
    reviewerPriceInEurPerMillion: undefined,
    reviewerPriceOutEurPerMillion: undefined,
    maxOutputTokens: undefined,
    vaultUrl: undefined,
    vaultKey: undefined,
  },
} as const;

/** The mock context has no reactor and no connection. A step in a run has both. */
const step = <Context extends object>(context: Context) => ({
  ...context,
  auth,
  reactor,
});

/** The world's ports, with an outbox like the real mail port's. */
function wired(w: World): WiredPorts {
  const ports: WiredPorts = {
    ...w.ports,
    outbox: [],
    mail: {
      send: async (mail) => {
        await w.ports.mail.send(mail);
        ports.outbox.push({
          from: "grants@northwind.example",
          to: mail.to,
          subject: mail.subject,
          body: mail.text,
        });
      },
    },
  };
  vi.mocked(portsFor).mockReturnValue(ports);
  return ports;
}

beforeEach(() => {
  vi.mocked(portsFor).mockReset();
});

describe("the grants piece", () => {
  it("lists every block", () => {
    expect(Object.keys(grants.actions())).toEqual([
      "find-facts",
      "company-profile",
      "read-evidence",
      "watch-sources",
      "watch-source",
      "watch-open-calls",
      "read-call",
      "translate",
      "suggest",
      "refresh-application",
      "match",
      "waiting-for-reading",
      "draft",
      "review",
      "results",
      "write-back",
      "remind",
      "clean-up",
    ]);
    expect(Object.keys(grants.triggers())).toEqual([]);
  });

  it("never runs a job that asks a model again from the start, and gives it as long as it can take", () => {
    expect(JOB_DEFAULTS).toEqual({
      requireReactor: "write",
      defaultTimeoutSeconds: 600,
      defaultRetry: { maxAttempts: 3 },
    });
    /** What the runtime reads from an action, besides its run. */
    type Settings = {
      name: string;
      requireReactor?: string;
      defaultTimeoutSeconds?: number;
      defaultRetry?: { maxAttempts?: number };
    };
    const limits = Object.fromEntries(
      Object.values(grants.actions()).map((action) => {
        const each = action as unknown as Settings;
        return [
          each.name,
          [
            each.requireReactor,
            each.defaultTimeoutSeconds,
            each.defaultRetry?.maxAttempts,
          ],
        ];
      }),
    );
    expect(limits).toEqual({
      "read-call": ["write", 3600, 1],
      draft: ["write", 3600, 1],
      suggest: ["write", 3600, 1],
      review: ["write", 1800, 1],
      match: ["write", 1800, 1],
      "waiting-for-reading": ["write", 600, 3],
      "refresh-application": ["write", 1800, 1],
      "find-facts": ["write", 900, 1],
      "company-profile": ["write", 900, 1],
      "read-evidence": ["write", 900, 1],
      "watch-source": ["write", 900, 1],
      translate: ["write", 600, 1],
      // These ask no model, so trying the step again costs nothing.
      "watch-sources": ["write", 600, 3],
      "watch-open-calls": ["write", 600, 3],
      results: ["write", 600, 3],
      "clean-up": ["write", 600, 3],
      remind: ["write", 600, 3],
      // Asks no model, but a second try could give the vault the same source twice.
      "write-back": ["write", 300, 1],
    });
  });

  it("checks a connection when someone saves it", async () => {
    const validate = grantsAuth.validate;
    if (validate === undefined) throw new Error("The connection has no check.");
    const check = (props: typeof CONNECTION) =>
      validate({ auth: props } as Parameters<typeof validate>[0]);
    expect(await check(CONNECTION)).toEqual({ valid: true });
    expect(
      await check({ ...CONNECTION, reviewerModelName: "main-model-1" }),
    ).toEqual({
      valid: false,
      error: "The reviewer must be a different model from the main one.",
    });
  });
});

describe("the actions run their jobs on the step's ports", () => {
  it("find-facts", async () => {
    const w = world().put(
      TYPES.company,
      "company",
      COMPANY_DRIVE,
      COMPANY.requestFacts({ at: NOW }),
    );
    wired(w);
    const context = createMockActionContext<typeof grantsFindFactsAction.props>(
      { propsValue: { companyId: "company" } },
    );
    const output = await grantsFindFactsAction.run(step(context));
    expect(output).toMatchObject({ skipped: "NOTHING_TO_READ", set: 0 });
    expect(w.wrote("company")).toEqual(["FINISH_FACTS"]);
    expect(portsFor).toHaveBeenCalledWith(
      expect.objectContaining({ auth, reactor }),
    );
  });

  it("company-profile", async () => {
    const w = world().put(
      TYPES.company,
      "company",
      COMPANY_DRIVE,
      COMPANY.requestProfile({ at: NOW }),
    );
    wired(w);
    const context = createMockActionContext<
      typeof grantsCompanyProfileAction.props
    >({ propsValue: { companyId: "company" } });
    expect(await grantsCompanyProfileAction.run(step(context))).toEqual({
      skipped: "NOTHING_TO_READ",
      proposed: 0,
    });
    expect(w.wrote("company")).toEqual(["FINISH_PROFILE"]);
  });

  it("read-evidence", async () => {
    const w = world().file(
      "cv",
      { kind: "CV", confidential: true, personal: true },
      ["A CV."],
    );
    wired(w);
    const context = createMockActionContext<
      typeof grantsReadEvidenceAction.props
    >({ propsValue: { evidenceId: "cv" } });
    expect(await grantsReadEvidenceAction.run(step(context))).toMatchObject({
      stopped: "NOT_READABLE",
    });
    expect(w.sent).toEqual([]);
  });

  it("read-call", async () => {
    const w = world().put(TYPES.call, "call", COMPANY_DRIVE);
    wired(w);
    const context = createMockActionContext<typeof grantsReadCallAction.props>({
      propsValue: { callId: "call" },
    });
    expect(await grantsReadCallAction.run(step(context))).toMatchObject({
      skipped: "NOT_ASKED",
    });
  });

  it("watch-sources, watch-source and watch-open-calls", async () => {
    const people = [
      {
        address: "0x00000000000000000000000000000000000000a1",
        name: "Alice Example",
        mayDecide: true,
      },
    ];
    const w = world()
      .put(
        TYPES.source,
        "source",
        COMPANY_DRIVE,
        SOURCE.setSource({
          title: "EU Funding & Tenders",
          reader: "EU_PORTAL",
          gives: "CALLS",
        }),
      )
      .put(
        TYPES.call,
        "call",
        COMPANY_DRIVE,
        CALL.addCallFile({
          id: "f1",
          name: "Guide",
          url: "https://northwind.example/guide.pdf",
        }),
      )
      .put(
        TYPES.application,
        "application",
        COMPANY_DRIVE,
        APPLICATION.setCall({
          callId: "call",
          companyId: "company",
          role: "ALONE",
          people,
        }),
      );
    w.webAnswers.push(() => ({
      status: 200,
      text: '{"totalResults":0,"results":[]}',
    }));
    wired(w);

    const none = createMockActionContext<typeof grantsWatchSourcesAction.props>(
      { propsValue: {} },
    );
    expect(await grantsWatchSourcesAction.run(step(none))).toEqual({
      sources: ["source"],
    });

    const one = createMockActionContext<typeof grantsWatchSourceAction.props>({
      propsValue: { sourceId: "source" },
    });
    expect(await grantsWatchSourceAction.run(step(one))).toMatchObject({
      problem: "EMPTY",
      found: 0,
    });

    const last = createMockActionContext<
      typeof grantsWatchOpenCallsAction.props
    >({ propsValue: {} });
    expect(await grantsWatchOpenCallsAction.run(step(last))).toEqual({
      asked: ["call"],
      failed: [],
    });
  });

  it("write-back", async () => {
    const w = scene();
    wired(w);
    const context = createMockActionContext<typeof grantsWriteBackAction.props>(
      { propsValue: { applicationId: "application" } },
    );
    expect(await grantsWriteBackAction.run(step(context))).toEqual({
      skipped: "NOT_ASKED",
    });
    expect(w.intake).toEqual([]);
  });

  it("runs match for the triggering application", async () => {
    const w = scene();
    wired(w);
    const context = createMockActionContext<typeof grantsMatchAction.props>({
      propsValue: { applicationId: "application", afterReading: false },
    });
    // The test gave the model no reply, so the check fails and says why.
    expect(await grantsMatchAction.run(step(context))).toEqual({
      failed: true,
      why: "The test gave the model no reply.",
    });
    expect(w.application("application").matchProblem?.code).toBe(
      "CHECK_FAILED",
    );
  });

  it("refresh-application, draft and review", async () => {
    const w = scene({ stage: "PREPARING" });
    wired(w);
    const props = { propsValue: { applicationId: "application" } };

    const refresh =
      createMockActionContext<typeof grantsRefreshApplicationAction.props>(
        props,
      );
    expect(
      await grantsRefreshApplicationAction.run(step(refresh)),
    ).toMatchObject({ banned: false, judgedByCode: 2 });

    const draft =
      createMockActionContext<typeof grantsDraftAction.props>(props);
    expect(await grantsDraftAction.run(step(draft))).toMatchObject({
      skipped: "NOT_ASKED",
    });

    const review =
      createMockActionContext<typeof grantsReviewAction.props>(props);
    expect(await grantsReviewAction.run(step(review))).toMatchObject({
      skipped: "NOT_ASKED",
    });
    expect(w.sent).toEqual([]);
  });

  it("suggest and results", async () => {
    // Suggestions start on (ADR 0046); off, Suggest still refreshes by code.
    const w = scene().act(
      "settings",
      asAlice(SETTINGS.setSuggesting({ on: false })),
    );
    wired(w);
    const none = { propsValue: {} };
    const suggest =
      createMockActionContext<typeof grantsSuggestAction.props>(none);
    expect(await grantsSuggestAction.run(step(suggest))).toMatchObject({
      off: 1,
      suggested: 0,
      refresh: { refreshed: ["application"] },
    });
    const results =
      createMockActionContext<typeof grantsResultsAction.props>(none);
    expect(await grantsResultsAction.run(step(results))).toEqual({
      sources: [],
      proposed: [],
      callsUpdated: 0,
      callsLeft: 0,
    });
  });

  it("remind hands its mail to the next step", async () => {
    const w = scene()
      .act(
        "settings",
        asAlice(
          SETTINGS.setPerson({
            id: "person-alice",
            name: "Alice Example",
            address: "0x00000000000000000000000000000000000000a1",
            email: "alice@northwind.example",
            mayDecide: true,
          }),
        ),
      )
      .put(
        TYPES.source,
        "portal",
        COMPANY_DRIVE,
        SOURCE.setSource({
          title: "Northwind Fund calls",
          url: "https://fund.example/calls",
          reader: "WEB_PAGE",
          gives: "CALLS",
        }),
        SOURCE.recordCheck({ at: NOW, count: 0, problem: "UNREACHABLE" }),
      );
    wired(w);
    const context = createMockActionContext<typeof grantsRemindAction.props>({
      propsValue: {},
    });
    const output = await grantsRemindAction.run(step(context));
    expect(output).toMatchObject({
      mails: 1,
      outbox: [
        {
          from: "grants@northwind.example",
          to: ["alice@northwind.example"],
          subject: "Grant Management: 1 thing needs you",
        },
      ],
    });

    // With nothing to say, the loop over the outbox has nothing to send.
    wired(scene());
    expect(await grantsRemindAction.run(step(context))).toMatchObject({
      mails: 0,
      outbox: [],
    });
  });

  it("clean-up", async () => {
    const w = world().put(
      TYPES.evidence,
      "cv",
      COMPANY_DRIVE,
      EVIDENCE.setFile({
        file: { ref: REF_A, name: "cv.pdf", mimeType: "application/pdf" },
        at: "2025-01-10T10:00:00.000Z",
        kind: "CV",
        confidential: true,
        personal: true,
      }),
    );
    wired(w);
    const context = createMockActionContext<typeof grantsCleanUpAction.props>({
      propsValue: {},
    });
    expect(await grantsCleanUpAction.run(step(context))).toEqual({
      deleted: ["cv"],
      erasureAsked: ["cv"],
      eraseByHand: [],
      askContractDate: [],
      kept: 0,
    });
  });
});
