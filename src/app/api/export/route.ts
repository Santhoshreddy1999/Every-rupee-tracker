import { categoryById, channelById } from "@/lib/catalog";
import { isMonthId } from "@/lib/dates";
import { demandViewer, json, toErrorResponse } from "@/lib/http";
import { exportEntries } from "@/lib/ledger";
import { asInt } from "@/lib/money";

export async function GET(request: Request) {
  try {
    const viewer = await demandViewer(request);
    if (viewer instanceof Response) return viewer;
    const param = new URL(request.url).searchParams.get("month");
    const month = param && param !== "all" ? param : null;
    if (month !== null && !isMonthId(month)) return json({ error: "Choose a real month." }, 400);

    const rows = await exportEntries(viewer.sub, viewer.stage, month);
    const lines = [["Date", "Type", "Amount", "App", "Category", "Payee", "Note", "Source", "Ref"]];
    for (const row of rows) {
      const paise = asInt(row.amount_paise);
      const amount = paise % 100 === 0 ? String(paise / 100) : (paise / 100).toFixed(2);
      lines.push([
        row.occurred_on.slice(0, 10),
        row.kind === "credit" ? "Credit" : "Spend",
        amount,
        channelById(row.channel).label,
        categoryById(row.category).label,
        row.payee,
        row.note,
        row.source,
        row.ref,
      ]);
    }
    const csv = "\uFEFF" + lines.map((line) => line.map(csvCell).join(",")).join("\r\n") + "\r\n";
    const name = month ? `every-rupee-${month}.csv` : "every-rupee-all.csv";
    return new Response(csv, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="${name}"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}

function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) && !/^-?\d+(\.\d+)?$/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}
