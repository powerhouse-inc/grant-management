/**
 * The index of calls: one row per call, why a call is ruled out for a
 * company, one row per source, and every undo on an application, evidence
 * or the settings.
 *
 * The factory builds one for every Grant Management drive (ADR 0023), and
 * each writes its own drive's namespace. The host gives every processor the
 * documents of every drive, and this one indexes them all: the `grants`
 * subgraph keeps only the rows whose document is a file of the drive asked
 * about. Indexing only this drive's documents would need to know a
 * document's drive before indexing it, and a document's operations can
 * arrive before the drive lists it. Its rows would then be lost until the
 * document next changed. A few extra rows are the price of never losing one.
 * A call, a company and an application of one drive only refer to each
 * other, so what one drive's rows say never depends on another drive.
 *
 * It never throws. An error would stop the processor until an admin
 * restarts it, and every row here is written again from the document's
 * state the next time the document changes.
 */
import { deletedDocumentId } from "@powerhousedao/shared/processors";
import type { OperationWithContext } from "document-model";
import {
  callRow,
  groupsOf,
  ruledOut,
  sourceRow,
  undoOf,
  type IndexCallState,
  type IndexSourceState,
  type OtherApplication,
} from "../../editors/grant-management/kit/index/index.js";
import type {
  RuleAward,
  RuleCondition,
  RuleFact,
  RuleStage,
} from "../../editors/grant-management/kit/rules/types.js";
import { makerOf } from "../../editors/grant-management/kit/rules/test-condition.js";
import {
  CaughtUpProcessor,
  type FoundDocument,
  type FoundOperation,
} from "../shared/caught-up.js";
import { up } from "./migrations.js";
import type { DB } from "./schema.js";

export const CALL_TYPE = "grant-management/call";
export const SOURCE_TYPE = "grant-management/source";
export const COMPANY_TYPE = "grant-management/company";
export const APPLICATION_TYPE = "grant-management/application";
export const EVIDENCE_TYPE = "grant-management/evidence";
export const SETTINGS_TYPE = "grant-management/settings";

/** The documents whose undos the Now screen reports. */
const UNDO_WATCHED: readonly string[] = [
  APPLICATION_TYPE,
  EVIDENCE_TYPE,
  SETTINGS_TYPE,
];

type Latest = { documentType: string; state: string; at: string };
type Found = Pick<FoundDocument, "documentType" | "state" | "at">;

type CompanyState = { facts: RuleFact[]; awards: RuleAward[] };

type ApplicationState = {
  companyId?: string | null;
  callId?: string | null;
  stage: RuleStage;
};

/** The shared state of a document, from the JSON a processor receives. */
function globalOf(resultingState: string): unknown {
  const parsed = JSON.parse(resultingState) as { global?: unknown } | null;
  return parsed?.global ?? null;
}

function list<Item>(json: string): Item[] {
  return JSON.parse(json) as Item[];
}

export class GrantsIndex extends CaughtUpProcessor<DB> {
  protected override readonly projection = 1;
  protected override readonly caughtUpTypes = [
    CALL_TYPE,
    SOURCE_TYPE,
    COMPANY_TYPE,
    APPLICATION_TYPE,
    EVIDENCE_TYPE,
    SETTINGS_TYPE,
  ];

  /** What a pass changed, to work out once at its end what is ruled out. */
  private readonly passCalls = new Set<string>();
  private readonly passCompanies = new Set<string>();

  /**
   * One namespace per drive, named here rather than from the class name,
   * which a bundler may change. The subgraph opens it with
   * `GrantsIndex.query(driveId)`. Before ADR 0023 all drives shared one
   * namespace. A new namespace is filled from the documents.
   */
  static override getNamespace(driveId: string): string {
    return `GrantsIndex_${driveId.replaceAll("-", "_")}`;
  }

  /** What went wrong last, for a test or a log reader. Empty when all is well. */
  lastFailure: string | null = null;

  protected override async deliver(
    operations: OperationWithContext[],
  ): Promise<void> {
    try {
      await this.apply(operations);
    } catch (error) {
      for (const { context } of operations) this.failed.add(context.documentId);
      this.fail("a batch of operations", error);
    }
  }

  private async apply(operations: OperationWithContext[]): Promise<void> {
    const latest = new Map<string, Latest>();
    const calls = new Set<string>();
    const companies = new Set<string>();

    for (const { operation, context } of operations) {
      const deleted = deletedDocumentId({ operation, context });
      if (deleted !== undefined) {
        // This processor's drive is gone, and its index with it.
        if (deleted === this._driveId) {
          this.ended = true;
          await this.dropNamespace();
          return;
        }
        latest.delete(deleted);
        calls.delete(deleted);
        companies.delete(deleted);
        await this.forget(deleted, companies);
        continue;
      }
      if (context.scope !== "global") continue;

      await this.noteUndo(context.documentId, context.documentType, operation);

      // A replay can leave the state out. The next live operation brings it.
      if (!context.resultingState) continue;
      latest.set(context.documentId, {
        documentType: context.documentType,
        state: context.resultingState,
        at: operation.timestampUtcMs,
      });
    }

    for (const [documentId, entry] of latest) {
      try {
        const state = globalOf(entry.state);
        await this.write(documentId, { ...entry, state }, calls, companies);
      } catch (error) {
        this.failed.add(documentId);
        this.fail(`document ${documentId}`, error);
      }
    }

    const failed = await this.ruleOut(calls, companies);
    // Any of these can be the reason, so the next start looks at all of them.
    if (failed.length > 0)
      for (const id of [...failed, ...latest.keys()]) this.failed.add(id);
  }

  /** Records an operation that takes another one back. */
  private async noteUndo(
    documentId: string,
    documentType: string,
    operation: FoundOperation,
  ): Promise<void> {
    const undo = undoOf(operation.action);
    if (undo === null || !UNDO_WATCHED.includes(documentType)) return;
    await this.relationalDb
      .insertInto("undos")
      .values({
        document_id: documentId,
        scope: "global",
        op_index: operation.index,
        document_type: documentType,
        action_type: undo.actionType,
        target: undo.target,
        by_address: undo.by,
        at: operation.timestampUtcMs,
      })
      .onConflict((oc) => oc.doNothing())
      .execute();
  }

  protected override async takeIn(
    document: FoundDocument,
    since: number,
  ): Promise<void> {
    // The document as it is now doesn't say what was taken back. Its log does.
    if (UNDO_WATCHED.includes(document.documentType)) {
      for (const each of await this.operationsSince(document.id, since))
        await this.noteUndo(document.id, document.documentType, each);
    }
    await this.write(document.id, document, this.passCalls, this.passCompanies);
  }

  protected override async indexed(): Promise<string[]> {
    const tables = [
      "calls",
      "sources",
      "companies",
      "applications",
      "undos",
    ] as const;
    const rows = await Promise.all(
      tables.map((table) =>
        this.relationalDb
          .selectFrom(table)
          .select("document_id")
          .distinct()
          .execute(),
      ),
    );
    return rows.flat().map((row) => row.document_id);
  }

  protected override takeOut(documentId: string): Promise<void> {
    return this.forget(documentId, this.passCompanies);
  }

  protected override async passed(cutOff: boolean): Promise<void> {
    if (cutOff) {
      // Whose reasons the pass that was cut off had still to work out is not known any more.
      const all = await this.relationalDb
        .selectFrom("companies")
        .select("document_id")
        .execute();
      for (const { document_id } of all) this.passCompanies.add(document_id);
    }
    const failed = await this.ruleOut(this.passCalls, this.passCompanies);
    if (failed.length > 0)
      throw new Error(`the calls ruled out for ${failed.join(", ")}`);
    this.passCalls.clear();
    this.passCompanies.clear();
  }

  /** Writes one document's row from its state. */
  private async write(
    documentId: string,
    entry: Found,
    calls: Set<string>,
    companies: Set<string>,
  ): Promise<void> {
    if (entry.documentType === CALL_TYPE) {
      const state = entry.state as IndexCallState | null;
      if (state === null) return;
      const row = callRow(state);
      const values = {
        title: row.title,
        funder: row.funder,
        programme: row.programme,
        url: row.url,
        summary: row.summary,
        status: row.status,
        rolling: row.rolling,
        ai_rule: row.aiRule,
        reading: row.reading,
        amount_min: row.amountMin,
        amount_max: row.amountMax,
        currency: row.currency,
        funding_rate: row.fundingRate,
        version: row.version,
        source_id: row.sourceId,
        external_id: row.externalId,
        cut_offs: JSON.stringify(row.cutOffs),
        conditions: JSON.stringify(row.conditions),
        updated_at: entry.at,
      };
      await this.relationalDb
        .insertInto("calls")
        .values({ document_id: documentId, ...values })
        .onConflict((oc) => oc.column("document_id").doUpdateSet(values))
        .execute();
      calls.add(documentId);
      return;
    }

    if (entry.documentType === SOURCE_TYPE) {
      const state = entry.state as IndexSourceState | null;
      if (state === null) return;
      const row = sourceRow(state);
      const values = {
        title: row.title,
        url: row.url,
        reader: row.reader,
        gives: row.gives,
        active: row.active,
        last_check_at: row.lastCheckAt,
        last_good_at: row.lastGoodAt,
        last_good_count: row.lastGoodCount,
        problem: row.problem,
        failed: row.failed,
        updated_at: entry.at,
      };
      await this.relationalDb
        .insertInto("sources")
        .values({ document_id: documentId, ...values })
        .onConflict((oc) => oc.column("document_id").doUpdateSet(values))
        .execute();
      return;
    }

    if (entry.documentType === COMPANY_TYPE) {
      const state = entry.state as CompanyState | null;
      if (state === null) return;
      const values = {
        facts: JSON.stringify(
          state.facts.map((fact) => ({
            id: fact.id,
            key: fact.key,
            value: fact.value,
            year: fact.year ?? null,
            confirmedBy: fact.confirmedBy ?? null,
            // A size a model proposed isn't used until a person confirms it.
            madeBy: makerOf(fact),
          })),
        ),
        awards: JSON.stringify(
          state.awards.map((award) => ({
            id: award.id,
            programme: award.programme,
            project: award.project,
          })),
        ),
      };
      await this.relationalDb
        .insertInto("companies")
        .values({ document_id: documentId, ...values })
        .onConflict((oc) => oc.column("document_id").doUpdateSet(values))
        .execute();
      companies.add(documentId);
      return;
    }

    if (entry.documentType === APPLICATION_TYPE) {
      const state = entry.state as ApplicationState | null;
      if (state === null) return;
      const before = await this.relationalDb
        .selectFrom("applications")
        .select("company_id")
        .where("document_id", "=", documentId)
        .executeTakeFirst();
      const values = {
        company_id: state.companyId ?? null,
        call_id: state.callId ?? null,
        stage: state.stage,
      };
      await this.relationalDb
        .insertInto("applications")
        .values({ document_id: documentId, ...values })
        .onConflict((oc) => oc.column("document_id").doUpdateSet(values))
        .execute();
      // An application can rule other calls of its group out, for the company it had and the one it has.
      if (before?.company_id) companies.add(before.company_id);
      if (values.company_id) companies.add(values.company_id);
    }
  }

  /** Removes what a deleted document left, and notes whose exclusions changed. */
  private async forget(
    documentId: string,
    companies: Set<string>,
  ): Promise<void> {
    const application = await this.relationalDb
      .selectFrom("applications")
      .select("company_id")
      .where("document_id", "=", documentId)
      .executeTakeFirst();
    if (application?.company_id) companies.add(application.company_id);
    await this.deleteDocumentRows(documentId);
    // `deleteDocumentRows` only knows the call's column. A deleted company's reasons go here.
    await this.relationalDb
      .deleteFrom("ruled_out")
      .where("company_id", "=", documentId)
      .execute();
  }

  /**
   * Works out again why calls are ruled out: every call for a company that
   * changed, and every company for a call that changed. Gives the companies
   * it could not do that for.
   */
  private async ruleOut(
    calls: Set<string>,
    companies: Set<string>,
  ): Promise<string[]> {
    const failed: string[] = [];
    if (calls.size === 0 && companies.size === 0) return failed;
    const db = this.relationalDb;

    const allCalls = (
      await db
        .selectFrom("calls")
        .select(["document_id", "conditions"])
        .execute()
    ).map((row) => ({
      id: row.document_id,
      conditions: list<RuleCondition>(row.conditions),
    }));
    const groups = new Map(
      allCalls.map((call) => [call.id, groupsOf(call.conditions)]),
    );
    const allCompanies = await db.selectFrom("companies").selectAll().execute();
    const applications = await db
      .selectFrom("applications")
      .selectAll()
      .execute();
    // A changed call can change its groups, and through an application to it
    // what else its company may apply to.
    for (const application of applications) {
      if (
        application.call_id !== null &&
        application.company_id !== null &&
        calls.has(application.call_id)
      ) {
        companies.add(application.company_id);
      }
    }

    for (const company of allCompanies) {
      const wholeCompany = companies.has(company.document_id);
      const todo = wholeCompany
        ? allCalls
        : allCalls.filter((call) => calls.has(call.id));
      if (todo.length === 0) continue;

      const facts = list<RuleFact>(company.facts);
      const awards = list<RuleAward>(company.awards);
      const others: OtherApplication[] = applications.flatMap((application) =>
        application.company_id === company.document_id &&
        application.call_id !== null
          ? [
              {
                applicationId: application.document_id,
                callId: application.call_id,
                groups: groups.get(application.call_id) ?? [],
                stage: application.stage as RuleStage,
              },
            ]
          : [],
      );

      try {
        await this.replaceReasons(company.document_id, todo, {
          facts,
          awards,
          others,
        });
      } catch (error) {
        failed.push(company.document_id);
        this.fail(`the calls ruled out for ${company.document_id}`, error);
      }
    }
    return failed;
  }

  private async replaceReasons(
    companyId: string,
    calls: { id: string; conditions: RuleCondition[] }[],
    company: {
      facts: RuleFact[];
      awards: RuleAward[];
      others: OtherApplication[];
    },
  ): Promise<void> {
    const rows = calls.flatMap((call) =>
      // A call with nothing code can decide rules nothing out.
      call.conditions.length === 0
        ? []
        : ruledOut({ call, company, others: company.others }).map((reason) => ({
            document_id: call.id,
            company_id: companyId,
            kind: reason.kind,
            ref: reason.ref,
            condition_id: reason.conditionId,
            condition_number: reason.conditionNumber,
            group_name: reason.group,
            other_call_id: reason.otherCallId,
            other_application_id: reason.otherApplicationId,
            award_ids: JSON.stringify(reason.awardIds),
            fact_ids: JSON.stringify(reason.factIds),
          })),
    );
    await this.relationalDb.transaction().execute(async (trx) => {
      await trx
        .deleteFrom("ruled_out")
        .where("company_id", "=", companyId)
        .where(
          "document_id",
          "in",
          calls.map((call) => call.id),
        )
        .execute();
      // In parts, so one statement never carries thousands of values.
      for (let at = 0; at < rows.length; at += 200) {
        await trx
          .insertInto("ruled_out")
          .values(rows.slice(at, at + 200))
          .onConflict((oc) => oc.doNothing())
          .execute();
      }
    });
  }

  private fail(what: string, error: unknown): void {
    this.lastFailure = `${what}: ${error instanceof Error ? error.message : String(error)}`;
    console.error(`[grants-index] Could not index ${this.lastFailure}`);
  }

  override async initAndUpgrade(): Promise<void> {
    await up(this.relationalDb);
  }
}
