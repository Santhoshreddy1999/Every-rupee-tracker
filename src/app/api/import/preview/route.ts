import { isChannelId } from "@/lib/catalog";
import { assertWrite, demandViewer, json, readJson, toErrorResponse } from "@/lib/http";
import { previewImport } from "@/lib/ledger";

const MAX_TEXT = 300_000;

export async function POST(request: Request) {
  try {
    const viewer = await demandViewer(request);
    if (viewer instanceof Response) return viewer;
    assertWrite(request);
    const body = await readJson(request, MAX_TEXT + 2_000);
    if (!body || typeof body !== "object") return json({ error: "Paste messages or pick a CSV file." }, 400);
    const { format, text, defaultChannel } = body as Record<string, unknown>;
    if (format !== "sms" && format !== "csv") return json({ error: "Choose messages or CSV." }, 400);
    if (typeof text !== "string" || !text.trim()) {
      return json({ error: format === "csv" ? "That file is empty." : "Paste at least one payment message." }, 400);
    }
    if (text.length > MAX_TEXT) return json({ error: "That is too much text. Split it into smaller pieces." }, 413);
    const channel = typeof defaultChannel === "string" && isChannelId(defaultChannel) ? defaultChannel : "upi";
    return json(await previewImport(viewer.sub, viewer.stage, format, text, channel));
  } catch (error) {
    return toErrorResponse(error);
  }
}
