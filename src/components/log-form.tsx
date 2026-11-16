"use client";

import { useEffect } from "react";
import { CATEGORIES, CHANNELS, categoriesFor, type CategoryId, type ChannelId, type EntryKind } from "@/lib/catalog";
import { todayISO } from "@/lib/dates";
import { formatDraftAmount } from "@/lib/money";
import type { Transaction } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export type Draft = {
  id: string | null;
  kind: EntryKind;
  amount: string;
  channel: ChannelId;
  category: CategoryId;
  payee: string;
  note: string;
  occurredOn: string;
  repeat: boolean;
};

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "back"] as const;

export function freshDraft(kind: EntryKind, channel?: ChannelId): Draft {
  const savedChannel = readStorage("er-channel");
  const savedCategory = readStorage("er-category");
  const channelId = channel ?? (kind === "credit" ? "bank" : isChannel(savedChannel) ? savedChannel : "phonepe");
  const categoryId = kind === "credit" ? "salary" : isCategory(savedCategory, "debit") ? savedCategory : "food";
  return {
    id: null,
    kind,
    amount: "",
    channel: channelId,
    category: categoryId,
    payee: kind === "credit" ? "Salary" : "",
    note: "",
    occurredOn: todayISO(),
    repeat: false,
  };
}

export function draftFrom(transaction: Transaction): Draft {
  const rupees = Math.floor(transaction.amountPaise / 100);
  const frac = transaction.amountPaise % 100;
  return {
    id: transaction.id,
    kind: transaction.kind,
    amount: frac === 0 ? String(rupees) : `${rupees}.${String(frac).padStart(2, "0")}`,
    channel: transaction.channel,
    category: transaction.category,
    payee: transaction.payee,
    note: transaction.note,
    occurredOn: transaction.occurredOn,
    repeat: false,
  };
}

export function rememberDraft(draft: Draft) {
  writeStorage("er-channel", draft.channel);
  if (draft.kind === "debit") writeStorage("er-category", draft.category);
}

export function LogForm({
  draft,
  saving,
  error,
  onChange,
  onSubmit,
  onDelete,
}: {
  draft: Draft;
  saving: boolean;
  error: string | null;
  onChange: (draft: Draft) => void;
  onSubmit: () => void;
  onDelete: () => void;
}) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (/^\d$/.test(event.key) || event.key === "." || event.key === "Backspace") {
        event.preventDefault();
        onChange(applyKey(draft, event.key === "Backspace" ? "back" : event.key));
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [draft, onChange]);

  function setKind(kind: EntryKind) {
    const next = freshDraft(kind);
    onChange({
      ...next,
      id: draft.id,
      amount: draft.amount,
      note: draft.note,
      occurredOn: draft.occurredOn,
      repeat: draft.repeat,
      payee: draft.payee || next.payee,
    });
  }

  const categories = categoriesFor(draft.kind);

  return (
    <form
      className="mx-auto max-w-lg"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant={draft.kind === "debit" ? "default" : "outline"} className="h-11" onClick={() => setKind("debit")}>
          Spend
        </Button>
        <Button type="button" variant={draft.kind === "credit" ? "default" : "outline"} className="h-11" onClick={() => setKind("credit")}>
          Credit
        </Button>
      </div>

      <p className="mt-6 text-sm text-muted-foreground">{draft.kind === "debit" ? "You paid" : "You received"}</p>
      <p className="font-heading text-6xl leading-none tracking-tight">{formatDraftAmount(draft.amount)}</p>
      <div className="mt-4 grid grid-cols-3 gap-2">
        {KEYS.map((key) => (
          <Button
            key={key}
            type="button"
            variant="outline"
            className="h-14 bg-card text-xl font-medium"
            onClick={() => onChange(applyKey(draft, key))}
            aria-label={key === "back" ? "Delete digit" : key === "." ? "Decimal point" : key}
          >
            {key === "back" ? "⌫" : key}
          </Button>
        ))}
      </div>

      <fieldset className="mt-6">
        <legend className="text-sm font-medium">Where it moved</legend>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {CHANNELS.map((channel) => (
            <Button
              key={channel.id}
              type="button"
              variant={draft.channel === channel.id ? "default" : "outline"}
              className="h-11 justify-start"
              aria-pressed={draft.channel === channel.id}
              onClick={() => onChange({ ...draft, channel: channel.id })}
            >
              <span className="mr-2 inline-flex size-6 items-center justify-center rounded-md text-[10px] text-white" style={{ backgroundColor: channel.color }}>
                {channel.mark}
              </span>
              {channel.label}
            </Button>
          ))}
        </div>
      </fieldset>

      <fieldset className="mt-6">
        <legend className="text-sm font-medium">Category</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {categories.map((category) => (
            <Button
              key={category.id}
              type="button"
              variant={draft.category === category.id ? "default" : "outline"}
              className="h-10"
              aria-pressed={draft.category === category.id}
              onClick={() => onChange({ ...draft, category: category.id })}
            >
              {category.label}
            </Button>
          ))}
        </div>
      </fieldset>

      <div className="mt-6 space-y-4">
        <div className="space-y-2">
          <Label htmlFor="payee">{draft.kind === "debit" ? "Paid to" : "From"}</Label>
          <Input
            id="payee"
            value={draft.payee}
            maxLength={80}
            placeholder={draft.kind === "debit" ? "Swiggy, landlord, BESCOM" : "Employer, refund"}
            className="h-11 bg-card"
            onChange={(event) => onChange({ ...draft, payee: event.target.value })}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="note">Note</Label>
          <Input
            id="note"
            value={draft.note}
            maxLength={160}
            placeholder="Optional"
            className="h-11 bg-card"
            onChange={(event) => onChange({ ...draft, note: event.target.value })}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="occurredOn">Date</Label>
          <Input
            id="occurredOn"
            type="date"
            value={draft.occurredOn}
            className="h-11 bg-card"
            onChange={(event) => onChange({ ...draft, occurredOn: event.target.value })}
          />
        </div>
        {!draft.id ? (
          <label className="flex items-start gap-3 rounded-2xl bg-card px-3 py-3 ring-1 ring-border">
            <input
              type="checkbox"
              className="mt-0.5 size-5 accent-[#0e6b62]"
              checked={draft.repeat}
              onChange={(event) => onChange({ ...draft, repeat: event.target.checked })}
            />
            <span className="text-sm">
              <span className="block font-medium">Repeat every month</span>
              <span className="block text-muted-foreground">
                {draft.kind === "credit" ? "Salary posts itself" : "Rent, EMIs, and subscriptions post themselves"} on day {Number(draft.occurredOn.slice(8, 10)) || 1}. Stop it any time from Plan.
              </span>
            </span>
          </label>
        ) : null}
      </div>

      {error ? <p className="mt-4 text-sm text-spend">{error}</p> : null}

      <Button type="submit" className="mt-6 h-12 w-full text-base" disabled={saving}>
        {saving ? "Saving…" : draft.id ? "Update entry" : draft.kind === "credit" ? "Add credit" : "Add spend"}
      </Button>
      {draft.id ? (
        <Button type="button" variant="destructive" className="mt-2 h-11 w-full" disabled={saving} onClick={onDelete}>
          Delete entry
        </Button>
      ) : null}
    </form>
  );
}

function applyKey(draft: Draft, key: string): Draft {
  let next = draft.amount;
  if (key === "back") {
    next = next.slice(0, -1);
  } else if (key === ".") {
    if (next.includes(".")) return draft;
    next = next === "" ? "0." : `${next}.`;
  } else {
    const [whole, frac] = next.split(".");
    if (frac !== undefined) {
      if (frac.length >= 2) return draft;
      next = `${whole}.${frac}${key}`;
    } else if (whole === "0") {
      next = key;
    } else if ((whole ?? "").length >= 8) {
      return draft;
    } else {
      next = `${next}${key}`;
    }
  }
  return { ...draft, amount: next };
}

function isChannel(value: string | null): value is ChannelId {
  return CHANNELS.some((channel) => channel.id === value);
}

function isCategory(value: string | null, kind: EntryKind): value is CategoryId {
  return CATEGORIES.some((category) => category.id === value && (category.kinds as readonly EntryKind[]).includes(kind));
}

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* The ledger still saves if the browser blocks storage. */
  }
}
