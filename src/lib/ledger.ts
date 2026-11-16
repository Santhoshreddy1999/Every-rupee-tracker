import "server-only";

import { randomUUID } from "node:crypto";
import { categoryById, categoryFits, channelById, isCategoryId, isChannelId, type CategoryId, type ChannelId } from "./catalog";
import { monthLabel, monthRange, monthStatus, shiftMonth, todayISO } from "./dates";
import { sql, usingLocalDatabase, withTransaction, type Sql } from "./db";
import { buildInsights } from "./insights";
import { asBool, asInt } from "./money";
import { parseMessages, parseStatement } from "./parse";
import { sampleEntries, type SampleEntry } from "./sample";
import type {
  BudgetLine,
  DaySpend,
  EntrySource,
  LedgerView,
  PreviewRow,
  RecurringItem,
  Slice,
  Transaction,
  TrendPoint,
  Upcoming,
} from "./types";
import type { EntryInput } from "./validate";

export class LedgerError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "LedgerError";
    this.status = status;
  }
}

type Stage = "production" | "preview";
type Scope = { owner: string; stage: Stage };

export type RecurringInput = Omit<EntryInput, "occurredOn"> & { day: number };
export type ImportInput = EntryInput & { ref: string; source: "sms" | "csv" };

const MAX_RECURRING = 40;
const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export async function loadLedger(owner: string, stage: Stage, month: string): Promise<LedgerView> {
  await maybeSeed({ owner, stage }, month);
  return view({ owner, stage }, month);
}

export async function createEntry(owner: string, stage: Stage, input: EntryInput, options: { repeatMonthly?: boolean } = {}) {
  const scope = { owner, stage };
  if (options.repeatMonthly) await assertRecurringRoom(scope);
  const clearedSample = await withTransaction(async (query) => {
    const cleared = await clearSampleRows(query, scope);
    const id = await insertEntry(query, scope, input, { source: "manual" });
    if (options.repeatMonthly) {
      const recurringId = randomUUID();
      await insertRecurring(query, scope, recurringId, { ...input, day: Number(input.occurredOn.slice(8, 10)) }, input.occurredOn.slice(0, 7));
      await query("insert into recurring_runs (recurring_id, month, transaction_id) values ($1, $2, $3)", [
        recurringId,
        input.occurredOn.slice(0, 7),
        id,
      ]);
    }
    return cleared;
  });
  return { ledger: await view(scope, input.occurredOn.slice(0, 7)), clearedSample };
}

export async function updateEntry(owner: string, stage: Stage, id: string, input: EntryInput) {
  const rows = await sql<{ id: string }>(
    `update transactions
     set kind = $4, amount_paise = $5, channel = $6, category = $7, payee = $8, note = $9, occurred_on = $10::date
     where id = $1 and owner = $2 and stage = $3
     returning id`,
    [id, owner, stage, input.kind, input.amountPaise, input.channel, input.category, input.payee, input.note, input.occurredOn],
  );
  if (rows.length === 0) throw new LedgerError(404, "That entry is no longer in the ledger.");
  return view({ owner, stage }, input.occurredOn.slice(0, 7));
}

export async function deleteEntry(owner: string, stage: Stage, id: string, viewMonth: string) {
  const removed = await sql<{ id: string }>(
    "delete from transactions where id = $1 and owner = $2 and stage = $3 returning id",
    [id, owner, stage],
  );
  if (removed.length === 0) throw new LedgerError(404, "That entry is no longer in the ledger.");
  return view({ owner, stage }, viewMonth);
}

export async function loadSampleMonth(owner: string, stage: Stage, month: string) {
  const { start, end } = monthRange(month);
  const real = await sql<{ n: string }>(
    `select count(*)::text as n from transactions
     where owner = $1 and stage = $2 and sample = false and occurred_on >= $3::date and occurred_on < $4::date`,
    [owner, stage, start, end],
  );
  if (asInt(real[0]?.n ?? "0") > 0) {
    throw new LedgerError(409, "This month already has your payments, so the example stays out.");
  }
  const entries = sampleEntries(month, todayISO());
  await withTransaction(async (query) => {
    await query("delete from transactions where owner = $1 and stage = $2 and sample = true", [owner, stage]);
    for (const entry of entries) await insertEntry(query, { owner, stage }, entry, { sample: true });
  });
  return view({ owner, stage }, month);
}

export async function clearSample(owner: string, stage: Stage, month: string) {
  await withTransaction(async (query) => {
    await query("delete from transactions where owner = $1 and stage = $2 and sample = true", [owner, stage]);
    await dismissSample(query, { owner, stage });
  });
  return view({ owner, stage }, month);
}

export async function savePlan(
  owner: string,
  stage: Stage,
  plan: { savingsTargetPaise: number; budgets: { category: CategoryId; limitPaise: number }[] },
  viewMonth: string,
) {
  await withTransaction(async (query) => {
    await query("delete from budgets where owner = $1 and stage = $2", [owner, stage]);
    for (const budget of plan.budgets) {
      await query("insert into budgets (owner, stage, category, limit_paise) values ($1, $2, $3, $4)", [
        owner,
        stage,
        budget.category,
        budget.limitPaise,
      ]);
    }
    await query(
      `insert into preferences (owner, stage, savings_target_paise) values ($1, $2, $3)
       on conflict (owner, stage) do update set savings_target_paise = excluded.savings_target_paise`,
      [owner, stage, plan.savingsTargetPaise],
    );
  });
  return view({ owner, stage }, viewMonth);
}

export async function addRecurring(owner: string, stage: Stage, input: RecurringInput, viewMonth: string) {
  const scope = { owner, stage };
  await assertRecurringRoom(scope);
  const today = todayISO();
  const current = today.slice(0, 7);
  const startMonth = dateInMonth(current, input.day) > today ? current : shiftMonth(current, 1);
  const clearedSample = await withTransaction(async (query) => {
    const cleared = await clearSampleRows(query, scope);
    await insertRecurring(query, scope, randomUUID(), input, startMonth);
    return cleared;
  });
  return { ledger: await view(scope, viewMonth), clearedSample };
}

export async function removeRecurring(owner: string, stage: Stage, id: string, viewMonth: string) {
  const removed = await withTransaction(async (query) => {
    const rows = await query<{ id: string }>(
      "delete from recurring where id = $1 and owner = $2 and stage = $3 returning id",
      [id, owner, stage],
    );
    if (rows.length) await query("delete from recurring_runs where recurring_id = $1", [id]);
    return rows.length;
  });
  if (!removed) throw new LedgerError(404, "That repeating payment is already gone.");
  return view({ owner, stage }, viewMonth);
}

export async function previewImport(
  owner: string,
  stage: Stage,
  format: "sms" | "csv",
  text: string,
  defaultChannel: ChannelId,
): Promise<{ rows: PreviewRow[]; skipped: number; error?: string }> {
  const today = todayISO();
  const parsed = format === "csv" ? parseStatement(text, today) : parseMessages(text, today);
  if (parsed.error) return { rows: [], skipped: parsed.skipped, error: parsed.error };
  if (parsed.rows.length === 0) return { rows: [], skipped: parsed.skipped };

  const payees = [...new Set(parsed.rows.map((row) => row.payee.toLowerCase()))];
  const memory = await sql<{ key: string; category: string; channel: string }>(
    `select distinct on (lower(payee)) lower(payee) as key, category, channel
     from transactions
     where owner = $1 and stage = $2 and sample = false and source <> 'recurring'
       and lower(payee) in (select json_array_elements_text($3::json))
     order by lower(payee), created_at desc`,
    [owner, stage, JSON.stringify(payees)],
  );
  const remembered = new Map(memory.map((row) => [row.key, row]));

  const dates = [...new Set(parsed.rows.map((row) => row.occurredOn))];
  const refs = [...new Set(parsed.rows.map((row) => row.ref).filter(Boolean))];
  const existing = await sql<{ ref: string; kind: string; amount_paise: string; occurred_on: string }>(
    `select ref, kind, amount_paise::text as amount_paise, occurred_on::text as occurred_on
     from transactions
     where owner = $1 and stage = $2 and sample = false
       and (occurred_on in (select json_array_elements_text($3::json)::date)
            or (ref <> '' and ref in (select json_array_elements_text($4::json))))`,
    [owner, stage, JSON.stringify(dates), JSON.stringify(refs)],
  );
  const knownRefs = new Set(existing.map((row) => row.ref).filter(Boolean));
  const knownKeys = new Set(existing.map((row) => `${row.occurred_on.slice(0, 10)}|${asInt(row.amount_paise)}|${row.kind}`));

  const seenRefs = new Set<string>();
  const seenRaw = new Set<string>();
  const rows: PreviewRow[] = parsed.rows.map((row) => {
    const memo = remembered.get(row.payee.toLowerCase());
    const memoCategory = memo && isCategoryId(memo.category) && categoryFits(memo.category, row.kind) ? memo.category : null;
    const memoChannel = memo && isChannelId(memo.channel) ? memo.channel : null;
    const duplicate =
      (row.ref !== "" && (knownRefs.has(row.ref) || seenRefs.has(row.ref))) ||
      seenRaw.has(row.raw) ||
      knownKeys.has(`${row.occurredOn}|${row.amountPaise}|${row.kind}`);
    if (row.ref) seenRefs.add(row.ref);
    seenRaw.add(row.raw);
    return {
      ...row,
      category: memoCategory ?? row.category,
      channel: row.channel ?? memoChannel ?? (row.kind === "credit" ? "bank" : defaultChannel),
      duplicate,
      remembered: memoCategory !== null,
    };
  });
  return { rows, skipped: parsed.skipped };
}

export async function commitImport(owner: string, stage: Stage, rows: ImportInput[], viewMonth: string) {
  const scope = { owner, stage };
  const refs = [...new Set(rows.map((row) => row.ref).filter(Boolean))];
  const result = await withTransaction(async (query) => {
    const cleared = await clearSampleRows(query, scope);
    const existing = refs.length
      ? await query<{ ref: string }>(
          `select ref from transactions
           where owner = $1 and stage = $2 and ref <> '' and ref in (select json_array_elements_text($3::json))`,
          [owner, stage, JSON.stringify(refs)],
        )
      : [];
    const taken = new Set(existing.map((row) => row.ref));
    let imported = 0;
    let skipped = 0;
    for (const row of rows) {
      if (row.ref && taken.has(row.ref)) {
        skipped += 1;
        continue;
      }
      await insertEntry(query, scope, row, { source: row.source, ref: row.ref });
      if (row.ref) taken.add(row.ref);
      imported += 1;
    }
    return { imported, skipped, cleared };
  });
  return {
    ledger: await view(scope, viewMonth),
    imported: result.imported,
    skipped: result.skipped,
    clearedSample: result.cleared,
  };
}

export async function exportEntries(owner: string, stage: Stage, month: string | null) {
  const range = month ? monthRange(month) : { start: "2000-01-01", end: "2200-01-01" };
  return sql<{
    occurred_on: string;
    kind: string;
    amount_paise: string;
    channel: string;
    category: string;
    payee: string;
    note: string;
    source: string;
    ref: string;
  }>(
    `select occurred_on::text as occurred_on, kind, amount_paise::text as amount_paise, channel, category, payee, note, source, ref
     from transactions
     where owner = $1 and stage = $2 and sample = false and occurred_on >= $3::date and occurred_on < $4::date
     order by occurred_on, created_at
     limit 20000`,
    [owner, stage, range.start, range.end],
  );
}

async function view(scope: Scope, month: string): Promise<LedgerView> {
  await postDueRecurring(scope, month);
  return readLedger(scope, month);
}

async function assertRecurringRoom(scope: Scope) {
  const rows = await sql<{ n: string }>("select count(*)::text as n from recurring where owner = $1 and stage = $2", [
    scope.owner,
    scope.stage,
  ]);
  if (asInt(rows[0]?.n ?? "0") >= MAX_RECURRING) {
    throw new LedgerError(409, `You already have ${MAX_RECURRING} repeating payments. Remove one first.`);
  }
}

async function insertRecurring(query: Sql, scope: Scope, id: string, input: RecurringInput, startMonth: string) {
  await query(
    `insert into recurring (id, owner, stage, kind, amount_paise, channel, category, payee, note, day_of_month, start_month)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [
      id,
      scope.owner,
      scope.stage,
      input.kind,
      input.amountPaise,
      input.channel,
      input.category,
      input.payee,
      input.note,
      input.day,
      startMonth,
    ],
  );
}

async function postDueRecurring(scope: Scope, month: string) {
  const today = todayISO();
  const status = monthStatus(month, today);
  if (status.kind === "future") return;
  const due = await sql<RecurringRow>(
    `select r.id, r.kind, r.amount_paise::text as amount_paise, r.channel, r.category, r.payee, r.note, r.day_of_month, r.start_month
     from recurring r
     where r.owner = $1 and r.stage = $2 and r.start_month <= $3
       and not exists (select 1 from recurring_runs x where x.recurring_id = r.id and x.month = $3)`,
    [scope.owner, scope.stage, month],
  );
  for (const row of due) {
    const date = dateInMonth(month, Number(row.day_of_month));
    if (date > today) continue;
    await withTransaction(async (query) => {
      const claimed = await query<{ recurring_id: string }>(
        "insert into recurring_runs (recurring_id, month) values ($1, $2) on conflict do nothing returning recurring_id",
        [row.id, month],
      );
      if (!claimed.length) return;
      const id = await insertEntry(
        query,
        scope,
        {
          kind: row.kind === "credit" ? "credit" : "debit",
          amountPaise: asInt(row.amount_paise),
          channel: channelById(row.channel).id,
          category: categoryById(row.category).id,
          payee: row.payee,
          note: row.note,
          occurredOn: date,
        },
        { source: "recurring" },
      );
      await query("update recurring_runs set transaction_id = $3 where recurring_id = $1 and month = $2", [row.id, month, id]);
    });
  }
}

type RecurringRow = {
  id: string;
  kind: string;
  amount_paise: string;
  channel: string;
  category: string;
  payee: string;
  note: string;
  day_of_month: number | string;
  start_month: string;
};

function dateInMonth(month: string, day: number): string {
  const { days } = monthRange(month);
  return `${month}-${String(Math.min(Math.max(day, 1), days)).padStart(2, "0")}`;
}

async function maybeSeed(scope: Scope, month: string) {
  if (!usingLocalDatabase() || scope.stage !== "production" || month !== todayISO().slice(0, 7)) return;
  const entries = sampleEntries(month, todayISO());
  await withTransaction(async (query) => {
    const prefs = await query<{ sample_dismissed: unknown }>(
      "select sample_dismissed from preferences where owner = $1 and stage = $2",
      [scope.owner, scope.stage],
    );
    if (asBool(prefs[0]?.sample_dismissed)) return;
    const existing = await query<{ n: string }>(
      "select count(*)::text as n from transactions where owner = $1 and stage = $2",
      [scope.owner, scope.stage],
    );
    if (asInt(existing[0]?.n ?? "0") > 0) return;
    for (const entry of entries) await insertEntry(query, scope, entry, { sample: true });
  });
}

async function clearSampleRows(query: Sql, scope: Scope): Promise<boolean> {
  const removed = await query<{ id: string }>(
    "delete from transactions where owner = $1 and stage = $2 and sample = true returning id",
    [scope.owner, scope.stage],
  );
  if (removed.length > 0) await dismissSample(query, scope);
  return removed.length > 0;
}

async function insertEntry(
  query: Sql,
  scope: Scope,
  entry: EntryInput | SampleEntry,
  options: { sample?: boolean; source?: EntrySource; ref?: string } = {},
): Promise<string> {
  const id = randomUUID();
  await query(
    `insert into transactions
      (id, owner, stage, kind, amount_paise, channel, category, payee, note, occurred_on, sample, source, ref)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::date, $11, $12, $13)`,
    [
      id,
      scope.owner,
      scope.stage,
      entry.kind,
      entry.amountPaise,
      entry.channel,
      entry.category,
      entry.payee,
      entry.note,
      entry.occurredOn,
      options.sample ?? false,
      options.source ?? "manual",
      options.ref ?? "",
    ],
  );
  return id;
}

async function dismissSample(query: Sql, scope: Scope) {
  await query(
    `insert into preferences (owner, stage, sample_dismissed) values ($1, $2, true)
     on conflict (owner, stage) do update set sample_dismissed = true`,
    [scope.owner, scope.stage],
  );
}

async function readLedger(scope: Scope, month: string): Promise<LedgerView> {
  const today = todayISO();
  const status = monthStatus(month, today);
  const { start, end } = monthRange(month);
  const params = [scope.owner, scope.stage, start, end];

  const totals = await sql<{
    salary_paise: string;
    other_credit_paise: string;
    spent_paise: string;
    debit_count: string;
    entry_count: string;
    any_sample: unknown;
  }>(
    `select
       coalesce(sum(amount_paise) filter (where kind = 'credit' and category = 'salary'), 0)::text as salary_paise,
       coalesce(sum(amount_paise) filter (where kind = 'credit' and category <> 'salary'), 0)::text as other_credit_paise,
       coalesce(sum(amount_paise) filter (where kind = 'debit'), 0)::text as spent_paise,
       count(*) filter (where kind = 'debit')::text as debit_count,
       count(*)::text as entry_count,
       coalesce(bool_or(sample), false) as any_sample
     from transactions
     where owner = $1 and stage = $2 and occurred_on >= $3::date and occurred_on < $4::date`,
    params,
  );
  const total = totals[0];
  const salaryPaise = asInt(total?.salary_paise ?? "0");
  const otherCreditPaise = asInt(total?.other_credit_paise ?? "0");
  const spentPaise = asInt(total?.spent_paise ?? "0");
  const availablePaise = salaryPaise + otherCreditPaise;
  const remainingPaise = availablePaise - spentPaise;
  const debitCount = asInt(total?.debit_count ?? "0");

  const channelRows = await sql<{ channel: string; amount_paise: string }>(
    `select channel, coalesce(sum(amount_paise), 0)::text as amount_paise
     from transactions
     where owner = $1 and stage = $2 and kind = 'debit' and occurred_on >= $3::date and occurred_on < $4::date
     group by channel
     order by sum(amount_paise) desc, channel`,
    params,
  );
  const categoryRows = await sql<{ category: string; amount_paise: string }>(
    `select category, coalesce(sum(amount_paise), 0)::text as amount_paise
     from transactions
     where owner = $1 and stage = $2 and kind = 'debit' and occurred_on >= $3::date and occurred_on < $4::date
     group by category
     order by sum(amount_paise) desc, category`,
    params,
  );
  const dayRows = await sql<{ day: string; amount_paise: string }>(
    `select occurred_on::text as day, coalesce(sum(amount_paise), 0)::text as amount_paise
     from transactions
     where owner = $1 and stage = $2 and kind = 'debit' and occurred_on >= $3::date and occurred_on < $4::date
     group by occurred_on
     order by occurred_on`,
    params,
  );
  const largestRows = await sql<{ payee: string; amount_paise: string; channel: string }>(
    `select payee, amount_paise::text as amount_paise, channel
     from transactions
     where owner = $1 and stage = $2 and kind = 'debit' and occurred_on >= $3::date and occurred_on < $4::date
     order by amount_paise desc, occurred_on desc
     limit 1`,
    params,
  );
  const entryRows = await sql<{
    id: string;
    kind: string;
    amount_paise: string;
    channel: string;
    category: string;
    payee: string;
    note: string;
    occurred_on: string;
    sample: unknown;
    source: string;
  }>(
    `select id, kind, amount_paise::text as amount_paise, channel, category, payee, note,
            occurred_on::text as occurred_on, sample, source
     from transactions
     where owner = $1 and stage = $2 and occurred_on >= $3::date and occurred_on < $4::date
     order by occurred_on desc, created_at desc
     limit 500`,
    params,
  );

  const previousMonth = shiftMonth(month, -1);
  const previousRange = monthRange(previousMonth);
  const previousEnd =
    status.kind === "current"
      ? `${previousMonth}-${String(Math.min(status.daysElapsed, previousRange.days)).padStart(2, "0")}`
      : null;
  const previousRows = await sql<{ category: string; amount_paise: string }>(
    `select category, coalesce(sum(amount_paise), 0)::text as amount_paise
     from transactions
     where owner = $1 and stage = $2 and kind = 'debit' and sample = false
       and occurred_on >= $3::date and occurred_on < $4::date
       and ($5::date is null or occurred_on <= $5::date)
     group by category`,
    [scope.owner, scope.stage, previousRange.start, previousRange.end, previousEnd],
  );

  const trendStart = `${shiftMonth(month, -5)}-01`;
  const trendRows = await sql<{ month: string; spent_paise: string; credit_paise: string }>(
    `select to_char(occurred_on, 'YYYY-MM') as month,
            coalesce(sum(amount_paise) filter (where kind = 'debit'), 0)::text as spent_paise,
            coalesce(sum(amount_paise) filter (where kind = 'credit'), 0)::text as credit_paise
     from transactions
     where owner = $1 and stage = $2 and occurred_on >= $3::date and occurred_on < $4::date
     group by 1`,
    [scope.owner, scope.stage, trendStart, end],
  );

  const budgetRows = await sql<{ category: string; limit_paise: string }>(
    "select category, limit_paise::text as limit_paise from budgets where owner = $1 and stage = $2 order by category",
    [scope.owner, scope.stage],
  );
  const prefRows = await sql<{ savings_target_paise: string }>(
    "select savings_target_paise::text as savings_target_paise from preferences where owner = $1 and stage = $2",
    [scope.owner, scope.stage],
  );
  const currentMonth = today.slice(0, 7);
  const recurringRows = await sql<RecurringRow & { ran_view: unknown; ran_current: unknown }>(
    `select r.id, r.kind, r.amount_paise::text as amount_paise, r.channel, r.category, r.payee, r.note, r.day_of_month, r.start_month,
            exists (select 1 from recurring_runs x where x.recurring_id = r.id and x.month = $3) as ran_view,
            exists (select 1 from recurring_runs x where x.recurring_id = r.id and x.month = $4) as ran_current
     from recurring r
     where r.owner = $1 and r.stage = $2
     order by r.day_of_month, r.created_at`,
    [scope.owner, scope.stage, month, currentMonth],
  );

  const byChannel = channelRows.map((row) => slice(row.channel, channelById(row.channel).label, asInt(row.amount_paise), spentPaise));
  const byCategory = categoryRows.map((row) =>
    slice(row.category, categoryById(row.category).label, asInt(row.amount_paise), spentPaise),
  );
  const spentByCategory = new Map(byCategory.map((item) => [item.id, item.amountPaise]));
  const previousByCategory = new Map(previousRows.map((row) => [row.category, asInt(row.amount_paise)]));

  const budgets: BudgetLine[] = budgetRows
    .map((row) => {
      const limitPaise = asInt(row.limit_paise);
      const spent = spentByCategory.get(row.category) ?? 0;
      const percent = limitPaise > 0 ? (spent / limitPaise) * 100 : 0;
      const line: BudgetLine = {
        category: categoryById(row.category).id,
        label: categoryById(row.category).label,
        limitPaise,
        spentPaise: spent,
        percent: Math.round(percent * 10) / 10,
        status: percent > 100 ? "over" : percent >= 80 ? "near" : "ok",
      };
      return line;
    })
    .sort((a, b) => b.percent - a.percent);

  const recurring: RecurringItem[] = recurringRows.map((row) => ({
    id: row.id,
    kind: row.kind === "credit" ? "credit" : "debit",
    amountPaise: asInt(row.amount_paise),
    channel: channelById(row.channel).id as ChannelId,
    category: categoryById(row.category).id as CategoryId,
    payee: row.payee,
    note: row.note,
    day: Number(row.day_of_month),
    nextOn: nextOccurrence(Number(row.day_of_month), row.start_month, asBool(row.ran_current), today),
  }));

  const upcoming: Upcoming[] =
    status.kind === "past"
      ? []
      : recurringRows
          .filter((row) => row.start_month <= month && !asBool(row.ran_view))
          .map((row) => ({
            id: row.id,
            kind: (row.kind === "credit" ? "credit" : "debit") as Upcoming["kind"],
            payee: row.payee,
            amountPaise: asInt(row.amount_paise),
            date: dateInMonth(month, Number(row.day_of_month)),
            channel: channelById(row.channel).id as ChannelId,
            category: categoryById(row.category).id as CategoryId,
          }))
          .filter((item) => status.kind === "future" || item.date > today)
          .sort((a, b) => a.date.localeCompare(b.date));
  const upcomingDebitPaise = upcoming.filter((item) => item.kind === "debit").reduce((sum, item) => sum + item.amountPaise, 0);
  const upcomingCreditPaise = upcoming.filter((item) => item.kind === "credit").reduce((sum, item) => sum + item.amountPaise, 0);
  const savingsTargetPaise = asInt(prefRows[0]?.savings_target_paise ?? "0");
  const spendablePaise = remainingPaise + upcomingCreditPaise - upcomingDebitPaise - savingsTargetPaise;

  const fixedPaise = byCategory
    .filter((item) => item.id === "rent" || item.id === "bills")
    .reduce((sum, item) => sum + item.amountPaise, 0);
  const dailySafePaise =
    status.kind === "current" && spendablePaise >= 0 && status.daysLeft > 0 ? Math.floor(spendablePaise / status.daysLeft) : null;
  const projectedSpendPaise =
    status.kind === "current" && status.daysElapsed > 0 ? Math.round((spentPaise / status.daysElapsed) * status.daysInMonth) : null;
  const largest = largestRows[0]
    ? {
        payee: largestRows[0].payee,
        amountPaise: asInt(largestRows[0].amount_paise),
        channelLabel: channelById(largestRows[0].channel).label,
      }
    : null;

  const trendMap = new Map(trendRows.map((row) => [row.month, row]));
  const trends: TrendPoint[] = [];
  for (let offset = -5; offset <= 0; offset += 1) {
    const key = shiftMonth(month, offset);
    const row = trendMap.get(key);
    trends.push({
      month: key,
      label: MONTH_SHORT[Number(key.slice(5, 7)) - 1],
      spentPaise: asInt(row?.spent_paise ?? "0"),
      creditPaise: asInt(row?.credit_paise ?? "0"),
    });
  }

  const transactions: Transaction[] = entryRows.map((row) => ({
    id: row.id,
    kind: row.kind === "credit" ? "credit" : "debit",
    amountPaise: asInt(row.amount_paise),
    channel: channelById(row.channel).id as ChannelId,
    category: categoryById(row.category).id as CategoryId,
    payee: row.payee,
    note: row.note,
    occurredOn: row.occurred_on.slice(0, 10),
    sample: asBool(row.sample),
    source: (["manual", "recurring", "sms", "csv"].includes(row.source) ? row.source : "manual") as EntrySource,
  }));

  return {
    stage: scope.stage,
    today,
    month,
    monthLabel: monthLabel(month),
    status: status.kind,
    sample: asBool(total?.any_sample),
    empty: asInt(total?.entry_count ?? "0") === 0,
    summary: {
      salaryPaise,
      otherCreditPaise,
      spentPaise,
      availablePaise,
      remainingPaise,
      savingsTargetPaise,
      upcomingDebitPaise,
      upcomingCreditPaise,
      spendablePaise,
      daysInMonth: status.daysInMonth,
      daysElapsed: status.daysElapsed,
      daysLeft: status.daysLeft,
      dailySafePaise,
      projectedSpendPaise,
    },
    byChannel,
    byCategory,
    byDay: buildDays(month, status, today, dayRows),
    budgets,
    upcoming,
    trends,
    insights: buildInsights({
      monthLabel: monthLabel(month),
      status: status.kind,
      salaryPaise,
      otherCreditPaise,
      spentPaise,
      availablePaise,
      remainingPaise,
      savingsTargetPaise,
      upcomingDebitPaise,
      spendablePaise,
      daysLeft: status.daysLeft,
      daysElapsed: status.daysElapsed,
      dailySafePaise,
      projectedSpendPaise,
      byChannel,
      byCategory,
      budgets,
      previousByCategory,
      fixedPaise,
      everydayPaise: Math.max(0, spentPaise - fixedPaise),
      largest,
      debitCount,
    }),
    transactions,
    plan: {
      savingsTargetPaise,
      budgets: budgetRows.map((row) => ({ category: categoryById(row.category).id, limitPaise: asInt(row.limit_paise) })),
      recurring,
    },
  };
}

function nextOccurrence(day: number, startMonth: string, ranCurrent: boolean, today: string): string {
  const current = today.slice(0, 7);
  let month = startMonth > current ? startMonth : current;
  let date = dateInMonth(month, day);
  if (month === current && (ranCurrent || date < today)) {
    month = shiftMonth(current, 1);
    date = dateInMonth(month, day);
  }
  return date;
}

function slice(id: string, label: string, amountPaise: number, total: number): Slice {
  const share = total > 0 ? Math.round((amountPaise / total) * 1000) / 10 : 0;
  return { id, label, amountPaise, share };
}

function buildDays(
  month: string,
  status: ReturnType<typeof monthStatus>,
  today: string,
  rows: { day: string; amount_paise: string }[],
): DaySpend[] {
  const amounts = new Map(rows.map((row) => [row.day.slice(0, 10), asInt(row.amount_paise)]));
  const days: DaySpend[] = [];
  for (let day = 1; day <= status.daysInMonth; day += 1) {
    const date = `${month}-${String(day).padStart(2, "0")}`;
    const amountPaise = amounts.get(date) ?? 0;
    let tone: DaySpend["tone"] = "quiet";
    if (status.kind === "future" || (status.kind === "current" && date > today)) tone = "future";
    else if (date === today) tone = "today";
    else if (amountPaise > 0) tone = "spent";
    days.push({ date, day, amountPaise, tone });
  }
  return days;
}
