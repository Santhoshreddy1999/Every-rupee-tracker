import type { CategoryId, ChannelId, EntryKind } from "./catalog";

export type Slice = {
  id: string;
  label: string;
  amountPaise: number;
  share: number;
};

export type DaySpend = {
  date: string;
  day: number;
  amountPaise: number;
  tone: "future" | "today" | "spent" | "quiet";
};

export type Insight = {
  id: string;
  tone: "ok" | "warn" | "info";
  title: string;
  body: string;
};

export type EntrySource = "manual" | "recurring" | "sms" | "csv";

export type Transaction = {
  id: string;
  kind: EntryKind;
  amountPaise: number;
  channel: ChannelId;
  category: CategoryId;
  payee: string;
  note: string;
  occurredOn: string;
  sample: boolean;
  source: EntrySource;
};

export type BudgetLine = {
  category: CategoryId;
  label: string;
  limitPaise: number;
  spentPaise: number;
  percent: number;
  status: "ok" | "near" | "over";
};

export type Upcoming = {
  id: string;
  kind: EntryKind;
  payee: string;
  amountPaise: number;
  date: string;
  channel: ChannelId;
  category: CategoryId;
};

export type RecurringItem = {
  id: string;
  kind: EntryKind;
  amountPaise: number;
  channel: ChannelId;
  category: CategoryId;
  payee: string;
  note: string;
  day: number;
  nextOn: string;
};

export type TrendPoint = {
  month: string;
  label: string;
  spentPaise: number;
  creditPaise: number;
};

export type LedgerSummary = {
  salaryPaise: number;
  otherCreditPaise: number;
  spentPaise: number;
  availablePaise: number;
  remainingPaise: number;
  savingsTargetPaise: number;
  upcomingDebitPaise: number;
  upcomingCreditPaise: number;
  spendablePaise: number;
  daysInMonth: number;
  daysElapsed: number;
  daysLeft: number;
  dailySafePaise: number | null;
  projectedSpendPaise: number | null;
};

export type LedgerView = {
  stage: "production" | "preview";
  today: string;
  month: string;
  monthLabel: string;
  status: "current" | "past" | "future";
  sample: boolean;
  empty: boolean;
  summary: LedgerSummary;
  byChannel: Slice[];
  byCategory: Slice[];
  byDay: DaySpend[];
  budgets: BudgetLine[];
  upcoming: Upcoming[];
  trends: TrendPoint[];
  insights: Insight[];
  transactions: Transaction[];
  plan: {
    savingsTargetPaise: number;
    budgets: { category: CategoryId; limitPaise: number }[];
    recurring: RecurringItem[];
  };
};

export type PreviewRow = {
  kind: EntryKind;
  amountPaise: number;
  payee: string;
  channel: ChannelId;
  category: CategoryId;
  occurredOn: string;
  note: string;
  ref: string;
  raw: string;
  issues: string[];
  duplicate: boolean;
  remembered: boolean;
};
