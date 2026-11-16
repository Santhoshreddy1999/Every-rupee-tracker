import { currentMonth, todayISO } from "@/lib/dates";
import { assertWrite, demandViewer, json, monthFrom, readJson, toErrorResponse } from "@/lib/http";
import { commitImport } from "@/lib/ledger";
import { parseImportRows } from "@/lib/validate";

export async function POST(request: Request) {
  try {
    const viewer = await demandViewer(request);
    if (viewer instanceof Response) return viewer;
    assertWrite(request);
    const month = monthFrom(request, currentMonth());
    const parsed = parseImportRows(await readJson(request, 200_000), todayISO());
    if (!parsed.ok) return json({ error: parsed.error }, 400);
    return json(await commitImport(viewer.sub, viewer.stage, parsed.value, month), 201);
  } catch (error) {
    return toErrorResponse(error);
  }
}
