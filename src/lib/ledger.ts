import "server-only";

import { randomUUID } from "node:crypto";
import { categoryById, channelById, type CategoryId, type ChannelId } from "./catalog";
import { monthLabel, monthRange, monthStatus, todayISO } from "./dates";
import { sql, usingLocalDatabase, withTransaction, type Sql } from "./db";
import { buildInsights } from "./insights";
import { asBool, asInt } from "./money";
import { sampleEntries, type SampleEntry } from "./sample";
import type { DaySpend, LedgerView, Slice, Transaction } from "./types";
import type { EntryInput } from "./validate";

export class LedgerError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "LedgerError";
    this.status = status;
  }
}

type Scope = { owner: string; stage: "production" | "preview" };

export async function loadLedger(owner: string, stage: Scope["stage"], month: string): Promise<LedgerView> {
  await maybeSeed({ owner, stage }, month);
  return readLedger({ owner, stage }, month);
}

export async function createEntry(owner: string, stage: Scope["stage"], input: EntryInput) {
  const clearedSample = await withTransaction(async (query) => {
    const removed = await query<{ id: string }>(
      "delete from transactions where owner = $1 and stage = $2 and sample = true returning id",
      [owner, stage],
    );
    await insertEntry(query, { owner, stage }, input, false);
    if (removed.length > 0) await dismissSample(query, { owner, stage });
    return removed.length > 0;
  });
  const ledger = await readLedger({ owner, stage }, input.occurredOn.slice(0, 7));
  return { ledger, clearedSample };
}

export async function updateEntry(owner: string, stage: Scope["stage"], id: string, input: EntryInput) {
  const updated = await withTransaction(async (query) => {
    const rows = await query<{ id: string }>(
      `update transactions
       set kind = $4, amount_paise = $5, channel = $6, category = $7, payee = $8, note = $9, occurred_on = $10::date
       where id = $1 and owner = $2 and stage = $3
       returning id`,
      [id, owner, stage, input.kind, input.amountPaise, input.channel, input.category, input.payee, input.note, input.occurredOn],
    );
    return rows.length;
  });
  if (updated === 0) throw new LedgerError(404, "That entry is no longer in the ledger.");
  return readLedger({ owner, stage }, input.occurredOn.slice(0, 7));
}

export async function deleteEntry(owner: string, stage: Scope["stage"], id: string, viewMonth: string) {
  const removed = await sql<{ id: string }>(
    "delete from transactions where id = $1 and owner = $2 and stage = $3 returning id",
    [id, owner, stage],
  );
  if (removed.length === 0) throw new LedgerError(404, "That entry is no longer in the ledger.");
  return readLedger({ owner, stage }, viewMonth);
}

export async function loadSampleMonth(owner: string, stage: Scope["stage"], month: string) {
  const { start, end } = monthRange(month);
  const real = await sql<{ n: string }>(
    `select count(*)::text as n from transactions
     where owner = $1 and stage = $2 and sample = false and occurred_on >= $3::date and occurred_on < $4::date`,
    [owner, stage, start, end],
  );
  if (asInt(real[0]?.n ?? "0") > 0) {
    throw new LedgerError(409, "This month already has your payments, so the example stays out.");
  }
  await replaceSample({ owner, stage }, month);
  return readLedger({ owner, stage }, month);
}

export async function clearSample(owner: string, stage: Scope["stage"], month: string) {
  await withTransaction(async (query) => {
    await query("delete from transactions where owner = $1 and stage = $2 and sample = true", [owner, stage]);
    await dismissSample(query, { owner, stage });
  });
  return readLedger({ owner, stage }, month);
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
    for (const entry of entries) await insertEntry(query, scope, entry, true);
  });
}

async function replaceSample(scope: Scope, month: string) {
  const entries = sampleEntries(month, todayISO());
  await withTransaction(async (query) => {
    await query("delete from transactions where owner = $1 and stage = $2 and sample = true", [scope.owner, scope.stage]);
    for (const entry of entries) {
      await insertEntry(query, scope, entry, true);
    }
  });
}

async function insertEntry(query: Sql, scope: Scope, entry: EntryInput | SampleEntry, sample: boolean) {
  await query(
    `insert into transactions
      (id, owner, stage, kind, amount_paise, channel, category, payee, note, occurred_on, sample)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::date, $11)`,
    [
      randomUUID(),
      scope.owner,
      scope.stage,
      entry.kind,
      entry.amountPaise,
      entry.channel,
      entry.category,
      entry.payee,
      entry.note,
      entry.occurredOn,
      sample,
    ],
  );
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
  }>(
    `select id, kind, amount_paise::text as amount_paise, channel, category, payee, note,
            occurred_on::text as occurred_on, sample
     from transactions
     where owner = $1 and stage = $2 and occurred_on >= $3::date and occurred_on < $4::date
     order by occurred_on desc, created_at desc
     limit 500`,
    params,
  );

  const byChannel = channelRows.map((row) => slice(row.channel, channelById(row.channel).label, asInt(row.amount_paise), spentPaise));
  const byCategory = categoryRows.map((row) =>
    slice(row.category, categoryById(row.category).label, asInt(row.amount_paise), spentPaise),
  );
  const fixedPaise = byCategory
    .filter((item) => item.id === "rent" || item.id === "bills")
    .reduce((sum, item) => sum + item.amountPaise, 0);
  const dailySafePaise =
    status.kind === "current" && remainingPaise >= 0 && status.daysLeft > 0
      ? Math.floor(remainingPaise / status.daysLeft)
      : null;
  const projectedSpendPaise =
    status.kind === "current" && status.daysElapsed > 0
      ? Math.round((spentPaise / status.daysElapsed) * status.daysInMonth)
      : null;
  const largest = largestRows[0]
    ? {
        payee: largestRows[0].payee,
        amountPaise: asInt(largestRows[0].amount_paise),
        channelLabel: channelById(largestRows[0].channel).label,
      }
    : null;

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
      daysInMonth: status.daysInMonth,
      daysElapsed: status.daysElapsed,
      daysLeft: status.daysLeft,
      dailySafePaise,
      projectedSpendPaise,
    },
    byChannel,
    byCategory,
    byDay: buildDays(month, status, today, dayRows),
    insights: buildInsights({
      monthLabel: monthLabel(month),
      status: status.kind,
      salaryPaise,
      otherCreditPaise,
      spentPaise,
      availablePaise,
      remainingPaise,
      daysLeft: status.daysLeft,
      daysElapsed: status.daysElapsed,
      dailySafePaise,
      projectedSpendPaise,
      byChannel,
      byCategory,
      fixedPaise,
      everydayPaise: Math.max(0, spentPaise - fixedPaise),
      largest,
      debitCount,
    }),
    transactions,
  };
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
