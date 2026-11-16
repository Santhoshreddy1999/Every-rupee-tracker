"use client";

import { useMemo, useState } from "react";
import { CHANNELS, categoryById, channelById, type ChannelId } from "@/lib/catalog";
import { dayHeading } from "@/lib/dates";
import { formatRupees } from "@/lib/money";
import type { Transaction } from "@/lib/types";
import { SourceBadge } from "@/components/source-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function ActivityList({
  transactions,
  monthLabel,
  onEdit,
}: {
  transactions: Transaction[];
  monthLabel: string;
  onEdit: (transaction: Transaction) => void;
}) {
  const [query, setQuery] = useState("");
  const [channel, setChannel] = useState<ChannelId | "all">("all");
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return transactions.filter((transaction) => {
      if (channel !== "all" && transaction.channel !== channel) return false;
      if (!needle) return true;
      const haystack = `${transaction.payee} ${transaction.note} ${categoryById(transaction.category).label}`.toLowerCase();
      return haystack.includes(needle);
    });
  }, [transactions, query, channel]);

  const groups: { date: string; items: Transaction[] }[] = [];
  for (const transaction of filtered) {
    const last = groups[groups.length - 1];
    if (!last || last.date !== transaction.occurredOn) groups.push({ date: transaction.occurredOn, items: [transaction] });
    else last.items.push(transaction);
  }

  return (
    <div className="mx-auto max-w-2xl">
      <Input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search payee, note, or category"
        aria-label="Search entries"
        className="h-11 bg-card"
      />
      <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
        <FilterChip active={channel === "all"} onClick={() => setChannel("all")}>
          All
        </FilterChip>
        {CHANNELS.map((item) => (
          <FilterChip key={item.id} active={channel === item.id} onClick={() => setChannel(item.id)}>
            {item.label}
          </FilterChip>
        ))}
      </div>
      {transactions.length === 0 ? (
        <p className="mt-8 text-sm text-muted-foreground">Nothing logged in {monthLabel} yet.</p>
      ) : filtered.length === 0 ? (
        <p className="mt-8 text-sm text-muted-foreground">No payments match that.</p>
      ) : (
        <div className="mt-4 space-y-5">
          {groups.map((group) => (
            <section key={group.date}>
              <h2 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{dayHeading(group.date)}</h2>
              <ul className="mt-2 divide-y divide-border overflow-hidden rounded-2xl bg-card ring-1 ring-border">
                {group.items.map((transaction) => {
                  const app = channelById(transaction.channel);
                  const credit = transaction.kind === "credit";
                  return (
                    <li key={transaction.id}>
                      <button type="button" onClick={() => onEdit(transaction)} className="flex w-full items-center gap-3 px-3 py-3 text-left">
                        <span
                          className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl text-xs font-semibold text-white"
                          style={{ backgroundColor: app.color }}
                        >
                          {app.mark}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5">
                            <span className="truncate text-sm font-medium">{transaction.payee}</span>
                            <SourceBadge source={transaction.source} />
                          </span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {app.label} · {categoryById(transaction.category).label}
                            {transaction.note ? ` · ${transaction.note}` : ""}
                          </span>
                        </span>
                        <span className={`shrink-0 text-sm font-semibold tabular-nums ${credit ? "text-credit" : ""}`}>
                          {credit ? "+" : "−"}
                          {formatRupees(transaction.amountPaise)}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: string }) {
  return (
    <Button type="button" variant={active ? "default" : "outline"} className="h-9 shrink-0" aria-pressed={active} onClick={onClick}>
      {children}
    </Button>
  );
}
