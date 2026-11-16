import { todayISO } from "@/lib/dates";
import { assertWrite, demandViewer, json, readJson, toErrorResponse } from "@/lib/http";
import { createEntry } from "@/lib/ledger";
import { parseEntry } from "@/lib/validate";

export async function POST(request: Request) {
  try {
    const viewer = await demandViewer(request);
    if (viewer instanceof Response) return viewer;
    assertWrite(request);
    const body = await readJson(request);
    const parsed = parseEntry(body, todayISO());
    if (!parsed.ok) return json({ error: parsed.error }, 400);
    const repeatMonthly = Boolean(body && typeof body === "object" && (body as { repeatMonthly?: unknown }).repeatMonthly === true);
    return json(await createEntry(viewer.sub, viewer.stage, parsed.value, { repeatMonthly }), 201);
  } catch (error) {
    return toErrorResponse(error);
  }
}
