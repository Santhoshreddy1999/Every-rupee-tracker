import {
  categoryFits,
  categoryFromLabel,
  channelFromLabel,
  type CategoryId,
  type ChannelId,
  type EntryKind,
} from "./catalog";
import { isAllowedEntryDate, isISODate } from "./dates";
import { rupeesToPaise } from "./money";

export type ParsedRow = {
  kind: EntryKind;
  amountPaise: number;
  payee: string;
  channel: ChannelId | null;
  category: CategoryId;
  occurredOn: string;
  note: string;
  ref: string;
  raw: string;
  issues: string[];
};

export type ParseResult = { rows: ParsedRow[]; skipped: number; error?: string };

export const MAX_IMPORT_ROWS = 300;

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

const BANK_CODES = new Set([
  "HDFC", "ICIC", "SBIN", "UTIB", "YESB", "KKBK", "PUNB", "BARB", "CNRB", "IDIB", "UBIN", "INDB", "IDFB", "AIRP", "PYTM", "FDRL", "AXIS", "SBI",
]);

const NARRATION_NOISE = /^(upi|dr|cr|p2a|p2m|payment|pay|paid|sent|collect|na|upi intent|mob|mobile|ref|txn|transfer|imps|neft|rtgs)$/i;

const CATEGORY_RULES: Array<[RegExp, CategoryId]> = [
  [/swiggy|zomato|restaurant|\bcafe\b|coffee|\bfood|pizza|domino|\bkfc\b|mcdonald|burger|biryani|bakery|\bchai\b|\btea\b|meghana|truffles|eatsure|starbucks|chaayos|haldiram/, "food"],
  [/zepto|blinkit|bigbasket|big basket|instamart|dmart|d-mart|grofers|jiomart|more retail|supermarket|kirana|nandini|\bmilk\b|vegetable|grocer/, "groceries"],
  [/\buber\b|\bola\b|olacabs|rapido|\bmetro\b|irctc|railway|redbus|\bauto\b|\bcab\b|namma yatri|bmtc|fastag|parking|indigo|air india|akasa/, "transport"],
  [/petrol|\bfuel|diesel|indian oil|iocl|bharat petroleum|bpcl|hpcl|\bshell\b/, "fuel"],
  [/\brent\b|landlord|nobroker|house rent/, "rent"],
  [/netflix|spotify|hotstar|prime video|youtube|apple\.com|google play|jio ?cinema|sonyliv|zee5|subscription/, "subscriptions"],
  [/electric|bescom|tneb|msedcl|tata power|\bwater\b|\bgas\b|airtel|\bjio\b|vodafone|\bvi\b|bsnl|broadband|recharge|\bdth\b|tata play|insurance|\blic\b|credit card|card bill|bill ?pay|\bemi\b|\bloan\b/, "bills"],
  [/apollo|pharma|medplus|\b1mg\b|netmeds|hospital|clinic|doctor|diagnostic|\blab\b|health/, "health"],
  [/amazon|flipkart|myntra|ajio|meesho|nykaa|croma|reliance digital|decathlon|ikea|\bmall\b|\bstore\b|\bshop/, "shopping"],
  [/bookmyshow|\bpvr\b|inox|cinema|movie|steam|playstation|\bgame|concert/, "entertainment"],
  [/school|college|university|course|udemy|coursera|byju|unacademy|tuition|\bfees?\b|\bbooks?\b/, "education"],
];

export function parseMessages(text: string, today: string): ParseResult {
  const chunks = splitMessages(text);
  const rows: ParsedRow[] = [];
  let skipped = 0;
  for (const chunk of chunks) {
    if (rows.length >= MAX_IMPORT_ROWS) {
      skipped += 1;
      continue;
    }
    const row = parseMessage(chunk, today);
    if (row) rows.push(row);
    else skipped += 1;
  }
  return { rows, skipped };
}

export function parseMessage(raw: string, today: string): ParsedRow | null {
  const text = raw.replace(/\s+/g, " ").trim();
  if (!text) return null;
  const amountPaise = findAmount(text);
  if (amountPaise === null) return null;

  const issues: string[] = [];
  const narration = parseNarration(text);
  let kind = narration.kind ?? detectKind(text);
  if (!kind) {
    issues.push("Check spend or credit");
    kind = "debit";
  }

  const party = narration.payee ? { payee: narration.payee, vpa: narration.vpa } : findPayee(text, kind);
  let payee = party.payee;
  if (!payee) {
    issues.push("Add who you paid");
    payee = kind === "credit" ? "Credit" : "Payment";
  }

  let occurredOn = findDate(text, today);
  if (!occurredOn) {
    occurredOn = today;
  } else if (!isAllowedEntryDate(occurredOn, today)) {
    issues.push("Check the date");
    occurredOn = today;
  }

  const ref = narration.ref || findRef(text);
  const vpa = narration.vpa || party.vpa;
  return {
    kind,
    amountPaise,
    payee: payee.slice(0, 80),
    channel: detectChannel(text),
    category: guessCategory(payee, text, kind),
    occurredOn,
    note: vpa ? `UPI ${vpa}`.slice(0, 160) : "",
    ref,
    raw: raw.trim().slice(0, 400),
    issues,
  };
}

export function parseStatement(text: string, today: string): ParseResult {
  const table = parseCsv(text);
  const headerIndex = table.slice(0, 40).findIndex((row) => {
    const cells = row.map((cell) => cell.toLowerCase());
    return cells.some((cell) => /date/.test(cell)) && cells.some((cell) => /amount|debit|credit|withdrawal|deposit/.test(cell));
  });
  if (headerIndex < 0) {
    return { rows: [], skipped: 0, error: "Couldn't find Date and Amount columns in that file." };
  }

  const header = table[headerIndex].map((cell) => cell.trim().toLowerCase());
  const find = (re: RegExp, exclude?: RegExp) => header.findIndex((cell) => re.test(cell) && !(exclude && exclude.test(cell)));
  const col = {
    date: find(/date/, /value date/) >= 0 ? find(/date/, /value date/) : find(/date/),
    description: find(/narration|description|particulars|remarks|details|merchant|^note$/),
    payee: find(/^payee$|^paid to$|^name$/),
    debit: find(/debit|withdrawal|paid out|amount out|^dr$/),
    credit: find(/credit|deposit|paid in|amount in|^cr$/),
    amount: find(/^amount|^amt|transaction amount/),
    type: find(/^type$|dr\s*\/\s*cr|cr\s*\/\s*dr|^kind$|transaction type/),
    app: find(/^app$|^channel$|^mode$|^payment mode$/),
    category: find(/^category$/),
    ref: find(/^ref|reference|utr|cheque|chq/),
  };

  const rows: ParsedRow[] = [];
  let skipped = 0;
  for (const line of table.slice(headerIndex + 1)) {
    if (line.every((cell) => !cell.trim())) continue;
    if (rows.length >= MAX_IMPORT_ROWS) {
      skipped += 1;
      continue;
    }
    const cell = (index: number) => (index >= 0 ? (line[index] ?? "").trim() : "");
    const occurredOn = findDate(cell(col.date), today);
    if (!occurredOn) {
      skipped += 1;
      continue;
    }

    let kind: EntryKind | null = null;
    let amountPaise: number | null = null;
    const debit = money(cell(col.debit));
    const credit = money(cell(col.credit));
    if (col.debit >= 0 && debit && debit.paise > 0) {
      kind = "debit";
      amountPaise = debit.paise;
    } else if (col.credit >= 0 && credit && credit.paise > 0) {
      kind = "credit";
      amountPaise = credit.paise;
    } else if (col.amount >= 0) {
      const amount = money(cell(col.amount));
      if (amount && amount.paise > 0) {
        amountPaise = amount.paise;
        const type = `${cell(col.type)} ${amount.marker}`.toLowerCase();
        if (/\b(cr|credit|credited|deposit|received|in|refund)\b/.test(type)) kind = "credit";
        else if (/\b(dr|debit|debited|spend|withdrawal|out|paid)\b/.test(type)) kind = "debit";
        else kind = amount.negative ? "debit" : null;
      }
    }
    if (amountPaise === null) {
      skipped += 1;
      continue;
    }

    const description = cell(col.description);
    const detail = description ? parseMessageParts(description) : { payee: "", vpa: "", ref: "", kind: null as EntryKind | null };
    const issues: string[] = [];
    if (!kind) kind = detail.kind;
    if (!kind) {
      kind = "debit";
      issues.push("Check spend or credit");
    }
    const payee = (cell(col.payee) || detail.payee || description || (kind === "credit" ? "Credit" : "Payment")).slice(0, 80);
    const labelledCategory = categoryFromLabel(cell(col.category));
    const category =
      labelledCategory && categoryFits(labelledCategory, kind) ? labelledCategory : guessCategory(payee, description, kind);

    rows.push({
      kind,
      amountPaise,
      payee,
      channel: channelFromLabel(cell(col.app)) ?? (description ? detectChannel(description) : null),
      category,
      occurredOn: isAllowedEntryDate(occurredOn, today) ? occurredOn : today,
      note: col.payee >= 0 ? description.slice(0, 160) : detail.vpa ? `UPI ${detail.vpa}` : "",
      ref: cleanRef(cell(col.ref)) || detail.ref,
      raw: line.join(", ").slice(0, 400),
      issues: isAllowedEntryDate(occurredOn, today) ? issues : [...issues, "Check the date"],
    });
  }
  return { rows, skipped };
}

function parseMessageParts(text: string) {
  const narration = parseNarration(text);
  const kind = narration.kind ?? detectKind(text);
  if (narration.payee) return { payee: narration.payee, vpa: narration.vpa, ref: narration.ref, kind };
  const party = findPayee(text, kind ?? "debit");
  return { payee: party.payee, vpa: party.vpa, ref: findRef(text), kind };
}

export function splitMessages(text: string): string[] {
  const normalized = text.replace(/\r\n?/g, "\n").trim();
  if (!normalized) return [];
  const blocks = normalized.split(/\n\s*\n/).map((block) => block.trim()).filter(Boolean);
  const out: string[] = [];
  for (const block of blocks) {
    const lines = block.split("\n").map((line) => line.trim()).filter(Boolean);
    const withAmounts = lines.filter((line) => findAmount(line) !== null);
    if (lines.length > 1 && withAmounts.length > 1) out.push(...lines.filter((line) => findAmount(line) !== null));
    else out.push(block);
  }
  return out;
}

function findAmount(text: string): number | null {
  const re = /(?:rs\.?|inr|₹)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/gi;
  for (const match of text.matchAll(re)) {
    const prefix = text.slice(Math.max(0, (match.index ?? 0) - 24), match.index).toLowerCase();
    if (/(avl|avail|available|bal|balance|limit)[^0-9]{0,18}$/.test(prefix)) continue;
    const paise = rupeesToPaise(match[1]);
    if (paise !== null) return paise;
  }
  return null;
}

function detectKind(text: string): EntryKind | null {
  const lower = text.toLowerCase();
  const debit = firstIndex(lower, /\b(debited|debit of|paid|sent|spent|purchase|withdrawn|deducted|payment of|transferred|charged)\b/);
  const credit = firstIndex(lower, /\b(credited|received|deposited|refund(?:ed)?|cashback|reversed)\b/);
  if (debit < 0 && credit < 0) return null;
  if (debit < 0) return "credit";
  if (credit < 0) return "debit";
  return debit < credit ? "debit" : "credit";
}

function firstIndex(text: string, re: RegExp): number {
  const match = re.exec(text);
  return match ? match.index : -1;
}

function ci(word: string): string {
  return word.replace(/[a-z]/g, (char) => `[${char}${char.toUpperCase()}]`);
}

function findPayee(text: string, kind: EntryKind): { payee: string; vpa: string } {
  const vpas = [...text.matchAll(/([a-z0-9._-]{2,}@[a-z][a-z0-9-]{1,})(?![a-z0-9.-]*\.[a-z])/gi)];
  const wanted = kind === "credit" ? /(from|by)\s*(vpa)?\s*$/i : /(to|vpa|credited to|paid to)\s*$/i;
  const preferred = vpas.find((match) => wanted.test(text.slice(Math.max(0, (match.index ?? 0) - 16), match.index)));
  const vpa = (preferred ?? (kind === "debit" ? vpas[0] : undefined))?.[1] ?? "";

  const keywords =
    kind === "credit"
      ? ["received from", "from", "by"]
      : ["paid to", "sent to", "transferred to", "payment to", "to", "at", "towards"];
  const stopWords = ["on", "via", "using", "ref", "upi", "txn", "from", "with", "thru", "through", "for", "is", "has", "was", "avl", "bal", "and", "in", "of"];
  const stop = `(?=\\s+(?:${stopWords.map(ci).join("|")})\\b|\\s*[.,;:(]|\\s*$)`;
  const name = new RegExp(`\\b(?:${keywords.map(ci).join("|")})\\s+(?:${ci("vpa")}\\s+)?([A-Z][A-Za-z0-9&'.\\- ]{1,40}?)${stop}`, "g");
  for (const match of text.matchAll(name)) {
    const candidate = match[1].trim().replace(/[.\-]+$/, "");
    if (isPayeeName(candidate)) return { payee: candidate, vpa };
  }
  return { payee: vpa ? prettyVpa(vpa) : "", vpa };
}

function isPayeeName(value: string): boolean {
  if (value.length < 2) return false;
  if (/^(your|you|a\/?c|ac|acct|account|xx|x+\d|bank|the|upi|vpa|rs|inr|mobile|card|beneficiary|merchant)\b/i.test(value)) return false;
  if (/@/.test(value)) return false;
  const digits = value.replace(/\D/g, "").length;
  return digits < value.length / 2;
}

function prettyVpa(vpa: string): string {
  const local = vpa.split("@")[0] ?? vpa;
  const tokens = local
    .split(/[._-]+/)
    .filter((token) => token.length > 1 && !/\d{3,}/.test(token))
    .map((token) => token.charAt(0).toUpperCase() + token.slice(1).toLowerCase());
  return tokens.length ? tokens.join(" ") : vpa;
}

function parseNarration(text: string): { payee: string; vpa: string; ref: string; kind: EntryKind | null } {
  const head = /^\s*(upi|neft|imps|rtgs)(?:\s*(cr|dr))?\s*[/-]/i.exec(text);
  if (!head) return { payee: "", vpa: "", ref: "", kind: null };
  const separator = text.includes("/") ? /\// : /-/;
  const parts = text.split(separator).map((part) => part.trim()).filter(Boolean);
  const ref = parts.find((part) => /^\d{12}$/.test(part)) ?? "";
  const vpa = parts.find((part) => /^[a-z0-9._-]{2,}@[a-z][a-z0-9-]+$/i.test(part)) ?? "";
  const name =
    parts.find(
      (part, index) =>
        index > 0 &&
        /^[A-Za-z][A-Za-z0-9 .&'-]{1,60}$/.test(part) &&
        !NARRATION_NOISE.test(part) &&
        !/^(neft|imps|rtgs|upi)\s*(cr|dr)$/i.test(part) &&
        !BANK_CODES.has(part.toUpperCase()) &&
        !/^[A-Z]{4}0[A-Z0-9]{6}$/i.test(part) &&
        !/\d{4,}/.test(part),
    ) ?? "";
  const flag = head[2]?.toLowerCase();
  const kind =
    /\/dr\//i.test(text) || flag === "dr" ? "debit" : /\/cr\//i.test(text) || flag === "cr" ? "credit" : null;
  return { payee: name ? titleIfShouting(name) : vpa ? prettyVpa(vpa) : "", vpa, ref, kind };
}

function titleIfShouting(value: string): string {
  if (value !== value.toUpperCase()) return value;
  return value.toLowerCase().replace(/\b[a-z]/g, (char) => char.toUpperCase());
}

function findRef(text: string): string {
  const match =
    /(?:upi\s*ref(?:erence)?\.?\s*(?:no\.?|number|id)?|ref(?:erence)?\.?\s*(?:no\.?|#|id)?|utr(?:\s*no\.?)?|txn\s*(?:id|no\.?)|transaction\s*id)\s*[:\-]?\s*([A-Za-z0-9]{6,24})/i.exec(
      text,
    );
  return match ? cleanRef(match[1]) : "";
}

function cleanRef(value: string): string {
  const ref = value.replace(/[^A-Za-z0-9]/g, "").slice(0, 40);
  return ref.replace(/\D/g, "").length >= 6 ? ref : "";
}

export function detectChannel(text: string): ChannelId | null {
  const lower = text.toLowerCase();
  if (/phone\s?pe/.test(lower)) return "phonepe";
  if (/google\s?pay|\bgpay\b|\bg pay\b/.test(lower)) return "gpay";
  if (/\bcred\b/.test(lower)) return "cred";
  if (/amazon\s?pay/.test(lower)) return "amazonpay";
  if (/\bupi\b|@[a-z]/.test(lower)) return null;
  if (/\b(neft|imps|rtgs|atm|cheque|salary)\b/.test(lower)) return "bank";
  return null;
}

export function guessCategory(payee: string, text: string, kind: EntryKind): CategoryId {
  const haystackPayee = payee.toLowerCase();
  const haystackText = text.toLowerCase().replace(/phone ?pe|google ?pay|gpay|amazon ?pay|\bcred\b/g, " ");
  if (kind === "credit") {
    if (/salary|payroll|\bsal\b/.test(`${haystackPayee} ${haystackText}`)) return "salary";
    if (/refund|cashback|reversal|reversed/.test(`${haystackPayee} ${haystackText}`)) return "refund";
    return "other";
  }
  for (const haystack of [haystackPayee, haystackText]) {
    for (const [re, category] of CATEGORY_RULES) {
      if (re.test(haystack)) return category;
    }
  }
  return "other";
}

export function findDate(text: string, today: string): string | null {
  const year = Number(today.slice(0, 4));
  const fullYear = (value: string) => (value.length === 2 ? 2000 + Number(value) : Number(value));
  const build = (y: number, m: number, d: number) => {
    const iso = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    return isISODate(iso) ? iso : null;
  };

  let match = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/.exec(text);
  if (match) return build(Number(match[1]), Number(match[2]), Number(match[3]));

  match = /\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})\b/.exec(text);
  if (match) return build(fullYear(match[3]), Number(match[2]), Number(match[1]));

  for (const named of text.matchAll(/\b(\d{1,2})[-\s]?([A-Za-z]{3})[A-Za-z]*[-\s,]*(\d{4}|\d{2})?\b/g)) {
    const month = MONTHS.indexOf(named[2].toLowerCase());
    if (month < 0) continue;
    const y = named[3] ? fullYear(named[3]) : year;
    const iso = build(y, month + 1, Number(named[1]));
    if (iso && !named[3] && iso > today) return build(y - 1, month + 1, Number(named[1]));
    if (iso) return iso;
  }

  match = /\b([A-Za-z]{3})[A-Za-z]*\s+(\d{1,2}),?\s+(\d{4})\b/.exec(text);
  if (match) {
    const month = MONTHS.indexOf(match[1].toLowerCase());
    if (month >= 0) return build(Number(match[3]), month + 1, Number(match[2]));
  }
  return null;
}

function money(value: string): { paise: number; negative: boolean; marker: string } | null {
  if (!value) return null;
  const marker = /\b(cr|dr)\.?\s*$/i.exec(value)?.[1] ?? "";
  const negative = /^\s*-|\(\s*[\d,.]+\s*\)/.test(value);
  const cleaned = value.replace(/\b(cr|dr)\.?\s*$/i, "").replace(/[₹,\s()]|rs\.?|inr/gi, "").replace(/^-/, "");
  if (!cleaned) return null;
  const fixed = /^\d+(\.\d+)?$/.test(cleaned) ? Number(cleaned).toFixed(2).replace(/\.00$/, "") : "";
  const paise = fixed ? rupeesToPaise(fixed) : null;
  return paise === null ? null : { paise, negative, marker };
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const input = text.replace(/^\uFEFF/, "");
  const delimiter = detectDelimiter(input);
  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"' && cell === "") quoted = true;
    else if (char === delimiter) {
      row.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[i + 1] === "\n") i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += char;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function detectDelimiter(text: string): string {
  const firstLines = text.split(/\r?\n/).slice(0, 10).join("\n");
  const counts = [",", ";", "\t"].map((delimiter) => ({ delimiter, count: firstLines.split(delimiter).length }));
  counts.sort((a, b) => b.count - a.count);
  return counts[0].delimiter;
}
