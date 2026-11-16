import { Suspense } from "react";
import { LedgerFallback } from "@/components/ledger-fallback";
import { LedgerScreen } from "@/components/ledger-screen";

export default function Page({ searchParams }: PageProps<"/">) {
  return (
    <Suspense fallback={<LedgerFallback />}>
      <LedgerScreen searchParams={searchParams} />
    </Suspense>
  );
}
