"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Download, Home, Inbox, List, Plus, Target } from "lucide-react";
import { ActivityList } from "@/components/activity-list";
import { Dashboard } from "@/components/dashboard";
import { ImportView } from "@/components/import-view";
import { PlanView } from "@/components/plan-view";
import { draftFrom, freshDraft, LogForm, rememberDraft, type Draft } from "@/components/log-form";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { ChannelId } from "@/lib/catalog";
import { request, readLedger, unwrapLedger } from "@/lib/client";
import { isMonthId, monthLabel, shiftMonth } from "@/lib/dates";
import type { LedgerView, Transaction } from "@/lib/types";

type View = "home" | "log" | "activity" | "import" | "plan";

export function LedgerApp({ initial, viewerName, shared }: { initial: LedgerView; viewerName: string; shared: string | null }) {
  const [view, setView] = useState<View>(shared ? "import" : "home");
  const [ledger, setLedger] = useState(initial);
  const [draft, setDraft] = useState<Draft>(() => ({
    id: null,
    kind: "debit",
    amount: "",
    channel: "phonepe",
    category: "food",
    payee: "",
    note: "",
    occurredOn: initial.today,
    repeat: false,
  }));
  const [notice, setNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Transaction | null>(null);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    function onPop() {
      const month = new URL(window.location.href).searchParams.get("month");
      void refresh(month && isMonthId(month) ? month : initial.month, false);
    }
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [initial.month]);

  async function refresh(month: string, push: boolean) {
    setLoading(true);
    setPageError(null);
    try {
      const next = await readLedger(month);
      setLedger(next);
      if (push) {
        const url = new URL(window.location.href);
        url.searchParams.set("month", month);
        window.history.pushState({ month }, "", url);
      }
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Couldn't load this month.");
    } finally {
      setLoading(false);
    }
  }

  function openSpend(channel?: ChannelId) {
    setFormError(null);
    setDraft(freshDraft("debit", channel));
    setView("log");
  }

  function openSalary() {
    setFormError(null);
    setDraft(freshDraft("credit"));
    setView("log");
  }

  function openEdit(transaction: Transaction) {
    setFormError(null);
    setDraft(draftFrom(transaction));
    setView("log");
  }

  async function save() {
    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        kind: draft.kind,
        amount: draft.amount,
        channel: draft.channel,
        category: draft.category,
        payee: draft.payee,
        note: draft.note,
        occurredOn: draft.occurredOn,
      };
      const data = draft.id
        ? await request(`/api/transactions/${draft.id}`, "PATCH", payload)
        : await request("/api/transactions", "POST", { ...payload, repeatMonthly: draft.repeat });
      const next = unwrapLedger(data);
      rememberDraft(draft);
      setLedger(next.ledger);
      syncMonth(next.ledger.month);
      setView("home");
      setNotice(
        next.clearedSample
          ? "Example month cleared. Your entry is saved."
          : draft.id
            ? "Entry updated."
            : draft.repeat
              ? `Saved. ${draft.payee.trim()} now repeats every month.`
              : draft.kind === "credit"
                ? "Credit saved."
                : "Spend saved.",
      );
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Couldn't save that entry.");
    } finally {
      setSaving(false);
    }
  }

  async function remove(transaction: Transaction) {
    setSaving(true);
    setFormError(null);
    try {
      const data = await request(`/api/transactions/${transaction.id}?month=${ledger.month}`, "DELETE");
      setLedger(unwrapLedger(data).ledger);
      setPendingDelete(null);
      setView("activity");
      setNotice("Entry deleted.");
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Couldn't delete that entry.");
    } finally {
      setSaving(false);
    }
  }

  async function loadSample() {
    setLoading(true);
    setPageError(null);
    try {
      const data = await request("/api/ledger/sample", "POST", { month: ledger.month });
      setLedger(unwrapLedger(data).ledger);
      setNotice("Example month loaded. Clear it before you log your own salary.");
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Couldn't load the example.");
    } finally {
      setLoading(false);
    }
  }

  async function clearSample() {
    setLoading(true);
    setPageError(null);
    try {
      const data = await request(`/api/ledger/sample?month=${ledger.month}`, "DELETE");
      setLedger(unwrapLedger(data).ledger);
      setNotice("Example month cleared.");
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Couldn't clear the example.");
    } finally {
      setLoading(false);
    }
  }

  function syncMonth(month: string) {
    const url = new URL(window.location.href);
    if (url.searchParams.get("month") === month) return;
    url.searchParams.set("month", month);
    window.history.pushState({ month }, "", url);
  }

  const titles: Record<View, string> = {
    home: "This month",
    log: draft.id ? "Edit entry" : draft.kind === "credit" ? "Add credit" : "Log a spend",
    activity: "Activity",
    import: "Import payments",
    plan: "Plan",
  };
  const title = titles[view];

  function changed(next: LedgerView, message: string) {
    setLedger(next);
    syncMonth(next.month);
    setNotice(message);
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-6xl lg:px-0">
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-border bg-card/70 px-5 py-6 lg:flex">
        <p className="font-heading text-2xl leading-none">Every Rupee</p>
        <p className="mt-2 text-sm text-muted-foreground">Salary in. Every UPI rupee out.</p>
        {viewerName ? <p className="mt-6 text-sm">Hello, {viewerName.split(" ")[0]}</p> : null}
        <nav className="mt-8 grid gap-2" aria-label="Sections">
          <NavButton active={view === "home"} onClick={() => setView("home")} label="Home" />
          <NavButton active={view === "log"} onClick={() => openSpend()} label="Log" />
          <NavButton active={view === "activity"} onClick={() => setView("activity")} label="Activity" />
          <NavButton active={view === "import"} onClick={() => setView("import")} label="Import" />
          <NavButton active={view === "plan"} onClick={() => setView("plan")} label="Plan" />
        </nav>
        <div className="mt-auto space-y-1 text-sm">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Export CSV</p>
          <a className="flex items-center gap-2 py-1 text-teal" href={`/api/export?month=${ledger.month}`} download>
            <Download className="size-4" /> {ledger.monthLabel}
          </a>
          <a className="flex items-center gap-2 py-1 text-teal" href="/api/export?month=all" download>
            <Download className="size-4" /> Every month
          </a>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 border-b border-border/80 bg-[#f3efe6]/90 px-4 py-3 backdrop-blur">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="font-heading text-lg leading-none lg:hidden">Every Rupee</p>
              <p className="text-sm text-muted-foreground">
                {view === "log" ? (
                  <button type="button" className="mr-2 font-medium text-teal" onClick={() => setView("home")}>
                    Back
                  </button>
                ) : null}
                {title}
              </p>
            </div>
            <div className="flex items-center gap-1">
              <Button type="button" variant="ghost" size="icon" aria-label="Previous month" onClick={() => void refresh(shiftMonth(ledger.month, -1), true)} disabled={!isMonthId(shiftMonth(ledger.month, -1))}>
                ‹
              </Button>
              <span className="min-w-28 text-center text-sm font-medium">{monthLabel(ledger.month)}</span>
              <Button type="button" variant="ghost" size="icon" aria-label="Next month" onClick={() => void refresh(shiftMonth(ledger.month, 1), true)} disabled={!isMonthId(shiftMonth(ledger.month, 1))}>
                ›
              </Button>
            </div>
          </div>
          {loading ? <p className="mt-1 text-xs text-muted-foreground">Updating…</p> : null}
          {notice ? (
            <p role="status" className="mt-2 text-sm text-credit">
              {notice}
            </p>
          ) : null}
          {pageError ? (
            <p className="mt-2 text-sm text-spend">
              {pageError}{" "}
              <button type="button" className="underline" onClick={() => void refresh(ledger.month, false)}>
                Try again
              </button>
            </p>
          ) : null}
        </header>

        <main className={`flex-1 px-4 py-4 lg:pb-10 ${view === "log" ? "pb-8" : "pb-28"}`}>
          {view === "home" ? (
            <Dashboard
              ledger={ledger}
              busy={loading}
              onLogSpend={() => openSpend()}
              onLogSalary={openSalary}
              onLogChannel={openSpend}
              onEdit={openEdit}
              onActivity={() => setView("activity")}
              onLoadSample={() => void loadSample()}
              onClearSample={() => void clearSample()}
              onPlan={() => setView("plan")}
              onImport={() => setView("import")}
            />
          ) : null}
          {view === "log" ? (
            <LogForm
              draft={draft}
              saving={saving}
              error={formError}
              onChange={setDraft}
              onSubmit={() => void save()}
              onDelete={() => {
                const current = ledger.transactions.find((transaction) => transaction.id === draft.id);
                if (current) setPendingDelete(current);
              }}
            />
          ) : null}
          {view === "import" ? (
            <ImportView
              ledger={ledger}
              shared={shared}
              onImported={(result) => {
                setView("home");
                changed(
                  result.ledger,
                  `${result.imported} ${result.imported === 1 ? "entry" : "entries"} added${result.skipped ? `, ${result.skipped} already logged` : ""}.${result.clearedSample ? " Example month cleared." : ""}`,
                );
              }}
            />
          ) : null}
          {view === "plan" ? <PlanView key={`${ledger.plan.savingsTargetPaise}-${ledger.plan.budgets.map((b) => `${b.category}:${b.limitPaise}`).join()}`} ledger={ledger} onChange={changed} /> : null}
          {view === "activity" ? <ActivityList transactions={ledger.transactions} monthLabel={ledger.monthLabel} onEdit={openEdit} /> : null}
        </main>
      </div>

      <nav className={`fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card/95 backdrop-blur lg:hidden ${view === "log" ? "hidden" : ""}`} style={{ paddingBottom: "env(safe-area-inset-bottom)" }} aria-label="Sections">
        <div className="mx-auto grid max-w-lg grid-cols-5">
          <TabButton active={view === "home"} label="Home" onClick={() => setView("home")}>
            <Home />
          </TabButton>
          <TabButton active={view === "activity"} label="Activity" onClick={() => setView("activity")}>
            <List />
          </TabButton>
          <TabButton active={view === "log"} label="Log" onClick={() => openSpend()}>
            <Plus />
          </TabButton>
          <TabButton active={view === "import"} label="Import" onClick={() => setView("import")}>
            <Inbox />
          </TabButton>
          <TabButton active={view === "plan"} label="Plan" onClick={() => setView("plan")}>
            <Target />
          </TabButton>
        </div>
      </nav>

      <Dialog open={pendingDelete !== null} onOpenChange={(open) => { if (!open) setPendingDelete(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this entry?</DialogTitle>
            <DialogDescription>
              {pendingDelete ? `${pendingDelete.payee} leaves the ledger. This does not change the payment in your UPI app.` : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            {formError && pendingDelete ? <p className="text-sm text-spend sm:mr-auto">{formError}</p> : null}
            <Button type="button" variant="outline" onClick={() => setPendingDelete(null)}>
              Keep
            </Button>
            <Button type="button" variant="destructive" disabled={saving} onClick={() => pendingDelete && void remove(pendingDelete)}>
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function NavButton({ active, label, onClick }: { active: boolean; label: string; onClick: () => void }) {
  return (
    <Button type="button" variant={active ? "default" : "ghost"} className="h-11 justify-start" aria-current={active ? "page" : undefined} onClick={onClick}>
      {label}
    </Button>
  );
}

function TabButton({ active, label, onClick, children }: { active: boolean; label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-current={active ? "page" : undefined} className={`flex h-16 flex-col items-center justify-center gap-1 text-xs ${active ? "text-teal" : "text-muted-foreground"}`}>
      {children}
      {label}
    </button>
  );
}
