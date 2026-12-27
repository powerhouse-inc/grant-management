import type { HeadsTable } from "../shared/caught-up.js";

/** The table types of `migrations.ts`. Change both together. */

export interface CallsTable {
  document_id: string;
  title: string | null;
  funder: string | null;
  programme: string | null;
  url: string | null;
  summary: string | null;
  status: string;
  rolling: boolean;
  ai_rule: string;
  reading: string;
  amount_min: number | null;
  amount_max: number | null;
  currency: string | null;
  funding_rate: number | null;
  version: number;
  source_id: string | null;
  external_id: string | null;
  cut_offs: string;
  conditions: string;
  updated_at: string;
}

export interface RuledOutTable {
  document_id: string;
  company_id: string;
  kind: string;
  ref: string;
  condition_id: string | null;
  condition_number: string | null;
  group_name: string | null;
  other_call_id: string | null;
  other_application_id: string | null;
  award_ids: string;
  fact_ids: string;
}

export interface SourcesTable {
  document_id: string;
  title: string | null;
  url: string | null;
  reader: string | null;
  gives: string;
  active: boolean;
  last_check_at: string | null;
  last_good_at: string | null;
  last_good_count: number | null;
  problem: string | null;
  failed: boolean;
  updated_at: string;
}

export interface CompaniesTable {
  document_id: string;
  facts: string;
  awards: string;
}

export interface ApplicationsTable {
  document_id: string;
  company_id: string | null;
  call_id: string | null;
  stage: string;
}

export interface UndosTable {
  document_id: string;
  scope: string;
  op_index: number;
  document_type: string;
  action_type: string;
  target: string | null;
  by_address: string | null;
  at: string;
}

export interface DB {
  heads: HeadsTable;
  calls: CallsTable;
  ruled_out: RuledOutTable;
  sources: SourcesTable;
  companies: CompaniesTable;
  applications: ApplicationsTable;
  undos: UndosTable;
}
