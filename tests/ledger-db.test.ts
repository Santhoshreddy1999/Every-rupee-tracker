import assert from "node:assert/strict";
import { before, test } from "node:test";

delete process.env.DATABASE_URL;

type LedgerModule = typeof import("../src/lib/ledger.ts");
type DatesModule = typeof import("../src/lib/dates.ts");
let ledger: LedgerModule;
let dates: DatesModule;

before(async () => {
  ledger = await import("../src/lib/ledger.ts");
  dates = await import("../src/lib/dates.ts");
});

const A = "user:test-a";
const B = "user:test-b";

function entry(overrides: Record<string, unknown> = {}) {
  return {
    kind: "debit" as const,
    amountPaise: 15_000,
    channel: "gpay" as const,
    category: "food" as const,
    payee: "Meghana Foods",
    note: "",
    occurredOn: dates.todayISO(),
    ...overrides,
  };
}

test("a new viewer sees the example month, and a real entry replaces it", async () => {
  const month = dates.currentMonth();
  const first = await ledger.loadLedger(A, "production", month);
  assert.equal(first.sample, true);
  const saved = await ledger.createEntry(A, "production", entry());
  assert.equal(saved.clearedSample, true);
  assert.equal(saved.ledger.sample, false);
  assert.equal(saved.ledger.transactions.length, 1);
  const again = await ledger.loadLedger(A, "production", month);
  assert.equal(again.sample, false, "example does not come back once dismissed");
});

test("budgets flag a category that has gone over", async () => {
  const month = dates.currentMonth();
  const view = await ledger.savePlan(
    A,
    "production",
    { savingsTargetPaise: 500_000, budgets: [{ category: "food", limitPaise: 10_000 }] },
    month,
  );
  const food = view.budgets.find((line) => line.category === "food");
  assert.ok(food);
  assert.equal(food.status, "over");
  assert.equal(view.summary.savingsTargetPaise, 500_000);
  assert.ok(view.insights.some((insight) => insight.id === "budget-over"));
});

test("salary minus goal and upcoming bills drives the daily figure", async () => {
  const month = dates.currentMonth();
  await ledger.createEntry(A, "production", entry({ kind: "credit", category: "salary", channel: "bank", payee: "Salary", amountPaise: 9_200_000 }));
  const today = dates.todayISO();
  const day = Number(today.slice(8, 10));
  const { days } = dates.monthRange(month);
  if (day >= days) return;
  const added = await ledger.addRecurring(
    A,
    "production",
    { kind: "debit", amountPaise: 64_900, channel: "cred", category: "subscriptions", payee: "Netflix", note: "", day: day + 1 },
    month,
  );
  const upcoming = added.ledger.upcoming.find((item) => item.payee === "Netflix");
  assert.ok(upcoming, "netflix shows as still due");
  const s = added.ledger.summary;
  assert.equal(s.upcomingDebitPaise, 64_900);
  assert.equal(s.spendablePaise, s.remainingPaise - 64_900 - 500_000);
  assert.equal(s.dailySafePaise, Math.floor(s.spendablePaise / s.daysLeft));
});

test("repeating an entry from last month posts it once this month", async () => {
  const month = dates.currentMonth();
  const previous = dates.shiftMonth(month, -1);
  await ledger.createEntry(
    A,
    "production",
    entry({ payee: "House rent", category: "rent", channel: "phonepe", amountPaise: 2_800_000, occurredOn: `${previous}-01` }),
    { repeatMonthly: true },
  );
  const first = await ledger.loadLedger(A, "production", month);
  const second = await ledger.loadLedger(A, "production", month);
  const rents = second.transactions.filter((row) => row.payee === "House rent");
  assert.equal(rents.length, 1);
  assert.equal(rents[0].source, "recurring");
  assert.equal(rents[0].occurredOn, `${month}-01`);
  assert.equal(first.transactions.length, second.transactions.length);
  const prev = await ledger.loadLedger(A, "production", previous);
  assert.equal(prev.transactions.filter((row) => row.payee === "House rent").length, 1);
  const item = second.plan.recurring.find((row) => row.payee === "House rent");
  assert.ok(item);
  assert.equal(item.nextOn, `${dates.shiftMonth(month, 1)}-01`);
});

test("import preview remembers categories and spots duplicates", async () => {
  await ledger.createEntry(A, "production", entry({ payee: "Third Wave", category: "entertainment", amountPaise: 22_000 }));
  const text = [
    "Paid Rs 180 to Third Wave via Google Pay UPI Ref 611122223333",
    `Paid Rs 150 to Meghana Foods via PhonePe on ${dates.todayISO()}`,
    "Paid Rs 180 to Third Wave via Google Pay UPI Ref 611122223333",
  ].join("\n");
  const preview = await ledger.previewImport(A, "production", "sms", text, "upi");
  assert.equal(preview.rows.length, 3);
  assert.equal(preview.rows[0].category, "entertainment");
  assert.equal(preview.rows[0].remembered, true);
  assert.equal(preview.rows[0].channel, "gpay");
  assert.equal(preview.rows[1].duplicate, true, "same day, amount and kind as an existing entry");
  assert.equal(preview.rows[2].duplicate, true, "same UPI ref twice in one paste");

  const rows = preview.rows.map((row) => ({ ...row, source: "sms" as const }));
  const first = await ledger.commitImport(A, "production", [rows[0]], dates.currentMonth());
  assert.equal(first.imported, 1);
  const second = await ledger.commitImport(A, "production", [rows[0]], dates.currentMonth());
  assert.equal(second.imported, 0);
  assert.equal(second.skipped, 1);
});

test("another viewer sees none of it, and export only returns your rows", async () => {
  const other = await ledger.loadLedger(B, "preview", dates.currentMonth());
  assert.equal(other.transactions.length, 0);
  assert.equal(other.plan.recurring.length, 0);
  assert.equal(other.budgets.length, 0);
  const mine = await ledger.exportEntries(A, "production", null);
  assert.ok(mine.length >= 5);
  const theirs = await ledger.exportEntries(B, "preview", null);
  assert.equal(theirs.length, 0);
});

test("removing a repeating payment stops it", async () => {
  const view = await ledger.loadLedger(A, "production", dates.currentMonth());
  for (const item of view.plan.recurring) {
    await ledger.removeRecurring(A, "production", item.id, dates.currentMonth());
  }
  const after = await ledger.loadLedger(A, "production", dates.currentMonth());
  assert.equal(after.plan.recurring.length, 0);
  assert.equal(after.upcoming.length, 0);
  await assert.rejects(() => ledger.removeRecurring(B, "production", view.plan.recurring[0]?.id ?? "x", dates.currentMonth()));
});
