import { currentMonth, todayISO } from "@/lib/dates";
import { assertWrite, demandViewer, json, monthFrom, readJson, toErrorResponse } from "@/lib/http";
import { deleteEntry, updateEntry } from "@/lib/ledger";
import { isEntryId, parseEntry } from "@/lib/validate";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  try {
    const viewer = await demandViewer(request);
    if (viewer instanceof Response) return viewer;
    assertWrite(request);
    const { id } = await context.params;
    if (!isEntryId(id)) return json({ error: "That entry is no longer in the ledger." }, 404);
    const parsed = parseEntry(await readJson(request), todayISO());
    if (!parsed.ok) return json({ error: parsed.error }, 400);
    return json(await updateEntry(viewer.sub, viewer.stage, id, parsed.value));
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function DELETE(request: Request, context: Context) {
  try {
    const viewer = await demandViewer(request);
    if (viewer instanceof Response) return viewer;
    assertWrite(request);
    const { id } = await context.params;
    if (!isEntryId(id)) return json({ error: "That entry is no longer in the ledger." }, 404);
    const month = monthFrom(request, currentMonth());
    return json(await deleteEntry(viewer.sub, viewer.stage, id, month));
  } catch (error) {
    return toErrorResponse(error);
  }
}
