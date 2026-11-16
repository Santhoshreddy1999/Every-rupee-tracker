import { currentMonth } from "@/lib/dates";
import { assertWrite, demandViewer, json, monthFrom, readJson, toErrorResponse } from "@/lib/http";
import { savePlan } from "@/lib/ledger";
import { parsePlan } from "@/lib/validate";

export async function PUT(request: Request) {
  try {
    const viewer = await demandViewer(request);
    if (viewer instanceof Response) return viewer;
    assertWrite(request);
    const month = monthFrom(request, currentMonth());
    const parsed = parsePlan(await readJson(request));
    if (!parsed.ok) return json({ error: parsed.error }, 400);
    return json(await savePlan(viewer.sub, viewer.stage, parsed.value, month));
  } catch (error) {
    return toErrorResponse(error);
  }
}
