import { CHANNELS, categoryById, channelById } from "@/lib/catalog";
import { dayHeading } from "@/lib/dates";
import { formatRupees } from "@/lib/money";
import type { LedgerView, Transaction } from "@/lib/types";
import { SourceBadge } from "@/components/source-badge";
import { Button } from "@/components/ui/button";

const card = "min-w-0 rounded-3xl bg-card p-4 ring-1 ring-border";

export function Dashboard({
  ledger,
  onLogSpend,
  onLogSalary,
  onLogChannel,
  onEdit,
  onActivity,
  onLoadSample,
  onClearSample,
  onPlan,
  onImport,
  busy,
}: {
  ledger: LedgerView;
  onLogSpend: () => void;
  onLogSalary: () => void;
  onLogChannel: (channel: (typeof CHANNELS)[number]["id"]) => void;
  onEdit: (transaction: Transaction) => void;
  onActivity: () => void;
  onLoadSample: () => void;
  onClearSample: () => void;
  onPlan: () => void;
  onImport: () => void;
  busy: boolean;
}) {
  return (
    <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1.35fr)_minmax(300px,0.65fr)] lg:items-start">
      <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-4">
        <div className="order-1 min-w-0">
          {ledger.sample ? <SampleBanner busy={busy} onClear={onClearSample} /> : null}
          {ledger.stage === "preview" ? (
            <p className="mb-4 rounded-2xl bg-[#f8ecdc] px-4 py-3 text-sm text-[#6a3d12] ring-1 ring-[#efd7b8]">
              This is the preview ledger. Entries here stay off your live month.
            </p>
          ) : null}
          {ledger.empty ? (
            <EmptyMonth ledger={ledger} busy={busy} onLogSalary={onLogSalary} onLogSpend={onLogSpend} onLoadSample={onLoadSample} onImport={onImport} />
          ) : (
            <Hero ledger={ledger} />
          )}
        </div>

        {!ledger.empty ? (
          <section className={`order-3 ${card}`}>
            <h2 className="font-heading text-lg">What the month is saying</h2>
            <ul className="mt-3 space-y-2">
              {ledger.insights.map((insight) => (
                <li
                  key={insight.id}
                  className={
                    insight.tone === "warn"
                      ? "rounded-2xl bg-[#fdecea] px-3 py-3 text-[#7a271a]"
                      : insight.tone === "ok"
                        ? "rounded-2xl bg-[#e8f6ee] px-3 py-3 text-[#0f5c32]"
                        : "rounded-2xl bg-[#f6f1e7] px-3 py-3 text-[#3f3830]"
                  }
                >
                  <p className="text-sm font-semibold">{insight.title}</p>
                  <p className="mt-1 text-sm leading-5 opacity-90">{insight.body}</p>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <Trends ledger={ledger} />
      </div>

      <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-4">
        <section className={`order-2 ${card}`}>
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="font-heading text-lg">UPI apps</h2>
            <button type="button" className="text-sm font-medium text-teal" onClick={onLogSpend}>
              Log a spend
            </button>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {CHANNELS.filter((channel) => channel.featured).map((channel) => {
              const row = ledger.byChannel.find((item) => item.id === channel.id);
              return (
                <button
                  key={channel.id}
                  type="button"
                  onClick={() => onLogChannel(channel.id)}
                  className="rounded-2xl bg-[#fbf8f2] p-3 text-left ring-1 ring-border transition hover:bg-white"
                >
                  <span
                    className="inline-flex size-8 items-center justify-center rounded-lg text-xs font-semibold text-white"
                    style={{ backgroundColor: channel.color }}
                  >
                    {channel.mark}
                  </span>
                  <p className="mt-3 text-sm text-muted-foreground">{channel.label}</p>
                  <p className="font-heading text-xl leading-tight">{formatRupees(row?.amountPaise ?? 0)}</p>
                  <p className="text-xs text-muted-foreground">{row?.share ?? 0}% of spend</p>
                </button>
              );
            })}
          </div>
          <OtherChannels ledger={ledger} />
        </section>

        <Budgets ledger={ledger} onPlan={onPlan} />
        <StillDue ledger={ledger} onPlan={onPlan} />

        <section className={`order-6 ${card}`}>
          <h2 className="font-heading text-lg">Categories</h2>
          {ledger.byCategory.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">Food, rent, fuel, and the rest show up once a spend is logged.</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {ledger.byCategory.map((category) => (
                <li key={category.id}>
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span>{category.label}</span>
                    <span className="tabular-nums">{formatRupees(category.amountPaise)}</span>
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-secondary">
                    <div className="h-full rounded-full bg-teal" style={{ width: `${Math.min(category.share, 100)}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {!ledger.empty ? (
        <section className={`order-8 lg:col-span-2 ${card}`}>
          <h2 className="font-heading text-lg">Each day</h2>
          <p className="mt-1 text-sm text-muted-foreground">Spend only. Salary sits in the total above, not in these bars.</p>
          <DayChart ledger={ledger} />
        </section>
      ) : null}

      <section className={`order-9 lg:col-span-2 ${card}`}>
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-heading text-lg">Latest</h2>
          <button type="button" className="text-sm font-medium text-teal" onClick={onActivity}>
            All entries
          </button>
        </div>
        {ledger.transactions.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">Nothing logged in {ledger.monthLabel} yet.</p>
        ) : (
          <ul className="mt-2 divide-y divide-border">
            {ledger.transactions.slice(0, 5).map((transaction) => (
              <TransactionRow key={transaction.id} transaction={transaction} onEdit={onEdit} />
            ))}
          </ul>
        )}
        <p className="mt-4 text-xs leading-5 text-muted-foreground">
          On iPhone, Share, then Add to Home Screen. On Android, open the browser menu and install Every Rupee. Once installed on Android, share a bank SMS to Every Rupee and it lands on the import screen.
        </p>
      </section>
    </div>
  );
}

function Hero({ ledger }: { ledger: LedgerView }) {
  const { summary } = ledger;
  const over = summary.remainingPaise < 0;
  const percent =
    summary.availablePaise > 0 ? Math.round((summary.spentPaise / summary.availablePaise) * 100) : summary.spentPaise > 0 ? 100 : 0;
  const creditLine =
    summary.salaryPaise > 0 && summary.otherCreditPaise > 0
      ? `Salary ${formatRupees(summary.salaryPaise)} · other credits ${formatRupees(summary.otherCreditPaise)}`
      : summary.salaryPaise > 0
        ? `Salary ${formatRupees(summary.salaryPaise)}`
        : summary.otherCreditPaise > 0
          ? `Credits ${formatRupees(summary.otherCreditPaise)}`
          : "No credit logged";
  const holds = [
    summary.upcomingDebitPaise > 0 ? `${formatRupees(summary.upcomingDebitPaise)} still due` : null,
    summary.savingsTargetPaise > 0 ? `${formatRupees(summary.savingsTargetPaise)} to save` : null,
  ].filter(Boolean);
  const showPlan = ledger.status !== "past" && holds.length > 0;

  return (
    <section className={`relative rounded-3xl px-5 py-6 text-[#f6f1e7] ${over ? "bg-[#6e2c22]" : "bg-[#083f3b]"}`}>
      <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-3xl">
        <div className="absolute -top-16 -right-10 size-48 rounded-full bg-white/10" />
      </div>
      <p className="text-xs tracking-[0.16em] text-[#e7d7b8] uppercase">{ledger.monthLabel}</p>
      <p className="mt-2 text-sm text-[#f6f1e7]/80">{creditLine}</p>
      <p className="mt-6 text-sm text-[#e7d7b8]">{over ? "Over the money credited" : ledger.status === "past" ? "Left at month end" : "Left to spend"}</p>
      <p className="font-heading text-4xl leading-none tracking-tight sm:text-5xl" data-testid="remaining">
        {formatRupees(over ? summary.remainingPaise : Math.max(summary.remainingPaise, 0))}
      </p>
      <div className="mt-6 h-2 overflow-hidden rounded-full bg-white/15">
        <div className="h-full rounded-full bg-[#e7a15a]" style={{ width: `${Math.min(percent, 100)}%` }} />
      </div>
      <p className="mt-3 text-sm text-[#f6f1e7]/85">
        {formatRupees(summary.spentPaise)} spent · {percent}% of credited money
      </p>
      {showPlan ? (
        <p className="mt-1 text-sm text-[#f6f1e7]/85">
          Holding back {holds.join(" and ")} leaves {formatRupees(summary.spendablePaise)} free.
        </p>
      ) : null}
      {summary.dailySafePaise !== null ? (
        <p className="mt-1 text-sm text-[#f3d7a1]" data-testid="daily">
          {formatRupees(summary.dailySafePaise)} a day across {summary.daysLeft} {summary.daysLeft === 1 ? "day" : "days"} left
        </p>
      ) : null}
    </section>
  );
}

function Budgets({ ledger, onPlan }: { ledger: LedgerView; onPlan: () => void }) {
  return (
    <section className={`order-4 ${card}`}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-heading text-lg">Budgets</h2>
        <button type="button" className="text-sm font-medium text-teal" onClick={onPlan}>
          {ledger.budgets.length ? "Edit" : "Set budgets"}
        </button>
      </div>
      {ledger.budgets.length === 0 ? (
        <p className="mt-3 text-sm leading-5 text-muted-foreground">Give food, shopping, or fuel a monthly cap. Bars turn amber at 80% and red past the cap.</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {ledger.budgets.map((line) => {
            const color = line.status === "over" ? "bg-spend" : line.status === "near" ? "bg-saffron" : "bg-teal";
            const left = line.limitPaise - line.spentPaise;
            return (
              <li key={line.category}>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span>{line.label}</span>
                  <span className="tabular-nums">
                    {formatRupees(line.spentPaise)} <span className="text-muted-foreground">of {formatRupees(line.limitPaise)}</span>
                  </span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-secondary">
                  <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.min(line.percent, 100)}%` }} />
                </div>
                <p className={`mt-1 text-xs ${line.status === "over" ? "text-spend" : "text-muted-foreground"}`}>
                  {left >= 0 ? `${formatRupees(left)} left` : `${formatRupees(-left)} over`}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function StillDue({ ledger, onPlan }: { ledger: LedgerView; onPlan: () => void }) {
  if (ledger.status === "past") return null;
  return (
    <section className={`order-5 ${card}`}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-heading text-lg">Still due</h2>
        <button type="button" className="text-sm font-medium text-teal" onClick={onPlan}>
          Repeating
        </button>
      </div>
      {ledger.upcoming.length === 0 ? (
        <p className="mt-3 text-sm leading-5 text-muted-foreground">
          {ledger.plan.recurring.length
            ? `Every repeating payment for ${ledger.monthLabel} has posted.`
            : "Add rent, EMIs, and subscriptions as repeating payments. They post on their day and show here until then."}
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-border">
          {ledger.upcoming.map((item) => {
            const channel = channelById(item.channel);
            return (
              <li key={item.id} className="flex items-center gap-3 py-2.5">
                <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-[11px] font-semibold text-white" style={{ backgroundColor: channel.color }}>
                  {channel.mark}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{item.payee}</span>
                  <span className="block text-xs text-muted-foreground">{dayHeading(item.date)}</span>
                </span>
                <span className={`text-sm font-semibold tabular-nums ${item.kind === "credit" ? "text-credit" : ""}`}>
                  {item.kind === "credit" ? "+" : "−"}
                  {formatRupees(item.amountPaise)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Trends({ ledger }: { ledger: LedgerView }) {
  const points = ledger.trends;
  const max = Math.max(...points.map((point) => Math.max(point.spentPaise, point.creditPaise)), 1);
  const hasData = points.some((point) => point.spentPaise > 0 || point.creditPaise > 0);
  return (
    <section className={`order-7 ${card}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-heading text-lg">Six months</h2>
        <p className="flex gap-3 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <span className="size-2 rounded-full bg-[#c9b48c]" /> Credited
          </span>
          <span className="flex items-center gap-1">
            <span className="size-2 rounded-full bg-teal" /> Spent
          </span>
        </p>
      </div>
      {!hasData ? (
        <p className="mt-3 text-sm text-muted-foreground">Each month you log adds a pair of bars here.</p>
      ) : (
        <div className="mt-4 grid grid-cols-6 gap-2" aria-label="Credited and spent for the last six months">
          {points.map((point) => (
            <div key={point.month} className="flex min-w-0 flex-col items-center gap-1">
              <div className="flex h-28 w-full items-end justify-center gap-1">
                <div className="w-1/3 max-w-4 rounded-t bg-[#c9b48c]" style={{ height: `${point.creditPaise ? Math.max(4, (point.creditPaise / max) * 100) : 0}%` }} title={`Credited ${formatRupees(point.creditPaise)}`} />
                <div
                  className={`w-1/3 max-w-4 rounded-t ${point.creditPaise > 0 && point.spentPaise > point.creditPaise ? "bg-spend" : "bg-teal"}`}
                  style={{ height: `${point.spentPaise ? Math.max(4, (point.spentPaise / max) * 100) : 0}%` }}
                  title={`Spent ${formatRupees(point.spentPaise)}`}
                />
              </div>
              <span className={`text-[11px] ${point.month === ledger.month ? "font-semibold text-ink" : "text-muted-foreground"}`}>{point.label}</span>
              <span className="hidden text-[11px] tabular-nums text-muted-foreground sm:block">{compact(point.spentPaise)}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function compact(paise: number): string {
  const rupees = paise / 100;
  if (rupees >= 100_000) return `₹${(rupees / 100_000).toFixed(1).replace(/\.0$/, "")}L`;
  if (rupees >= 1000) return `₹${(rupees / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return `₹${Math.round(rupees)}`;
}

function EmptyMonth({
  ledger,
  busy,
  onLogSalary,
  onLogSpend,
  onLoadSample,
  onImport,
}: {
  ledger: LedgerView;
  busy: boolean;
  onLogSalary: () => void;
  onLogSpend: () => void;
  onLoadSample: () => void;
  onImport: () => void;
}) {
  return (
    <section className="rounded-3xl bg-[#083f3b] px-5 py-6 text-[#f6f1e7]">
      <p className="text-xs tracking-[0.16em] text-[#e7d7b8] uppercase">{ledger.monthLabel}</p>
      <h2 className="mt-4 font-heading text-4xl leading-tight">Put the salary down first.</h2>
      <p className="mt-3 max-w-md text-sm leading-6 text-[#f6f1e7]/85">
        Then log every rupee that leaves through PhonePe, Google Pay, CRED, or Amazon Pay, or paste your bank SMS and let the desk read them. It shows what is left, which app took it, and whether the month is running hot.
      </p>
      <div className="mt-6 flex flex-col gap-2 sm:flex-row">
        <Button type="button" className="h-11 bg-[#f6f1e7] text-[#083f3b] hover:bg-white" onClick={onLogSalary}>
          Log salary
        </Button>
        <Button type="button" variant="outline" className="h-11 border-white/20 bg-transparent text-[#f6f1e7] hover:bg-white/10" onClick={onLogSpend}>
          Log a spend
        </Button>
        <Button type="button" variant="outline" className="h-11 border-white/20 bg-transparent text-[#f6f1e7] hover:bg-white/10" onClick={onImport}>
          Import SMS or CSV
        </Button>
      </div>
      <Button type="button" variant="ghost" className="mt-3 h-10 px-0 text-[#f3d7a1] hover:bg-transparent hover:text-white" disabled={busy} onClick={onLoadSample}>
        Or load an example month
      </Button>
    </section>
  );
}

function SampleBanner({ busy, onClear }: { busy: boolean; onClear: () => void }) {
  return (
    <div className="mb-4 rounded-2xl bg-[#f8ecdc] px-4 py-3 text-sm text-[#6a3d12] ring-1 ring-[#efd7b8]">
      <p className="font-semibold">Example month</p>
      <p className="mt-1 leading-5">These payments are made up, so you can see the desk before your salary lands. Saving or importing your own entry replaces them.</p>
      <Button type="button" variant="outline" className="mt-3 h-10 bg-white" disabled={busy} onClick={onClear}>
        Clear example
      </Button>
    </div>
  );
}

function OtherChannels({ ledger }: { ledger: LedgerView }) {
  const extras = ledger.byChannel.filter((item) => item.amountPaise > 0 && !CHANNELS.some((channel) => channel.featured && channel.id === item.id));
  if (extras.length === 0) return null;
  return (
    <ul className="mt-3 space-y-2">
      {extras.map((item) => (
        <li key={item.id} className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">{item.label}</span>
          <span className="tabular-nums">{formatRupees(item.amountPaise)}</span>
        </li>
      ))}
    </ul>
  );
}

function DayChart({ ledger }: { ledger: LedgerView }) {
  const max = Math.max(...ledger.byDay.map((day) => day.amountPaise), 1);
  return (
    <div className="mt-4">
      <div className="flex h-28 items-end gap-px" aria-label={`Daily spend in ${ledger.monthLabel}`}>
        {ledger.byDay.map((day) => {
          const height = day.tone === "future" ? 0 : day.amountPaise === 0 ? 4 : Math.max(10, (day.amountPaise / max) * 100);
          const color = day.tone === "today" ? "#d86a2a" : day.amountPaise > 0 ? "#0e6b62" : "#e6dfd2";
          return (
            <div key={day.date} className="flex h-full flex-1 items-end" title={`${day.day}: ${formatRupees(day.amountPaise)}`}>
              <div className="w-full rounded-t-sm" style={{ height: `${height}%`, backgroundColor: color }} />
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex justify-between text-[11px] text-muted-foreground">
        <span>1</span>
        <span>15</span>
        <span>{ledger.summary.daysInMonth}</span>
      </div>
    </div>
  );
}

function TransactionRow({ transaction, onEdit }: { transaction: Transaction; onEdit: (transaction: Transaction) => void }) {
  const channel = channelById(transaction.channel);
  const credit = transaction.kind === "credit";
  return (
    <li>
      <button type="button" onClick={() => onEdit(transaction)} className="flex w-full items-center gap-3 py-3 text-left">
        <span
          className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl text-xs font-semibold text-white"
          style={{ backgroundColor: channel.color }}
        >
          {channel.mark}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-sm font-medium">{transaction.payee}</span>
            <SourceBadge source={transaction.source} />
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {channel.label} · {categoryById(transaction.category).label}
            {transaction.note ? ` · ${transaction.note}` : ""}
          </span>
        </span>
        <span className={`shrink-0 text-sm font-semibold tabular-nums ${credit ? "text-credit" : "text-ink"}`}>
          {credit ? "+" : "−"}
          {formatRupees(transaction.amountPaise)}
        </span>
      </button>
    </li>
  );
}
