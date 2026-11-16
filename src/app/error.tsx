"use client";

import { Button } from "@/components/ui/button";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-6">
      <p className="font-heading text-3xl">Every Rupee</p>
      <h1 className="font-heading text-4xl leading-tight">The ledger hit a snag</h1>
      <p className="text-sm leading-6 text-muted-foreground">Your entries are still stored. Open the month again.</p>
      <Button type="button" className="h-11" onClick={reset}>
        Try again
      </Button>
    </main>
  );
}
