const MAX_PAISE = 10_000_000_000;

export function rupeesToPaise(input: string): number | null {
  const trimmed = input.trim().replace(/,/g, "").replace(/^₹\s*/, "");
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(trimmed)) return null;
  const [whole, frac = ""] = trimmed.split(".");
  const paise = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  if (!Number.isSafeInteger(paise) || paise <= 0 || paise > MAX_PAISE) return null;
  return paise;
}

export function formatRupees(paise: number): string {
  const negative = paise < 0;
  const abs = Math.abs(Math.trunc(paise));
  const rupees = Math.floor(abs / 100);
  const frac = abs % 100;
  const grouped = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(rupees);
  const body = frac === 0 ? grouped : `${grouped}.${String(frac).padStart(2, "0")}`;
  return `${negative ? "−" : ""}₹${body}`;
}

export function formatDraftAmount(amount: string): string {
  if (!amount) return "₹0";
  const [whole, frac] = amount.split(".");
  const grouped = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(Number(whole || "0"));
  if (amount.includes(".")) return `₹${grouped}.${frac ?? ""}`;
  return `₹${grouped}`;
}

export function asInt(value: unknown): number {
  if (typeof value === "bigint") {
    const numeric = Number(value);
    if (!Number.isSafeInteger(numeric)) throw new Error("Amount is out of range.");
    return numeric;
  }
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value)) throw new Error("Amount is out of range.");
    return value;
  }
  if (typeof value === "string" && /^-?\d+$/.test(value)) {
    const numeric = Number(value);
    if (!Number.isSafeInteger(numeric)) throw new Error("Amount is out of range.");
    return numeric;
  }
  throw new Error("Amount is out of range.");
}

export function asBool(value: unknown): boolean {
  return value === true || value === "t" || value === "true" || value === 1;
}
