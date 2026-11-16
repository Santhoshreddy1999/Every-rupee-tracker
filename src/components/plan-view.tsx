"use client";

import { useState } from "react";
import { Download, Trash2 } from "lucide-react";
import { CHANNELS, categoriesFor, categoryById, categoryFits, channelById, type CategoryId, type ChannelId, type EntryKind } from "@/lib/catalog";
import { request, unwrapLedger } from "@/lib/client";
import { dayHeading } from "@/lib/dates";
import { formatRupees } from "@/lib/money";
import type { LedgerView, RecurringItem } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const selectClass = "h-11 w-full min-w-0 rounded-lg border border-input bg-card px-2 text-sm";
const card = "rounded-3xl bg-card p-4 ring-1 ring-border";

type RecurringDraft = {
  kind: EntryKind;
  payee: string;
  amount: string;
  day: string;
  channel: ChannelId;
  category: CategoryId;
};

const freshRecurring = (): RecurringDraft => ({ kind: "debit", payee: "", amount: "", day: "1", channel: "phonepe", category: "rent" });

export function PlanView({ ledger, onChange }: { ledger: LedgerView; onChange: (ledger: LedgerView, notice: string) => void }) {
  const [goal, setGoal] = useState(() => toRupees(ledger.plan.savingsTargetPaise));
  const [limits, setLimits] = useState<Record<string, string>>(() =>
    Object.fromEntries(ledger.plan.budgets.map((budget) => [budget.category, toRupees(budget.limitPaise)])),
  );
  const [planError, setPlanError] = useState<string | null>(null);
  const [savingPlan, setSavingPlan] = useState(false);
  const [draft, setDraft] = useState<RecurringDraft>(freshRecurring);
  const [recurringError, setRecurringError] = useState<string | null>(null);
  const [savingRecurring, setSavingRecurring] = useState(false);
  const [pendingStop, setPendingStop] = useState<RecurringItem | null>(null);
  const [stopError, setStopError] = useState<string | null>(null);

  const spentBy = new Map(ledger.byCategory.map((slice) => [slice.id, slice.amountPaise]));

  async function savePlan() {
    setSavingPlan(true);
    setPlanError(null);
    try {
      const data = await request(`/api/plan?month=${ledger.month}`, "PUT", {
        savingsTarget: goal,
        budgets: categoriesFor("debit").map((category) => ({ category: category.id, amount: limits[category.id] ?? "" })),
      });
      onChange(unwrapLedger(data).ledger, "Plan saved. The dashboard now counts against it.");
    } catch (error) {
      setPlanError(error instanceof Error ? error.message : "Couldn't save the plan.");
    } finally {
      setSavingPlan(false);
    }
  }

  async function addRecurring() {
    setSavingRecurring(true);
    setRecurringError(null);
    try {
      const data = await request(`/api/recurring?month=${ledger.month}`, "POST", {
        kind: draft.kind,
        amount: draft.amount,
        payee: draft.payee,
        day: Number(draft.day),
        channel: draft.channel,
        category: draft.category,
        note: "",
      });
      const { ledger: next, clearedSample } = unwrapLedger(data);
      setDraft(freshRecurring());
      onChange(next, clearedSample ? "Example month cleared. Repeating payment added." : `${draft.payee.trim()} will post on day ${draft.day} each month.`);
    } catch (error) {
      setRecurringError(error instanceof Error ? error.message : "Couldn't add that repeating payment.");
    } finally {
      setSavingRecurring(false);
    }
  }

  async function stop(item: RecurringItem) {
    setStopError(null);
    try {
      const data = await request(`/api/recurring/${item.id}?month=${ledger.month}`, "DELETE");
      setPendingStop(null);
      onChange(unwrapLedger(data).ledger, `${item.payee} stopped. Entries it already posted stay in the ledger.`);
    } catch (error) {
      setStopError(error instanceof Error ? error.message : "Couldn't stop that payment.");
    }
  }

  return (
    <div className="mx-auto grid max-w-5xl gap-4 lg:grid-cols-2 lg:items-start">
      <form
        className={`${card} lg:row-span-2`}
        onSubmit={(event) => {
          event.preventDefault();
          void savePlan();
        }}
      >
        <h2 className="font-heading text-xl">Monthly plan</h2>
        <p className="mt-1 text-sm leading-5 text-muted-foreground">Applies to every month. Leave a box empty for no cap.</p>

        <div className="mt-5 space-y-2">
          <Label htmlFor="goal">Save each month</Label>
          <Input id="goal" inputMode="decimal" placeholder="₹ 15,000" value={goal} className="h-11 bg-[#fbf8f2]" onChange={(event) => setGoal(event.target.value)} />
          <p className="text-xs leading-5 text-muted-foreground">Held back before the daily figure, so ₹ a day is what you can spend and still save this.</p>
        </div>

        <h3 className="mt-6 text-sm font-medium">Category budgets</h3>
        <ul className="mt-2 divide-y divide-border">
          {categoriesFor("debit").map((category) => {
            const spent = spentBy.get(category.id) ?? 0;
            return (
              <li key={category.id} className="flex items-center gap-3 py-2">
                <label htmlFor={`budget-${category.id}`} className="min-w-0 flex-1 text-sm">
                  <span className="block">{category.label}</span>
                  <span className="block text-xs text-muted-foreground">{spent ? `${formatRupees(spent)} spent in ${ledger.monthLabel}` : "Nothing spent yet"}</span>
                </label>
                <Input
                  id={`budget-${category.id}`}
                  inputMode="decimal"
                  placeholder="No cap"
                  value={limits[category.id] ?? ""}
                  className="h-10 w-32 bg-[#fbf8f2] text-right tabular-nums"
                  onChange={(event) => setLimits((current) => ({ ...current, [category.id]: event.target.value }))}
                />
              </li>
            );
          })}
        </ul>
        {planError ? <p className="mt-3 text-sm text-spend">{planError}</p> : null}
        <Button type="submit" className="mt-4 h-12 w-full text-base" disabled={savingPlan}>
          {savingPlan ? "Saving…" : "Save plan"}
        </Button>
      </form>

      <section className={card}>
        <h2 className="font-heading text-xl">Repeating payments</h2>
        <p className="mt-1 text-sm leading-5 text-muted-foreground">Rent, EMIs, SIPs, subscriptions, or salary. Each posts itself on its day and shows under Still due until then.</p>

        {ledger.plan.recurring.length === 0 ? (
          <p className="mt-4 rounded-2xl bg-[#fbf8f2] px-3 py-3 text-sm text-muted-foreground">None yet. Add your rent or a subscription below.</p>
        ) : (
          <ul className="mt-3 divide-y divide-border">
            {ledger.plan.recurring.map((item) => {
              const channel = channelById(item.channel);
              return (
                <li key={item.id} className="flex items-center gap-3 py-2.5">
                  <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl text-xs font-semibold text-white" style={{ backgroundColor: channel.color }}>
                    {channel.mark}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{item.payee}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      Day {item.day} · {categoryById(item.category).label} · next {dayHeading(item.nextOn)}
                    </span>
                  </span>
                  <span className={`text-sm font-semibold tabular-nums ${item.kind === "credit" ? "text-credit" : ""}`}>
                    {item.kind === "credit" ? "+" : "−"}
                    {formatRupees(item.amountPaise)}
                  </span>
                  <Button type="button" variant="ghost" size="icon" aria-label={`Stop ${item.payee}`} onClick={() => { setStopError(null); setPendingStop(item); }}>
                    <Trash2 />
                  </Button>
                </li>
              );
            })}
          </ul>
        )}

        <form
          className="mt-4 grid grid-cols-2 gap-2 rounded-2xl bg-[#fbf8f2] p-3"
          onSubmit={(event) => {
            event.preventDefault();
            void addRecurring();
          }}
        >
          <p className="col-span-2 text-sm font-medium">Add a repeating payment</p>
          <div className="col-span-2 grid grid-cols-2 gap-2">
            {(["debit", "credit"] as const).map((kind) => (
              <Button
                key={kind}
                type="button"
                variant={draft.kind === kind ? "default" : "outline"}
                className="h-10"
                onClick={() =>
                  setDraft((current) => ({
                    ...current,
                    kind,
                    category: categoryFits(current.category, kind) ? current.category : kind === "credit" ? "salary" : "rent",
                    channel: kind === "credit" ? "bank" : current.channel,
                  }))
                }
              >
                {kind === "debit" ? "Spend" : "Credit"}
              </Button>
            ))}
          </div>
          <Input aria-label="Name" placeholder={draft.kind === "debit" ? "House rent, Netflix" : "Salary"} value={draft.payee} maxLength={80} className="col-span-2 h-11 bg-card" onChange={(event) => setDraft({ ...draft, payee: event.target.value })} />
          <Input aria-label="Amount in rupees" inputMode="decimal" placeholder="Amount ₹" value={draft.amount} className="h-11 bg-card" onChange={(event) => setDraft({ ...draft, amount: event.target.value })} />
          <select aria-label="Day of month" className={selectClass} value={draft.day} onChange={(event) => setDraft({ ...draft, day: event.target.value })}>
            {Array.from({ length: 31 }, (_, index) => String(index + 1)).map((day) => (
              <option key={day} value={day}>
                Day {day}
              </option>
            ))}
          </select>
          <select aria-label="App" className={selectClass} value={draft.channel} onChange={(event) => setDraft({ ...draft, channel: event.target.value as ChannelId })}>
            {CHANNELS.map((channel) => (
              <option key={channel.id} value={channel.id}>
                {channel.label}
              </option>
            ))}
          </select>
          <select aria-label="Category" className={selectClass} value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value as CategoryId })}>
            {categoriesFor(draft.kind).map((category) => (
              <option key={category.id} value={category.id}>
                {category.label}
              </option>
            ))}
          </select>
          <p className="col-span-2 text-xs text-muted-foreground">Short months post on their last day. If the day has already passed, it starts next month.</p>
          {recurringError ? <p className="col-span-2 text-sm text-spend">{recurringError}</p> : null}
          <Button type="submit" className="col-span-2 h-11" disabled={savingRecurring}>
            {savingRecurring ? "Adding…" : "Add repeating payment"}
          </Button>
        </form>
      </section>

      <section className={card}>
        <h2 className="font-heading text-xl">Export</h2>
        <p className="mt-1 text-sm leading-5 text-muted-foreground">A CSV that opens in Excel or Google Sheets. It imports back into Every Rupee too.</p>
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <Button variant="outline" className="h-11 flex-1" render={<a href={`/api/export?month=${ledger.month}`} download />}>
            <Download /> {ledger.monthLabel}
          </Button>
          <Button variant="outline" className="h-11 flex-1" render={<a href="/api/export?month=all" download />}>
            <Download /> Every month
          </Button>
        </div>
      </section>

      <Dialog open={pendingStop !== null} onOpenChange={(open) => { if (!open) setPendingStop(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Stop {pendingStop?.payee}?</DialogTitle>
            <DialogDescription>It will not post again. Entries it already added stay, and you can delete them from Activity.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            {stopError ? <p className="text-sm text-spend sm:mr-auto">{stopError}</p> : null}
            <Button type="button" variant="outline" onClick={() => setPendingStop(null)}>
              Keep
            </Button>
            <Button type="button" variant="destructive" onClick={() => pendingStop && void stop(pendingStop)}>
              Stop
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function toRupees(paise: number): string {
  if (!paise) return "";
  return paise % 100 === 0 ? String(paise / 100) : (paise / 100).toFixed(2);
}
