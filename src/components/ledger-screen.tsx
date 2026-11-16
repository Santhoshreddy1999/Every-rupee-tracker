import Link from "next/link";
import { headers } from "next/headers";
import { connection } from "next/server";
import { getIdentity } from "../../cursor/identity";
import { LedgerApp } from "@/components/ledger-app";
import { currentMonth, isMonthId } from "@/lib/dates";
import { loadLedger } from "@/lib/ledger";
import type { LedgerView } from "@/lib/types";
import { Button } from "@/components/ui/button";

export async function LedgerScreen({
  searchParams,
}: {
  searchParams: Promise<{ month?: string | string[]; shared?: string | string[]; title?: string | string[]; link?: string | string[] }>;
}) {
  await connection();
  const headerList = await headers();
  const identity = await getIdentity(headerList);
  if (!identity.verified) {
    return <SignedOut />;
  }
  if (identity.kind !== "person") {
    return <SignedOut title="Open Every Rupee in the browser" body="This ledger is kept for a person, not an API key." />;
  }

  const params = await searchParams;
  const requested = typeof params.month === "string" ? params.month : "";
  const month = isMonthId(requested) ? requested : currentMonth();
  const sharedParts = [params.title, params.shared, params.link]
    .map((value) => (typeof value === "string" ? value.trim() : ""))
    .filter((value, index, all) => value && all.indexOf(value) === index);
  const shared = sharedParts.length ? sharedParts.join("\n").slice(0, 6000) : null;

  let ledger: LedgerView | null = null;
  try {
    ledger = await loadLedger(identity.sub, identity.stage, month);
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error";
    console.error(message.replace(/postgres(?:ql)?:\/\/\S+/gi, "postgres://redacted"));
  }
  if (!ledger) return <LedgerProblem />;
  return <LedgerApp initial={ledger} viewerName={identity.name} shared={shared} />;
}

function SignedOut({
  title = "Sign in to open your ledger",
  body = "Every Rupee keeps your salary and UPI spends with your Cursor account, so the same month shows on your iPhone and your Android phone.",
}: {
  title?: string;
  body?: string;
}) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6">
      <p className="font-heading text-3xl">Every Rupee</p>
      <h1 className="mt-4 font-heading text-4xl leading-tight">{title}</h1>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">{body}</p>
    </main>
  );
}

function LedgerProblem() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-6">
      <h1 className="font-heading text-4xl">The ledger could not open</h1>
      <p className="text-sm leading-6 text-muted-foreground">Your entries are still stored. Try the month again.</p>
      <Button render={<Link href="/" />}>Try again</Button>
    </main>
  );
}
