import { categoriesFor, isCategoryId, isChannelId, type CategoryId, type ChannelId, type EntryKind } from "./catalog";
import { isAllowedEntryDate } from "./dates";
import { rupeesToPaise } from "./money";

export type EntryInput = {
  kind: EntryKind;
  amountPaise: number;
  channel: ChannelId;
  category: CategoryId;
  payee: string;
  note: string;
  occurredOn: string;
};

export function parseEntry(body: unknown, today?: string): { ok: true; value: EntryInput } | { ok: false; error: string } {
  if (!body || typeof body !== "object") return { ok: false, error: "That entry could not be read." };
  const record = body as Record<string, unknown>;
  const kind = record.kind;
  if (kind !== "credit" && kind !== "debit") return { ok: false, error: "Choose spend or credit." };

  if (typeof record.amount !== "string") return { ok: false, error: "Enter the amount in rupees." };
  const amountPaise = rupeesToPaise(record.amount);
  if (amountPaise === null) return { ok: false, error: "Enter an amount greater than zero, up to two paise." };

  if (typeof record.channel !== "string" || !isChannelId(record.channel)) {
    return { ok: false, error: "Choose where the money moved." };
  }
  if (typeof record.category !== "string" || !isCategoryId(record.category)) {
    return { ok: false, error: "Choose a category." };
  }
  const allowed = categoriesFor(kind).some((category) => category.id === record.category);
  if (!allowed) return { ok: false, error: "That category does not match this entry." };

  if (typeof record.payee !== "string") return { ok: false, error: "Name who you paid." };
  const payee = clean(record.payee);
  if (!payee) return { ok: false, error: kind === "credit" ? "Name the credit." : "Name who you paid." };
  if (payee.length > 80) return { ok: false, error: "Keep the name under 80 characters." };

  const note = typeof record.note === "string" ? clean(record.note) : "";
  if (note.length > 160) return { ok: false, error: "Keep the note under 160 characters." };

  if (typeof record.occurredOn !== "string" || !isAllowedEntryDate(record.occurredOn, today)) {
    return { ok: false, error: "Choose a real date." };
  }

  return {
    ok: true,
    value: {
      kind,
      amountPaise,
      channel: record.channel,
      category: record.category,
      payee,
      note,
      occurredOn: record.occurredOn,
    },
  };
}

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

export function parseRecurring(body: unknown, today?: string): Result<Omit<EntryInput, "occurredOn"> & { day: number }> {
  if (!body || typeof body !== "object") return { ok: false, error: "That repeating payment could not be read." };
  const record = body as Record<string, unknown>;
  const day = typeof record.day === "number" ? record.day : Number(record.day);
  if (!Number.isInteger(day) || day < 1 || day > 31) return { ok: false, error: "Choose a day from 1 to 31." };
  const entry = parseEntry({ ...record, occurredOn: today ?? record.occurredOn }, today);
  if (!entry.ok) return entry;
  const { occurredOn: _unused, ...rest } = entry.value;
  void _unused;
  return { ok: true, value: { ...rest, day } };
}

export function parsePlan(body: unknown): Result<{ savingsTargetPaise: number; budgets: { category: CategoryId; limitPaise: number }[] }> {
  if (!body || typeof body !== "object") return { ok: false, error: "That plan could not be read." };
  const record = body as Record<string, unknown>;
  let savingsTargetPaise = 0;
  if (typeof record.savingsTarget === "string" && record.savingsTarget.trim() !== "" && record.savingsTarget.trim() !== "0") {
    const paise = rupeesToPaise(record.savingsTarget);
    if (paise === null) return { ok: false, error: "Enter the saving goal in rupees." };
    savingsTargetPaise = paise;
  }
  if (!Array.isArray(record.budgets) || record.budgets.length > 40) return { ok: false, error: "Those budgets could not be read." };
  const budgets: { category: CategoryId; limitPaise: number }[] = [];
  const seen = new Set<string>();
  for (const item of record.budgets) {
    if (!item || typeof item !== "object") return { ok: false, error: "Those budgets could not be read." };
    const { category, amount } = item as Record<string, unknown>;
    if (typeof category !== "string" || !isCategoryId(category) || !categoriesFor("debit").some((c) => c.id === category)) {
      return { ok: false, error: "Budgets are for spend categories only." };
    }
    if (seen.has(category)) continue;
    seen.add(category);
    if (typeof amount !== "string" || amount.trim() === "" || amount.trim() === "0") continue;
    const limitPaise = rupeesToPaise(amount);
    if (limitPaise === null) return { ok: false, error: `Enter the ${category} budget in rupees.` };
    budgets.push({ category, limitPaise });
  }
  return { ok: true, value: { savingsTargetPaise, budgets } };
}

export function parseImportRows(
  body: unknown,
  today?: string,
): Result<(EntryInput & { ref: string; source: "sms" | "csv" })[]> {
  if (!body || typeof body !== "object") return { ok: false, error: "Those entries could not be read." };
  const rows = (body as Record<string, unknown>).rows;
  if (!Array.isArray(rows) || rows.length === 0) return { ok: false, error: "Pick at least one entry to add." };
  if (rows.length > 300) return { ok: false, error: "Add up to 300 entries at a time." };
  const out: (EntryInput & { ref: string; source: "sms" | "csv" })[] = [];
  for (const [index, row] of rows.entries()) {
    const entry = parseEntry(row, today);
    if (!entry.ok) return { ok: false, error: `Row ${index + 1}: ${entry.error}` };
    const record = row as Record<string, unknown>;
    const ref = typeof record.ref === "string" ? record.ref.replace(/[^A-Za-z0-9]/g, "").slice(0, 40) : "";
    const source = record.source === "csv" ? "csv" : "sms";
    out.push({ ...entry.value, ref, source });
  }
  return { ok: true, value: out };
}

function clean(value: string): string {
  return value.replace(/[\u0000-\u001f\u007f]/g, "").trim();
}

export function isEntryId(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
