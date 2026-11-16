import { currentMonth, todayISO } from "@/lib/dates";
import { assertWrite, demandViewer, json, monthFrom, readJson, toErrorResponse } from "@/lib/http";
import { addRecurring } from "@/lib/ledger";
import { parseRecurring } from "@/lib/validate";

export async function POST(request: Request) {
  try {
    const viewer = await demandViewer(request);
    if (viewer instanceof Response) return viewer;
    assertWrite(request);
    const month = monthFrom(request, currentMonth());
    const parsed = parseRecurring(await readJson(request), todayISO());
    if (!parsed.ok) return json({ error: parsed.error }, 400);
    return json(await addRecurring(viewer.sub, viewer.stage, parsed.value, month), 201);
  } catch (error) {
    return toErrorResponse(error);
  }
}
