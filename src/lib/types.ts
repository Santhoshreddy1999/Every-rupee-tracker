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
};

export type LedgerSummary = {
  salaryPaise: number;
  otherCreditPaise: number;
  spentPaise: number;
  availablePaise: number;
  remainingPaise: number;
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
  insights: Insight[];
  transactions: Transaction[];
};
