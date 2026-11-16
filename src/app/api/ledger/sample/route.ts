import { currentMonth, isMonthId } from "@/lib/dates";
import { assertWrite, demandViewer, json, monthFrom, readJson, toErrorResponse } from "@/lib/http";
import { LedgerError, clearSample, loadSampleMonth } from "@/lib/ledger";

export async function POST(request: Request) {
  try {
    const viewer = await demandViewer(request);
    if (viewer instanceof Response) return viewer;
    assertWrite(request);
    const body = await readJson(request);
    const month = monthField(body) ?? currentMonth();
    return json(await loadSampleMonth(viewer.sub, viewer.stage, month));
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const viewer = await demandViewer(request);
    if (viewer instanceof Response) return viewer;
    assertWrite(request);
    const month = monthFrom(request, currentMonth());
    return json(await clearSample(viewer.sub, viewer.stage, month));
  } catch (error) {
    return toErrorResponse(error);
  }
}

function monthField(body: unknown): string | undefined {
  if (!body || typeof body !== "object" || !("month" in body)) return undefined;
  const month = (body as { month?: unknown }).month;
  if (typeof month !== "string" || !isMonthId(month)) throw new LedgerError(400, "Choose a real month.");
  return month;
}
