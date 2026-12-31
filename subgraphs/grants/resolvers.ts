/**
 * The queries of the grants subgraph, as plain functions over a host. Each
 * starts by asking the host whether the caller may read the drive or the
 * document it names, and every row it then reads is one the caller may read.
 * A query that names a drive reads only that grants drive's own documents
 * (ADR 0023).
 *
 * None of them returns a fit score.
 */
import { GraphQLError } from "graphql";
import {
  callRow,
  earlierDecisions,
  lessonsOf,
  listCalls,
  pickCutOff,
  shownFits,
  withoutScores,
  type CallRow,
  type EarlierApplication,
  type EarlierCall,
  type IndexCallState,
  type IndexCutOff,
  type RuledOutKind,
} from "../../editors/grant-management/kit/index/index.js";
import {
  APPLICATION_TYPE,
  CALL_TYPE,
  COMPANY_TYPE,
  EVIDENCE_TYPE,
  needsPerson,
  SETTINGS_TYPE,
  type NowApplication,
  type NowCall,
  type NowCompany,
  type NowEvidence,
  type NowItem,
  type NowSettings,
} from "../../editors/grant-management/kit/now/index.js";
import { mayRead } from "../../editors/grant-management/kit/rules/may-read.js";
import type {
  CallsTable,
  RuledOutTable,
  SourcesTable,
} from "../../processors/grants-index/schema.js";
import { EVIDENCE_FILE_ID } from "../../processors/grants-files/work.js";
import type { GrantsHost, HostDocument, JobsSummary } from "./host.js";

export type RuledOutView = {
  callId: string;
  companyId: string;
  kind: RuledOutKind;
  conditionId: string | null;
  conditionNumber: string | null;
  group: string | null;
  otherCallId: string | null;
  otherApplicationId: string | null;
  awardIds: string[];
  factIds: string[];
};

export type CallRowView = {
  id: string;
  title: string | null;
  funder: string | null;
  programme: string | null;
  url: string | null;
  summary: string | null;
  status: string;
  rolling: boolean;
  cutOff: string | null;
  timeKnown: boolean | null;
  timeZone: string | null;
  daysLeft: number | null;
  aiRule: string;
  reading: string;
  amountMin: number | null;
  amountMax: number | null;
  currency: string | null;
  fundingRate: number | null;
  version: number;
  sourceId: string | null;
  ruledOut: RuledOutView[];
  applicationIds: string[];
};

/** A document's shared state with its id, as the rules read it. */
function withId<State>(document: HostDocument): State & { id: string } {
  return { ...(document.state as State), id: document.id };
}

function reason(row: RuledOutTable): RuledOutView {
  return {
    callId: row.document_id,
    companyId: row.company_id,
    kind: row.kind as RuledOutKind,
    conditionId: row.condition_id,
    conditionNumber: row.condition_number,
    group: row.group_name,
    otherCallId: row.other_call_id,
    otherApplicationId: row.other_application_id,
    awardIds: JSON.parse(row.award_ids) as string[],
    factIds: JSON.parse(row.fact_ids) as string[],
  };
}

function callView(
  id: string,
  row: Omit<CallRow, "cutOffs" | "conditions" | "externalId">,
  shown: { cutOff: IndexCutOff | null; daysLeft: number | null },
  ruledOut: RuledOutTable[],
  applicationIds: string[],
): CallRowView {
  return {
    id,
    title: row.title,
    funder: row.funder,
    programme: row.programme,
    url: row.url,
    summary: row.summary,
    status: row.status,
    rolling: row.rolling,
    cutOff: shown.cutOff?.at ?? null,
    timeKnown: shown.cutOff?.timeKnown ?? null,
    timeZone: shown.cutOff?.timeZone ?? null,
    daysLeft: shown.daysLeft,
    aiRule: row.aiRule,
    reading: row.reading,
    amountMin: row.amountMin,
    amountMax: row.amountMax,
    currency: row.currency,
    fundingRate: row.fundingRate,
    version: row.version,
    sourceId: row.sourceId,
    ruledOut: ruledOut.map(reason),
    applicationIds,
  };
}

const fromTable = (row: CallsTable) => ({
  title: row.title,
  funder: row.funder,
  programme: row.programme,
  url: row.url,
  summary: row.summary,
  status: row.status,
  rolling: row.rolling,
  aiRule: row.ai_rule,
  reading: row.reading,
  amountMin: row.amount_min,
  amountMax: row.amount_max,
  currency: row.currency,
  fundingRate: row.funding_rate,
  version: row.version,
  sourceId: row.source_id,
});

/** What a grants drive holds, as far as the caller may read it. Any other drive holds nothing. */
async function driveOf(host: GrantsHost, identifier: string) {
  const driveId = await host.assertCanRead(identifier);
  const files = await host.driveFiles(driveId);
  const idsOf = (...types: string[]) =>
    files.filter((file) => types.includes(file.documentType)).map((f) => f.id);
  const listed = new Set(files.map((file) => file.id));
  /** The ids among these that are files of the drive, each once. */
  const ownOnly = (ids: Iterable<string>) =>
    [...new Set(ids)].filter((id) => listed.has(id));
  return { driveId, idsOf, ownOnly };
}

function byCall(applications: (NowApplication | EarlierApplication)[]) {
  const found = new Map<string, string[]>();
  for (const application of applications) {
    if (application.callId == null) continue;
    found.set(application.callId, [
      ...(found.get(application.callId) ?? []),
      application.id,
    ]);
  }
  return found;
}

export async function grantsNow(
  host: GrantsHost,
  args: { driveId: string },
): Promise<{ now: string; jobs: JobsSummary; items: NowItem[] }> {
  const { driveId, idsOf, ownOnly } = await driveOf(host, args.driveId);
  const watched = idsOf(APPLICATION_TYPE, EVIDENCE_TYPE, SETTINGS_TYPE);
  const documents = await host.documentsIn(driveId, [
    ...watched,
    ...idsOf(COMPANY_TYPE),
  ]);
  const ofType = <State>(type: string) =>
    documents
      .filter((document) => document.documentType === type)
      .map((document) => withId<State>(document));

  const applications = ofType<Omit<NowApplication, "id">>(APPLICATION_TYPE);
  const callIds = ownOnly(
    applications.flatMap((each) => (each.callId ? [each.callId] : [])),
  );
  const [calls, sources, undos, missingJobs, outdatedJobs, jobs] =
    await Promise.all([
      host.documentsIn(driveId, callIds),
      host.sourceRows(driveId),
      host.undoRows(driveId, watched),
      host.missingJobs(),
      host.outdatedJobs(),
      host.jobsSummary(),
    ]);
  const now = host.now();

  return {
    now,
    jobs,
    items: needsPerson({
      now,
      applications,
      evidence: ofType<Omit<NowEvidence, "id">>(EVIDENCE_TYPE),
      settings: ofType<Omit<NowSettings, "id">>(SETTINGS_TYPE),
      companies: ofType<Omit<NowCompany, "id">>(COMPANY_TYPE),
      calls: calls
        .filter((document) => document.documentType === CALL_TYPE)
        .map((document) => withId<Omit<NowCall, "id">>(document)),
      sources: sources.map((row) => ({
        id: row.document_id,
        title: row.title,
        active: row.active,
        reader: row.reader,
        gives: row.gives,
        lastCheckAt: row.last_check_at,
        lastGoodAt: row.last_good_at,
        problem: row.problem,
      })),
      missingJobs,
      outdatedJobs,
      undos: undos.map((row) => ({
        documentId: row.document_id,
        documentType: row.document_type,
        actionType: row.action_type,
        index: row.op_index,
        at: row.at,
        by: row.by_address,
      })),
    }),
  };
}

export async function grantsCalls(
  host: GrantsHost,
  args: {
    driveId: string;
    text?: string | null;
    show?: string | null;
    limit?: number | null;
  },
): Promise<CallRowView[]> {
  const { driveId, idsOf } = await driveOf(host, args.driveId);
  const companyIds = idsOf(COMPANY_TYPE);
  const [rows, reasons, applications] = await Promise.all([
    host.callRows(driveId),
    host.ruledOutRows(driveId, companyIds),
    host.documentsIn(driveId, idsOf(APPLICATION_TYPE)),
  ]);

  const ruledOutFor = new Map<string, Set<string>>();
  const reasonsOf = new Map<string, RuledOutTable[]>();
  for (const row of reasons) {
    const companies = ruledOutFor.get(row.document_id) ?? new Set<string>();
    ruledOutFor.set(row.document_id, companies.add(row.company_id));
    reasonsOf.set(row.document_id, [
      ...(reasonsOf.get(row.document_id) ?? []),
      row,
    ]);
  }
  const applied = byCall(
    applications.map((document) => withId<EarlierApplication>(document)),
  );

  return listCalls(
    rows.map((row) => ({
      ...fromTable(row),
      id: row.document_id,
      cutOffs: JSON.parse(row.cut_offs) as IndexCutOff[],
    })),
    {
      now: host.now(),
      show:
        args.show === "RULED_OUT" || args.show === "CLOSED"
          ? args.show
          : "OPEN",
      text: args.text,
      limit: args.limit,
      ruledOutFor,
      companies: companyIds.length,
    },
  ).map(({ call, cutOff, daysLeft }) =>
    callView(
      call.id,
      call,
      { cutOff, daysLeft },
      reasonsOf.get(call.id) ?? [],
      applied.get(call.id) ?? [],
    ),
  );
}

type CallState = IndexCallState & {
  fits?: Parameters<typeof shownFits>[0];
  pastAwards?: {
    id: string;
    company: string;
    project?: string | null;
    amount?: number | null;
    year?: number | null;
    url: string;
    page?: number | null;
  }[];
};

export async function grantsCall(
  host: GrantsHost,
  args: { driveId: string; callId: string },
) {
  const { driveId, idsOf } = await driveOf(host, args.driveId);
  const callId = await host.assertCanRead(args.callId);
  // A call of another drive is not this drive's to show.
  if (!idsOf(CALL_TYPE).includes(callId)) return null;
  const document = (await host.documentsIn(driveId, [callId])).at(0);
  if (document?.documentType !== CALL_TYPE) return null;
  const state = document.state as CallState;
  const companyIds = idsOf(COMPANY_TYPE);

  const [reasons, applicationDocuments, powerBdUrl] = await Promise.all([
    host.ruledOutRows(driveId, companyIds, callId),
    host.documentsIn(driveId, idsOf(APPLICATION_TYPE)),
    host.powerBdUrl(callId),
  ]);
  const applications = applicationDocuments.map((each) =>
    withId<EarlierApplication>(each),
  );
  const otherCalls = await host.callRows(driveId, [
    ...new Set(applications.flatMap((each) => each.callId ?? [])),
  ]);
  const calls: EarlierCall[] = [
    ...otherCalls
      .filter((row) => row.document_id !== callId)
      .map((row) => ({
        id: row.document_id,
        title: row.title,
        programme: row.programme,
      })),
    { id: callId, title: state.title, programme: state.programme },
  ];

  const row = callRow(state);
  const picked = pickCutOff(row.cutOffs, { now: host.now() });
  return {
    id: callId,
    row: callView(
      callId,
      row,
      { cutOff: picked?.cutOff ?? null, daysLeft: picked?.daysLeft ?? null },
      reasons,
      byCall(applications).get(callId) ?? [],
    ),
    state: withoutScores(state),
    fits: shownFits(state.fits).filter((fit) =>
      companyIds.includes(fit.companyId),
    ),
    pastAwards: (state.pastAwards ?? []).map((award) => ({
      id: award.id,
      company: award.company,
      project: award.project ?? null,
      amount: award.amount ?? null,
      year: award.year ?? null,
      url: award.url,
      page: award.page ?? null,
    })),
    earlierDecisions: earlierDecisions({
      callId,
      programme: state.programme,
      applications,
      calls,
    }),
    powerBdUrl,
  };
}

/** The error a model's job gets for a file it must not read. */
export function notForModels(why: string): GraphQLError {
  return new GraphQLError("An AI model may not read this file.", {
    extensions: { code: "FORBIDDEN", reason: why },
  });
}

type EvidenceState = {
  kind?: string | null;
  confidential: boolean;
  personal: boolean;
};

export async function grantsPage(
  host: GrantsHost,
  args: {
    documentId: string;
    fileId?: string | null;
    page: number;
    forModel?: boolean | null;
  },
) {
  // Whoever may read the document may read its pages, confidential or not.
  const documentId = await host.assertCanRead(args.documentId);
  const document = (await host.documents([documentId])).at(0);
  if (document === undefined) return null;

  let fileId: string;
  if (document.documentType === EVIDENCE_TYPE) {
    fileId = EVIDENCE_FILE_ID;
    if (args.forModel === true) {
      // A job signs as the server, which may read everything. So a job that
      // fetches text for a model says so, and the labels decide again here.
      const state = document.state as EvidenceState;
      const file = {
        kind: "FILE" as const,
        id: documentId,
        evidenceKind: state.kind,
        confidential: state.confidential,
        personal: state.personal,
      };
      // Only the settings of the document's own grants drive rule it. In no
      // grants drive, it has no pages to serve.
      const all = await host.settingsFor(documentId);
      if (all === null) return null;
      const settings = all.length > 0 ? all : [{ keptFromModels: [] }];
      for (const each of settings) {
        const allowed = mayRead(file, each);
        if (!allowed.allowed) throw notForModels(allowed.why);
      }
    }
  } else if (document.documentType === CALL_TYPE && args.fileId) {
    fileId = args.fileId;
  } else {
    return null;
  }

  const found = await host.page(documentId, fileId, args.page);
  if (found === null) return null;
  return { documentId, fileId, page: args.page, ...found };
}

export async function grantsLessons(
  host: GrantsHost,
  args: { driveId: string; funder?: string | null },
) {
  const { driveId, idsOf, ownOnly } = await driveOf(host, args.driveId);
  const applications = (
    await host.documentsIn(driveId, idsOf(APPLICATION_TYPE))
  ).map((document) => withId<EarlierApplication>(document));
  const withLessons = applications.filter(
    (each) => (each.lessons ?? []).length > 0,
  );
  const calls = await host.documentsIn(
    driveId,
    ownOnly(withLessons.flatMap((each) => each.callId ?? [])),
  );
  return lessonsOf({
    funder: args.funder,
    applications: withLessons,
    calls: calls
      .filter((document) => document.documentType === CALL_TYPE)
      .map((document) => withId<Omit<EarlierCall, "id">>(document)),
  });
}

export async function grantsSources(
  host: GrantsHost,
  args: { driveId: string },
) {
  const driveId = await host.assertCanRead(args.driveId);
  return (await host.sourceRows(driveId)).map((row: SourcesTable) => ({
    id: row.document_id,
    title: row.title,
    url: row.url,
    reader: row.reader,
    gives: row.gives,
    active: row.active,
    lastCheckAt: row.last_check_at,
    lastGoodAt: row.last_good_at,
    lastGoodCount: row.last_good_count,
    problem: row.problem,
    failed: row.failed,
  }));
}
