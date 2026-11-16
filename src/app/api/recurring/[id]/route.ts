import { currentMonth } from "@/lib/dates";
import { assertWrite, demandViewer, json, monthFrom, toErrorResponse } from "@/lib/http";
import { removeRecurring } from "@/lib/ledger";
import { isEntryId } from "@/lib/validate";

type Context = { params: Promise<{ id: string }> };

export async function DELETE(request: Request, context: Context) {
  try {
    const viewer = await demandViewer(request);
    if (viewer instanceof Response) return viewer;
    assertWrite(request);
    const { id } = await context.params;
    if (!isEntryId(id)) return json({ error: "That repeating payment is already gone." }, 404);
    const month = monthFrom(request, currentMonth());
    return json(await removeRecurring(viewer.sub, viewer.stage, id, month));
  } catch (error) {
    return toErrorResponse(error);
  }
}
