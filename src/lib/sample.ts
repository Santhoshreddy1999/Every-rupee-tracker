import type { CategoryId, ChannelId, EntryKind } from "./catalog";
import { monthRange } from "./dates";

export type SampleEntry = {
  kind: EntryKind;
  amountPaise: number;
  channel: ChannelId;
  category: CategoryId;
  payee: string;
  note: string;
  occurredOn: string;
};

const TEMPLATE: Array<Omit<SampleEntry, "occurredOn"> & { day: number }> = [
  { day: 1, kind: "credit", amountPaise: 9_200_000, channel: "bank", category: "salary", payee: "Salary", note: "November credit" },
  { day: 1, kind: "debit", amountPaise: 2_800_000, channel: "phonepe", category: "rent", payee: "House rent", note: "Whitefield flat" },
  { day: 2, kind: "debit", amountPaise: 214_600, channel: "phonepe", category: "bills", payee: "BESCOM", note: "Electricity" },
  { day: 2, kind: "debit", amountPaise: 48_650, channel: "gpay", category: "food", payee: "Swiggy", note: "" },
  { day: 3, kind: "debit", amountPaise: 12_000, channel: "gpay", category: "transport", payee: "Namma Metro", note: "" },
  { day: 3, kind: "debit", amountPaise: 73_400, channel: "phonepe", category: "groceries", payee: "Zepto", note: "" },
  { day: 4, kind: "debit", amountPaise: 189_900, channel: "amazonpay", category: "shopping", payee: "Amazon", note: "Kitchen storage" },
  { day: 4, kind: "credit", amountPaise: 45_000, channel: "bank", category: "refund", payee: "Amazon refund", note: "" },
  { day: 5, kind: "debit", amountPaise: 850_000, channel: "cred", category: "bills", payee: "HDFC credit card", note: "Card bill via CRED" },
  { day: 6, kind: "debit", amountPaise: 18_000, channel: "gpay", category: "food", payee: "Third Wave Coffee", note: "" },
  { day: 7, kind: "debit", amountPaise: 250_000, channel: "phonepe", category: "fuel", payee: "Indian Oil", note: "" },
  { day: 8, kind: "debit", amountPaise: 64_900, channel: "gpay", category: "subscriptions", payee: "Netflix", note: "" },
  { day: 8, kind: "debit", amountPaise: 24_000, channel: "phonepe", category: "groceries", payee: "Nandini", note: "" },
  { day: 9, kind: "debit", amountPaise: 126_000, channel: "phonepe", category: "groceries", payee: "More supermarket", note: "" },
  { day: 10, kind: "debit", amountPaise: 84_000, channel: "gpay", category: "health", payee: "Apollo Pharmacy", note: "" },
  { day: 11, kind: "debit", amountPaise: 245_000, channel: "amazonpay", category: "shopping", payee: "Amazon", note: "Earphones" },
  { day: 12, kind: "debit", amountPaise: 168_000, channel: "phonepe", category: "food", payee: "Truffles", note: "" },
  { day: 13, kind: "debit", amountPaise: 9_500, channel: "gpay", category: "transport", payee: "Auto", note: "" },
  { day: 14, kind: "debit", amountPaise: 49_900, channel: "cred", category: "subscriptions", payee: "YouTube Premium", note: "" },
  { day: 15, kind: "debit", amountPaise: 320_000, channel: "amazonpay", category: "shopping", payee: "Amazon Fashion", note: "" },
  { day: 16, kind: "debit", amountPaise: 32_000, channel: "gpay", category: "food", payee: "Meghana Foods", note: "" },
];

export function sampleEntries(month: string, today: string): SampleEntry[] {
  const { days } = monthRange(month);
  const current = today.slice(0, 7);
  let lastDay = days;
  if (month === current) lastDay = Number(today.slice(8, 10));
  if (month > current) lastDay = 1;

  return TEMPLATE.filter((row) => row.day <= lastDay && row.day <= days).map((row) => ({
    kind: row.kind,
    amountPaise: row.amountPaise,
    channel: row.channel,
    category: row.category,
    payee: row.payee,
    note: row.note,
    occurredOn: `${month}-${String(row.day).padStart(2, "0")}`,
  }));
}
