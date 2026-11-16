const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function todayISO(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function currentMonth(now = new Date()): string {
  return todayISO(now).slice(0, 7);
}

export function isMonthId(value: string): boolean {
  if (!/^\d{4}-\d{2}$/.test(value)) return false;
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  return year >= 2020 && year <= 2100 && month >= 1 && month <= 12;
}

export function isISODate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function isAllowedEntryDate(value: string, today = todayISO()): boolean {
  if (!isISODate(value)) return false;
  if (value < "2020-01-01") return false;
  const [year, month, day] = today.split("-").map(Number);
  const cap = new Date(Date.UTC(year, month - 1, day + 370)).toISOString().slice(0, 10);
  return value <= cap;
}

export function monthRange(month: string): { start: string; end: string; days: number } {
  const [year, monthNumber] = month.split("-").map(Number);
  const days = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const end =
    monthNumber === 12
      ? `${year + 1}-01-01`
      : `${year}-${String(monthNumber + 1).padStart(2, "0")}-01`;
  return { start: `${month}-01`, end, days };
}

export function shiftMonth(month: string, delta: number): string {
  const [year, monthNumber] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year, monthNumber - 1 + delta, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function monthLabel(month: string): string {
  const [year, monthNumber] = month.split("-").map(Number);
  return `${MONTHS[monthNumber - 1]} ${year}`;
}

export function dayHeading(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const weekday = new Intl.DateTimeFormat("en-IN", { weekday: "short", timeZone: "UTC" }).format(date);
  return `${weekday}, ${day} ${MONTHS[month - 1].slice(0, 3)}`;
}

export type MonthStatus = {
  kind: "current" | "past" | "future";
  daysInMonth: number;
  daysElapsed: number;
  daysLeft: number;
};

export function monthStatus(month: string, today = todayISO()): MonthStatus {
  const current = today.slice(0, 7);
  const { days } = monthRange(month);
  if (month > current) {
    return { kind: "future", daysInMonth: days, daysElapsed: 0, daysLeft: days };
  }
  if (month < current) {
    return { kind: "past", daysInMonth: days, daysElapsed: days, daysLeft: 0 };
  }
  const dayOfMonth = Number(today.slice(8, 10));
  return {
    kind: "current",
    daysInMonth: days,
    daysElapsed: dayOfMonth,
    daysLeft: days - dayOfMonth + 1,
  };
}
