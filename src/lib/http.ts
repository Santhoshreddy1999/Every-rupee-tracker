import "server-only";

import { requireIdentity, type VerifiedIdentity } from "../../cursor/identity";
import { isMonthId } from "./dates";
import { LedgerError } from "./ledger";

const PRIVATE = { "cache-control": "private, no-store" };

export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: PRIVATE });
}

export async function demandViewer(request: Request): Promise<VerifiedIdentity | Response> {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) {
    const headers = new Headers(identity.headers);
    headers.set("cache-control", "private, no-store");
    return new Response(identity.body, { status: identity.status, headers });
  }
  return identity;
}

export function assertWrite(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") {
    throw new LedgerError(403, "That request was blocked.");
  }
  const origin = request.headers.get("origin");
  if (!origin) return;
  let originHost = "";
  try {
    originHost = new URL(origin).host;
  } catch {
    throw new LedgerError(403, "That request was blocked.");
  }
  const allowed = new Set<string>();
  try {
    allowed.add(new URL(request.url).host);
  } catch {
    /* The request URL is still checked through host headers. */
  }
  for (const header of [request.headers.get("x-forwarded-host"), request.headers.get("host")]) {
    if (!header) continue;
    for (const part of header.split(",")) {
      const host = part.trim();
      if (host) allowed.add(host);
    }
  }
  if (!allowed.has(originHost)) throw new LedgerError(403, "That request was blocked.");
}

export async function readJson(request: Request, maxChars = 8_000): Promise<unknown> {
  const type = request.headers.get("content-type") ?? "";
  if (!type.toLowerCase().includes("application/json")) {
    throw new LedgerError(415, "Send the entry as JSON.");
  }
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > maxChars * 4) throw new LedgerError(413, "That is too much to send at once.");
  const text = await request.text();
  if (text.length > maxChars) throw new LedgerError(413, "That is too much to send at once.");
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new LedgerError(400, "That entry could not be read.");
  }
}

export function monthFrom(request: Request, fallback: string): string {
  const month = new URL(request.url).searchParams.get("month") ?? fallback;
  if (!isMonthId(month)) throw new LedgerError(400, "Choose a real month.");
  return month;
}

export function toErrorResponse(error: unknown) {
  if (error instanceof LedgerError) return json({ error: error.message }, error.status);
  const message = error instanceof Error ? error.message : "unknown error";
  console.error(message.replace(/postgres(?:ql)?:\/\/\S+/gi, "postgres://redacted"));
  return json({ error: "The ledger could not be reached. Try again." }, 500);
}
