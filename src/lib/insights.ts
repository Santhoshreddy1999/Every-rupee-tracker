import { formatRupees } from "./money";
import type { Insight, Slice } from "./types";

export function buildInsights(input: {
  monthLabel: string;
  status: "current" | "past" | "future";
  salaryPaise: number;
  otherCreditPaise: number;
  spentPaise: number;
  availablePaise: number;
  remainingPaise: number;
  daysLeft: number;
  daysElapsed: number;
  dailySafePaise: number | null;
  projectedSpendPaise: number | null;
  byChannel: Slice[];
  byCategory: Slice[];
  fixedPaise: number;
  everydayPaise: number;
  largest: { payee: string; amountPaise: number; channelLabel: string } | null;
  debitCount: number;
}): Insight[] {
  const insights: Insight[] = [];
  const monthName = input.monthLabel.split(" ")[0] ?? input.monthLabel;

  if (input.status === "future") {
    return [
      {
        id: "future",
        tone: "info",
        title: `${monthName} has not started`,
        body: "You can still note a salary date or a payment you already expect.",
      },
    ];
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
  } else if (
    input.status === "current" &&
    input.dailySafePaise !== null &&
    input.salaryPaise > 0 &&
    input.remainingPaise >= 0
  ) {
    insights.push({
      id: "daily",
      tone: "ok",
      title: `${formatRupees(input.dailySafePaise)} a day`,
      body:
        input.daysLeft === 1
          ? "That is what is left for today if you stay inside this month's salary."
          : `Spread across ${input.daysLeft} days, including today, this stays inside the salary.`,
    });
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
    if (gap > 0) {
      insights.push({
        id: "pace",
        tone: "warn",
        title: `Pace lands ${formatRupees(gap)} over`,
        body: `If the rest of ${monthName} looks like the days so far, you finish above the money credited.`,
      });
    } else {
      insights.push({
        id: "pace",
        tone: "ok",
        title: `Pace leaves ${formatRupees(Math.abs(gap))} unspent`,
        body: `Keep this rhythm and ${monthName} closes under the money credited.`,
      });
    }
  }

  if (input.status === "past" && (input.availablePaise > 0 || input.spentPaise > 0)) {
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

  const order = ["no-salary", "over", "pace", "daily", "closed", "fixed", "channel", "category", "largest"];
  insights.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  return insights.slice(0, 4);
}
