import assert from "node:assert/strict";
import { test } from "node:test";
import { monthStatus, shiftMonth } from "../src/lib/dates.ts";
import { buildInsights } from "../src/lib/insights.ts";
import { formatRupees, rupeesToPaise } from "../src/lib/money.ts";
import { sampleEntries } from "../src/lib/sample.ts";
import { parseEntry } from "../src/lib/validate.ts";

test("rupees keep paise exact", () => {
  assert.equal(rupeesToPaise("486.50"), 48650);
  assert.equal(rupeesToPaise("92,000"), 9_200_000);
  assert.equal(rupeesToPaise("₹1,899"), 189_900);
  assert.equal(rupeesToPaise("0"), null);
  assert.equal(rupeesToPaise("12.345"), null);
  assert.equal(formatRupees(9_200_000), "₹92,000");
  assert.equal(formatRupees(48650), "₹486.50");
  assert.equal(formatRupees(-100), "−₹1");
});

test("november counts the days still left, including today", () => {
  const status = monthStatus("2026-11", "2026-11-16");
  assert.equal(status.kind, "current");
  assert.equal(status.daysInMonth, 30);
  assert.equal(status.daysElapsed, 16);
  assert.equal(status.daysLeft, 15);
  assert.equal(monthStatus("2026-10", "2026-11-16").kind, "past");
  assert.equal(monthStatus("2026-12", "2026-11-16").kind, "future");
  assert.equal(shiftMonth("2026-12", 1), "2027-01");
});

test("example month is a mid-month salary that phonepe leads", () => {
  const entries = sampleEntries("2026-11", "2026-11-16");
  assert.equal(entries.length, 21);
  const spent = sum(entries.filter((entry) => entry.kind === "debit"));
  const salary = sum(entries.filter((entry) => entry.category === "salary"));
  const phonepe = sum(entries.filter((entry) => entry.kind === "debit" && entry.channel === "phonepe"));
  const gpay = sum(entries.filter((entry) => entry.kind === "debit" && entry.channel === "gpay"));
  assert.equal(salary, 9_200_000);
  assert.ok(phonepe > gpay);
  assert.ok(spent < salary);
  assert.equal(sampleEntries("2026-11", "2026-11-02").length, 4);
});

test("insights warn when the pace will pass the salary", () => {
  const insights = buildInsights({
    monthLabel: "November 2026",
    status: "current",
    salaryPaise: 9_200_000,
    otherCreditPaise: 0,
    spentPaise: 5_000_000,
    availablePaise: 9_200_000,
    remainingPaise: 4_200_000,
    savingsTargetPaise: 0,
    upcomingDebitPaise: 0,
    spendablePaise: 4_200_000,
    budgets: [],
    previousByCategory: new Map(),
    daysLeft: 15,
    daysElapsed: 16,
    dailySafePaise: 280_000,
    projectedSpendPaise: 9_375_000,
    byChannel: [{ id: "phonepe", label: "PhonePe", amountPaise: 3_000_000, share: 60 }],
    byCategory: [
      { id: "rent", label: "Rent", amountPaise: 2_800_000, share: 56 },
      { id: "food", label: "Food", amountPaise: 400_000, share: 8 },
    ],
    fixedPaise: 2_800_000,
    everydayPaise: 2_200_000,
    largest: { payee: "House rent", amountPaise: 2_800_000, channelLabel: "PhonePe" },
    debitCount: 12,
  });
  assert.ok(insights.some((insight) => insight.id === "pace" && insight.tone === "warn"));
  assert.ok(insights.some((insight) => insight.title.includes("PhonePe")));
  assert.ok(insights.length <= 5);
});

test("a spend cannot be filed as salary", () => {
  const bad = parseEntry(
    {
      kind: "debit",
      amount: "120",
      channel: "gpay",
      category: "salary",
      payee: "Metro",
      note: "",
      occurredOn: "2026-11-16",
    },
    "2026-11-16",
  );
  assert.equal(bad.ok, false);
  const good = parseEntry(
    {
      kind: "debit",
      amount: "120.5",
      channel: "gpay",
      category: "transport",
      payee: "Namma Metro",
      note: "",
      occurredOn: "2026-11-16",
    },
    "2026-11-16",
  );
  assert.equal(good.ok, true);
  if (good.ok) assert.equal(good.value.amountPaise, 12050);
});

function sum(entries: { amountPaise: number }[]) {
  return entries.reduce((total, entry) => total + entry.amountPaise, 0);
}
