import type { LedgerView } from "./types";

export async function request(url: string, method: string, body?: unknown): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
  } catch {
    throw new Error("You look offline. Check the connection and try again.");
  }
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      data && typeof data === "object" && "error" in data && typeof data.error === "string" ? data.error : "The ledger could not do that.";
    throw new Error(message);
  }
  return data;
}

export function unwrapLedger(data: unknown): { ledger: LedgerView; clearedSample: boolean } {
  if (data && typeof data === "object" && "ledger" in data && isLedger((data as { ledger: unknown }).ledger)) {
    return {
      ledger: (data as { ledger: LedgerView }).ledger,
      clearedSample: Boolean((data as { clearedSample?: boolean }).clearedSample),
    };
  }
  if (isLedger(data)) return { ledger: data, clearedSample: false };
  throw new Error("The ledger sent an unexpected response.");
}

export async function readLedger(month: string): Promise<LedgerView> {
  return unwrapLedger(await request(`/api/ledger?month=${month}`, "GET")).ledger;
}

function isLedger(value: unknown): value is LedgerView {
  return Boolean(value && typeof value === "object" && "month" in value && "summary" in value && "transactions" in value);
}
