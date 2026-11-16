import { formatRupees } from "./money";
import type { BudgetLine, Insight, Slice } from "./types";

export type InsightInput = {
  monthLabel: string;
  status: "current" | "past" | "future";
  salaryPaise: number;
  otherCreditPaise: number;
  spentPaise: number;
  availablePaise: number;
  remainingPaise: number;
  savingsTargetPaise: number;
  upcomingDebitPaise: number;
  spendablePaise: number;
  daysLeft: number;
  daysElapsed: number;
  dailySafePaise: number | null;
  projectedSpendPaise: number | null;
  byChannel: Slice[];
  byCategory: Slice[];
  budgets: BudgetLine[];
  previousByCategory: Map<string, number>;
  fixedPaise: number;
  everydayPaise: number;
  largest: { payee: string; amountPaise: number; channelLabel: string } | null;
  debitCount: number;
};

const ORDER = [
  "no-salary",
  "over",
  "budget-over",
  "goal",
  "pace",
  "daily",
  "budget-near",
  "closed",
  "upcoming",
  "rise",
  "fixed",
  "channel",
  "category",
  "largest",
];

export function buildInsights(input: InsightInput): Insight[] {
  const insights: Insight[] = [];
  const monthName = input.monthLabel.split(" ")[0] ?? input.monthLabel;

  if (input.status === "future") {
    const list: Insight[] = [
      {
        id: "future",
        tone: "info",
        title: `${monthName} has not started`,
        body:
          input.upcomingDebitPaise > 0
            ? `${formatRupees(input.upcomingDebitPaise)} of repeating payments are already lined up for it.`
            : "Repeating payments you set in Plan will show up here before the month begins.",
      },
    ];
    return list;
  }

  if (input.salaryPaise === 0 && input.spentPaise > 0) {
    insights.push({
      id: "no-salary",
      tone: "warn",
      title: "Salary is not in the ledger",
      body: `${formatRupees(input.spentPaise)} has gone out with no salary credit for ${monthName}. Add the credit so what is left is real.`,
    });
  }

  if (input.remainingPaise < 0 && (input.availablePaise > 0 || input.spentPaise > 0)) {
    insights.push({
      id: "over",
      tone: "warn",
      title: `Over by ${formatRupees(Math.abs(input.remainingPaise))}`,
      body:
        input.salaryPaise > 0
          ? `${monthName} spend is past the salary${input.otherCreditPaise > 0 ? " and other credits" : ""} logged so far.`
          : "Spend is higher than the credits logged this month.",
    });
  } else if (input.status === "current" && input.dailySafePaise !== null && input.salaryPaise > 0) {
    const extras: string[] = [];
    if (input.upcomingDebitPaise > 0) extras.push(`${formatRupees(input.upcomingDebitPaise)} of bills still due`);
    if (input.savingsTargetPaise > 0) extras.push(`your ${formatRupees(input.savingsTargetPaise)} saving`);
    insights.push({
      id: "daily",
      tone: "ok",
      title: `${formatRupees(input.dailySafePaise)} a day`,
      body: extras.length
        ? `After ${extras.join(" and ")}, that is your room across ${input.daysLeft} ${input.daysLeft === 1 ? "day" : "days"}.`
        : `Spread across ${input.daysLeft} ${input.daysLeft === 1 ? "day" : "days"}, including today, this stays inside the salary.`,
    });
  }

  const over = input.budgets.filter((line) => line.status === "over");
  if (over.length) {
    const top = over.sort((a, b) => b.spentPaise - b.limitPaise - (a.spentPaise - a.limitPaise))[0];
    insights.push({
      id: "budget-over",
      tone: "warn",
      title: `${top.label} is ${formatRupees(top.spentPaise - top.limitPaise)} over budget`,
      body:
        over.length > 1
          ? `${over.length} categories are past their limits. ${top.label} has the biggest gap against ${formatRupees(top.limitPaise)}.`
          : `The limit is ${formatRupees(top.limitPaise)} and ${formatRupees(top.spentPaise)} has gone.`,
    });
  }

  const near = input.budgets.filter((line) => line.status === "near");
  if (near.length && input.status === "current") {
    const top = near.sort((a, b) => b.percent - a.percent)[0];
    insights.push({
      id: "budget-near",
      tone: "warn",
      title: `${top.label} at ${Math.round(top.percent)}% of budget`,
      body: `${formatRupees(Math.max(0, top.limitPaise - top.spentPaise))} left for ${top.label.toLowerCase()} with ${input.daysLeft} ${input.daysLeft === 1 ? "day" : "days"} to go.`,
    });
  }

  if (input.savingsTargetPaise > 0 && input.salaryPaise > 0) {
    if (input.status === "current" && input.spendablePaise < 0 && input.remainingPaise >= 0) {
      insights.push({
        id: "goal",
        tone: "warn",
        title: `Saving goal short by ${formatRupees(Math.abs(input.spendablePaise))}`,
        body: `What is left after bills still due does not cover the ${formatRupees(input.savingsTargetPaise)} you want to keep.`,
      });
    } else if (input.status === "past") {
      const saved = Math.max(0, input.remainingPaise);
      insights.push(
        saved >= input.savingsTargetPaise
          ? {
              id: "goal",
              tone: "ok",
              title: `Saved ${formatRupees(saved)}`,
              body: `That beats the ${formatRupees(input.savingsTargetPaise)} goal for ${monthName}.`,
            }
          : {
              id: "goal",
              tone: "warn",
              title: `Saved ${formatRupees(saved)} of ${formatRupees(input.savingsTargetPaise)}`,
              body: `${monthName} missed the saving goal by ${formatRupees(input.savingsTargetPaise - saved)}.`,
            },
      );
    }
  }

  if (
    input.status === "current" &&
    input.remainingPaise >= 0 &&
    input.projectedSpendPaise !== null &&
    input.availablePaise > 0 &&
    input.daysElapsed >= 3 &&
    input.spentPaise > 0
  ) {
    const gap = input.projectedSpendPaise - input.availablePaise;
    insights.push(
      gap > 0
        ? {
            id: "pace",
            tone: "warn",
            title: `Pace lands ${formatRupees(gap)} over`,
            body: `If the rest of ${monthName} looks like the days so far, you finish above the money credited.`,
          }
        : {
            id: "pace",
            tone: "ok",
            title: `Pace leaves ${formatRupees(Math.abs(gap))} unspent`,
            body: `Keep this rhythm and ${monthName} closes under the money credited.`,
          },
    );
  }

  if (input.status === "past" && input.savingsTargetPaise === 0 && (input.availablePaise > 0 || input.spentPaise > 0)) {
    insights.push(
      input.remainingPaise >= 0
        ? {
            id: "closed",
            tone: "ok",
            title: `${monthName} closed with ${formatRupees(input.remainingPaise)} left`,
            body: "That is salary and other credits minus everything logged.",
          }
        : {
            id: "closed",
            tone: "warn",
            title: `${monthName} closed ${formatRupees(Math.abs(input.remainingPaise))} over`,
            body: "Spend ran past the credits logged for that month.",
          },
    );
  }

  if (input.status === "current" && input.upcomingDebitPaise > 0) {
    insights.push({
      id: "upcoming",
      tone: "info",
      title: `${formatRupees(input.upcomingDebitPaise)} still to go out`,
      body: "Repeating payments due later this month are already set aside in the daily figure.",
    });
  }

  let rise: { label: string; now: number; before: number } | null = null;
  for (const slice of input.byCategory) {
    const before = input.previousByCategory.get(slice.id) ?? 0;
    if (before <= 0) continue;
    const delta = slice.amountPaise - before;
    if (delta >= 50_000 && delta / before >= 0.25 && (!rise || delta > rise.now - rise.before)) {
      rise = { label: slice.label, now: slice.amountPaise, before };
    }
  }
  if (rise) {
    const percent = Math.round(((rise.now - rise.before) / rise.before) * 100);
    insights.push({
      id: "rise",
      tone: "info",
      title: `${rise.label} up ${percent}% on last month`,
      body: `${formatRupees(rise.now)} against ${formatRupees(rise.before)} by the same point last month.`,
    });
  }

  if (input.fixedPaise > 0 && input.spentPaise > 0 && input.fixedPaise / input.spentPaise >= 0.45) {
    const percent = Math.round((input.fixedPaise / input.spentPaise) * 100);
    insights.push({
      id: "fixed",
      tone: "info",
      title: `Rent and bills are ${percent}%`,
      body: `Everyday UPI after those is ${formatRupees(input.everydayPaise)}.`,
    });
  }

  const topChannel = input.byChannel.find((slice) => slice.amountPaise > 0);
  if (topChannel && input.spentPaise > 0) {
    insights.push({
      id: "channel",
      tone: "info",
      title: `${topChannel.label} leads`,
      body: `${formatRupees(topChannel.amountPaise)} · ${topChannel.share}% of ${input.debitCount} payment${input.debitCount === 1 ? "" : "s"}.`,
    });
  }

  const topCategory = input.byCategory[0];
  if (topCategory && input.byCategory.length > 1) {
    insights.push({
      id: "category",
      tone: "info",
      title: `${topCategory.label} is the biggest category`,
      body: `${formatRupees(topCategory.amountPaise)}, ${topCategory.share}% of spend.`,
    });
  }

  if (input.largest && input.largest.amountPaise >= 100_000) {
    insights.push({
      id: "largest",
      tone: "info",
      title: `Biggest payment ${formatRupees(input.largest.amountPaise)}`,
      body: `${input.largest.payee} on ${input.largest.channelLabel}.`,
    });
  }

  insights.sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id));
  return insights.slice(0, 5);
}
