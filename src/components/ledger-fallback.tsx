export function LedgerFallback() {
  return (
    <main className="mx-auto min-h-dvh w-full max-w-3xl px-4 py-6">
      <p className="font-heading text-2xl">Every Rupee</p>
      <p className="mt-1 text-sm text-muted-foreground">Opening this month…</p>
      <div className="mt-6 h-56 animate-pulse rounded-3xl bg-[#083f3b]/15" />
      <div className="mt-4 grid grid-cols-2 gap-3">
        <div className="h-28 animate-pulse rounded-3xl bg-card ring-1 ring-border" />
        <div className="h-28 animate-pulse rounded-3xl bg-card ring-1 ring-border" />
        <div className="h-28 animate-pulse rounded-3xl bg-card ring-1 ring-border" />
        <div className="h-28 animate-pulse rounded-3xl bg-card ring-1 ring-border" />
      </div>
    </main>
  );
}
