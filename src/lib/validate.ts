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

function clean(value: string): string {
  return value.replace(/[\u0000-\u001f\u007f]/g, "").trim();
}

export function isEntryId(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
