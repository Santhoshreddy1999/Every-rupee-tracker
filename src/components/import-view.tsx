"use client";

import { useEffect, useRef, useState } from "react";
import { CHANNELS, categoriesFor, categoryFits, type CategoryId, type ChannelId, type EntryKind } from "@/lib/catalog";
import { request, unwrapLedger } from "@/lib/client";
import { formatRupees, rupeesToPaise } from "@/lib/money";
import type { LedgerView, PreviewRow } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Format = "sms" | "csv";

type Row = {
  key: number;
  include: boolean;
  kind: EntryKind;
  amount: string;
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

const MAX_FILE_CHARS = 300_000;
const DEFAULT_APPS: ChannelId[] = ["phonepe", "gpay", "cred", "amazonpay", "upi", "bank"];
const selectClass = "h-10 w-full min-w-0 rounded-lg border border-input bg-card px-2 text-sm";

export function ImportView({
  ledger,
  shared,
  onImported,
}: {
  ledger: LedgerView;
  shared: string | null;
  onImported: (result: { ledger: LedgerView; imported: number; skipped: number; clearedSample: boolean }) => void;
}) {
  const [format, setFormat] = useState<Format>("sms");
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [csvText, setCsvText] = useState("");
  const [defaultChannel, setDefaultChannel] = useState<ChannelId>("upi");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [skipped, setSkipped] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const handledShare = useRef(false);

  useEffect(() => {
    if (!shared || handledShare.current) return;
    handledShare.current = true;
    setFormat("sms");
    setText(shared);
    void readPayments("sms", shared);
    const url = new URL(window.location.href);
    for (const key of ["shared", "title", "link"]) url.searchParams.delete(key);
    window.history.replaceState(window.history.state, "", url);
    // Only the first shared payload should auto-run.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shared]);

  async function readPayments(kind: Format, body: string) {
    setReading(true);
    setError(null);
    try {
      const data = (await request("/api/import/preview", "POST", { format: kind, text: body, defaultChannel })) as {
        rows: PreviewRow[];
        skipped: number;
        error?: string;
      };
      if (data.error) {
        setRows(null);
        setError(data.error);
        return;
      }
      setSkipped(data.skipped);
      if (data.rows.length === 0) {
        setRows(null);
        setError(
          kind === "csv"
            ? "No payments found in that file. Check that it has a date and an amount on each row."
            : "No payments found. Paste the full SMS or notification, including the ₹ amount.",
        );
        return;
      }
      setRows(data.rows.map(toRow));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't read those payments.");
    } finally {
      setReading(false);
    }
  }

  async function pickFile(file: File | undefined) {
    setError(null);
    setRows(null);
    if (!file) return;
    if (file.size > MAX_FILE_CHARS * 2) {
      setError("That file is too large. Export one or two months at a time.");
      return;
    }
    const content = await file.text();
    if (content.length > MAX_FILE_CHARS) {
      setError("That file is too large. Export one or two months at a time.");
      return;
    }
    setFileName(file.name);
    setCsvText(content);
  }

  function update(key: number, patch: Partial<Row>) {
    setRows((current) =>
      current?.map((row) => {
        if (row.key !== key) return row;
        const next = { ...row, ...patch };
        if (patch.kind && !categoryFits(next.category, patch.kind)) next.category = patch.kind === "credit" ? "refund" : "other";
        return next;
      }) ?? null,
    );
  }

  async function commit() {
    if (!rows) return;
    const chosen = rows.filter((row) => row.include);
    const bad = chosen.find((row) => rupeesToPaise(row.amount) === null || !row.payee.trim());
    if (bad) {
      setError(`Check ${bad.payee.trim() || "the unnamed entry"}: it needs a name and an amount.`);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const data = await request(`/api/import?month=${ledger.month}`, "POST", {
        rows: chosen.map((row) => ({
          kind: row.kind,
          amount: row.amount,
          channel: row.channel,
          category: row.category,
          payee: row.payee,
          note: row.note,
          occurredOn: row.occurredOn,
          ref: row.ref,
          source: format,
        })),
      });
      const { ledger: next, clearedSample } = unwrapLedger(data);
      const counts = data as { imported?: number; skipped?: number };
      setRows(null);
      setText("");
      setCsvText("");
      setFileName(null);
      if (fileRef.current) fileRef.current.value = "";
      onImported({ ledger: next, imported: counts.imported ?? chosen.length, skipped: counts.skipped ?? 0, clearedSample });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't add those entries.");
    } finally {
      setSaving(false);
    }
  }

  const chosen = rows?.filter((row) => row.include) ?? [];
  const outPaise = chosen.filter((row) => row.kind === "debit").reduce((sum, row) => sum + (rupeesToPaise(row.amount) ?? 0), 0);
  const inPaise = chosen.filter((row) => row.kind === "credit").reduce((sum, row) => sum + (rupeesToPaise(row.amount) ?? 0), 0);
  const duplicates = rows?.filter((row) => row.duplicate).length ?? 0;

  return (
    <div className="mx-auto max-w-3xl">
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant={format === "sms" ? "default" : "outline"} className="h-11" onClick={() => { setFormat("sms"); setRows(null); setError(null); }}>
          Paste messages
        </Button>
        <Button type="button" variant={format === "csv" ? "default" : "outline"} className="h-11" onClick={() => { setFormat("csv"); setRows(null); setError(null); }}>
          Bank statement CSV
        </Button>
      </div>

      {rows === null ? (
        <section className="mt-4 rounded-3xl bg-card p-4 ring-1 ring-border">
          {format === "sms" ? (
            <>
              <Label htmlFor="sms">Bank SMS or UPI notifications</Label>
              <p className="mt-1 text-sm leading-5 text-muted-foreground">
                Copy debit and credit messages from your SMS inbox, PhonePe, Google Pay, CRED, or Amazon Pay, and paste as many as you like. One payment per message.
              </p>
              <textarea
                id="sms"
                value={text}
                onChange={(event) => setText(event.target.value)}
                rows={8}
                maxLength={MAX_FILE_CHARS}
                placeholder={"Rs.249.00 debited from A/c XX1234 to VPA swiggy@icici. UPI Ref 431812345678\nPaid ₹60 to Namma Metro via PhonePe"}
                className="mt-3 w-full rounded-2xl border border-input bg-[#fbf8f2] px-3 py-3 text-sm leading-6 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              />
              <button type="button" className="mt-1 text-sm font-medium text-teal" onClick={() => setText(exampleMessages(ledger.today))}>
                Fill in example messages
              </button>
            </>
          ) : (
            <>
              <Label htmlFor="csv">Statement file</Label>
              <p className="mt-1 text-sm leading-5 text-muted-foreground">
                Download the account statement as CSV from net banking. Columns named Date, Narration or Description, and Debit and Credit (or Amount) are read automatically. A CSV exported from Every Rupee works too.
              </p>
              <input
                ref={fileRef}
                id="csv"
                type="file"
                accept=".csv,text/csv,text/plain"
                onChange={(event) => void pickFile(event.target.files?.[0])}
                className="mt-3 block w-full text-sm file:mr-3 file:h-10 file:rounded-lg file:border-0 file:bg-primary file:px-4 file:text-primary-foreground"
              />
              {fileName ? <p className="mt-2 text-sm text-muted-foreground">{fileName} is ready.</p> : null}
            </>
          )}

          <fieldset className="mt-5">
            <legend className="text-sm font-medium">If a message does not name the app, file it under</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {DEFAULT_APPS.map((id) => {
                const channel = CHANNELS.find((item) => item.id === id)!;
                return (
                  <Button key={id} type="button" variant={defaultChannel === id ? "default" : "outline"} className="h-9" aria-pressed={defaultChannel === id} onClick={() => setDefaultChannel(id)}>
                    {channel.label}
                  </Button>
                );
              })}
            </div>
          </fieldset>

          {error ? <p className="mt-4 text-sm text-spend">{error}</p> : null}

          <Button
            type="button"
            className="mt-5 h-12 w-full text-base"
            disabled={reading || (format === "sms" ? !text.trim() : !csvText)}
            onClick={() => void readPayments(format, format === "sms" ? text : csvText)}
          >
            {reading ? "Reading…" : "Read payments"}
          </Button>
          <p className="mt-3 text-xs leading-5 text-muted-foreground">
            Nothing is saved until you review the list and tap Add. On Android, install Every Rupee, then share any bank SMS to it to land here.
          </p>
        </section>
      ) : (
        <section className="mt-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-heading text-xl">
              Found {rows.length} {rows.length === 1 ? "payment" : "payments"}
            </h2>
            <button type="button" className="text-sm font-medium text-teal" onClick={() => setRows(null)}>
              Start over
            </button>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {[
              duplicates ? `${duplicates} look already logged and are unticked.` : null,
              skipped ? `${skipped} ${skipped === 1 ? "line had" : "lines had"} no amount and ${skipped === 1 ? "was" : "were"} skipped.` : null,
              "Fix anything that looks off before adding.",
            ]
              .filter(Boolean)
              .join(" ")}
          </p>

          <ul className="mt-4 space-y-3 pb-32 lg:pb-4">
            {rows.map((row) => (
              <PreviewCard key={row.key} row={row} onChange={(patch) => update(row.key, patch)} />
            ))}
          </ul>

          <div className="fixed inset-x-0 bottom-16 z-20 border-t border-border bg-card/95 px-4 py-3 backdrop-blur lg:sticky lg:bottom-0 lg:rounded-2xl lg:border lg:shadow-sm" style={{ marginBottom: "env(safe-area-inset-bottom)" }}>
            <div className="mx-auto flex max-w-3xl items-center gap-3">
              <p className="min-w-0 flex-1 text-sm">
                <span className="font-semibold">{chosen.length} ticked</span>
                <span className="block truncate text-muted-foreground">
                  {formatRupees(outPaise)} out{inPaise ? ` · ${formatRupees(inPaise)} in` : ""}
                </span>
              </p>
              <Button type="button" className="h-11 px-5" disabled={saving || chosen.length === 0} onClick={() => void commit()}>
                {saving ? "Adding…" : `Add ${chosen.length}`}
              </Button>
            </div>
            {error ? <p className="mx-auto mt-2 max-w-3xl text-sm text-spend">{error}</p> : null}
          </div>
        </section>
      )}
    </div>
  );
}

function PreviewCard({ row, onChange }: { row: Row; onChange: (patch: Partial<Row>) => void }) {
  const id = `row-${row.key}`;
  return (
    <li className={`rounded-2xl bg-card p-3 ring-1 ${row.include ? "ring-border" : "opacity-70 ring-transparent"}`}>
      <div className="flex items-start gap-3">
        <input
          id={`${id}-include`}
          type="checkbox"
          className="mt-2.5 size-5 shrink-0 accent-[#0e6b62]"
          checked={row.include}
          onChange={(event) => onChange({ include: event.target.checked })}
          aria-label={`Add ${row.payee || "this payment"}`}
        />
        <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[minmax(0,1fr)_10rem]">
          <Input value={row.payee} maxLength={80} aria-label="Payee" className="h-10 bg-[#fbf8f2]" onChange={(event) => onChange({ payee: event.target.value })} />
          <div className="flex items-center gap-1">
            <span className={`shrink-0 whitespace-nowrap text-sm font-semibold ${row.kind === "credit" ? "text-credit" : ""}`}>{row.kind === "credit" ? "+₹" : "−₹"}</span>
            <Input value={row.amount} inputMode="decimal" aria-label="Amount in rupees" className="h-10 bg-[#fbf8f2] text-right tabular-nums" onChange={(event) => onChange({ amount: event.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:col-span-2 sm:grid-cols-4">
            <select aria-label="Spend or credit" className={selectClass} value={row.kind} onChange={(event) => onChange({ kind: event.target.value as EntryKind })}>
              <option value="debit">Spend</option>
              <option value="credit">Credit</option>
            </select>
            <select aria-label="App" className={selectClass} value={row.channel} onChange={(event) => onChange({ channel: event.target.value as ChannelId })}>
              {CHANNELS.map((channel) => (
                <option key={channel.id} value={channel.id}>
                  {channel.label}
                </option>
              ))}
            </select>
            <select aria-label="Category" className={selectClass} value={row.category} onChange={(event) => onChange({ category: event.target.value as CategoryId })}>
              {categoriesFor(row.kind).map((category) => (
                <option key={category.id} value={category.id}>
                  {category.label}
                </option>
              ))}
            </select>
            <Input type="date" aria-label="Date" value={row.occurredOn} className="h-10 bg-[#fbf8f2]" onChange={(event) => onChange({ occurredOn: event.target.value })} />
          </div>
          <div className="flex flex-wrap gap-1.5 sm:col-span-2">
            {row.duplicate ? <Tag tone="warn">Looks already logged</Tag> : null}
            {row.remembered ? <Tag tone="ok">Category remembered</Tag> : null}
            {row.ref ? <Tag tone="info">{`Ref ${row.ref}`}</Tag> : null}
            {row.issues.map((issue) => (
              <Tag key={issue} tone="warn">
                {issue}
              </Tag>
            ))}
          </div>
          <details className="sm:col-span-2">
            <summary className="cursor-pointer text-xs text-muted-foreground">Original text</summary>
            <p className="mt-1 text-xs leading-5 break-words text-muted-foreground">{row.raw}</p>
          </details>
        </div>
      </div>
    </li>
  );
}

function Tag({ tone, children }: { tone: "ok" | "warn" | "info"; children: string }) {
  const color = tone === "warn" ? "bg-[#fdecea] text-[#7a271a]" : tone === "ok" ? "bg-[#e8f6ee] text-[#0f5c32]" : "bg-secondary text-muted-foreground";
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${color}`}>{children}</span>;
}

let nextKey = 1;

function toRow(row: PreviewRow): Row {
  const rupees = Math.floor(row.amountPaise / 100);
  const paise = row.amountPaise % 100;
  return {
    key: nextKey++,
    include: !row.duplicate,
    kind: row.kind,
    amount: paise ? `${rupees}.${String(paise).padStart(2, "0")}` : String(rupees),
    payee: row.payee,
    channel: row.channel,
    category: row.category,
    occurredOn: row.occurredOn,
    note: row.note,
    ref: row.ref,
    raw: row.raw,
    issues: row.issues,
    duplicate: row.duplicate,
    remembered: row.remembered,
  };
}

function exampleMessages(today: string): string {
  const [year, month, day] = today.split("-");
  const short = (offset: number) => `${String(Math.max(1, Number(day) - offset)).padStart(2, "0")}-${month}-${year.slice(2)}`;
  const iso = (offset: number) => `${year}-${month}-${String(Math.max(1, Number(day) - offset)).padStart(2, "0")}`;
  return [
    `Rs.249.00 debited from A/c XX1234 on ${short(0)} to VPA swiggy@icici (UPI Ref No 431812345678). Not you? Call 18002586161 -HDFC Bank`,
    `You paid ₹1,299 to Amazon via Amazon Pay UPI on ${iso(1)}. UPI Ref 431899887766`,
    `Paid Rs 60 to Namma Metro via PhonePe on ${iso(1)}`,
    `INR 2,450.00 paid to BESCOM via CRED on ${iso(2)}. Txn ID 778812345601`,
    `Rs 350 received from Rahul Sharma via Google Pay on ${iso(2)}`,
  ].join("\n\n");
}
