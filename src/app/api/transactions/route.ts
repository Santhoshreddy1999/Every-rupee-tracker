import { todayISO } from "@/lib/dates";
import { assertWrite, demandViewer, json, readJson, toErrorResponse } from "@/lib/http";
import { createEntry } from "@/lib/ledger";
import { parseEntry } from "@/lib/validate";

export async function POST(request: Request) {
  try {
    const viewer = await demandViewer(request);
    if (viewer instanceof Response) return viewer;
    assertWrite(request);
    const parsed = parseEntry(await readJson(request), todayISO());
    if (!parsed.ok) return json({ error: parsed.error }, 400);
    return json(await createEntry(viewer.sub, viewer.stage, parsed.value), 201);
  } catch (error) {
    return toErrorResponse(error);
  }
}
