import { currentMonth } from "@/lib/dates";
import { demandViewer, json, monthFrom, toErrorResponse } from "@/lib/http";
import { loadLedger } from "@/lib/ledger";

export async function GET(request: Request) {
  try {
    const viewer = await demandViewer(request);
    if (viewer instanceof Response) return viewer;
    const month = monthFrom(request, currentMonth());
    return json(await loadLedger(viewer.sub, viewer.stage, month));
  } catch (error) {
    return toErrorResponse(error);
  }
}
