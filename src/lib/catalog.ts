export const CHANNELS = [
  { id: "phonepe", label: "PhonePe", mark: "Pe", color: "#5f259f", featured: true },
  { id: "gpay", label: "Google Pay", mark: "G", color: "#1a73e8", featured: true },
  { id: "cred", label: "CRED", mark: "Cr", color: "#141414", featured: true },
  { id: "amazonpay", label: "Amazon Pay", mark: "Ap", color: "#232f3e", featured: true },
  { id: "upi", label: "Other UPI", mark: "U", color: "#3b5bdb", featured: false },
  { id: "bank", label: "Bank", mark: "Bk", color: "#0e6b62", featured: false },
  { id: "cash", label: "Cash", mark: "₹", color: "#8a5a12", featured: false },
  { id: "other", label: "Other", mark: "•", color: "#6a6258", featured: false },
] as const;

export const CATEGORIES = [
  { id: "food", label: "Food", kinds: ["debit"] },
  { id: "groceries", label: "Groceries", kinds: ["debit"] },
  { id: "transport", label: "Transport", kinds: ["debit"] },
  { id: "fuel", label: "Fuel", kinds: ["debit"] },
  { id: "bills", label: "Bills", kinds: ["debit"] },
  { id: "rent", label: "Rent", kinds: ["debit"] },
  { id: "shopping", label: "Shopping", kinds: ["debit"] },
  { id: "entertainment", label: "Entertainment", kinds: ["debit"] },
  { id: "health", label: "Health", kinds: ["debit"] },
  { id: "education", label: "Education", kinds: ["debit"] },
  { id: "transfer", label: "Transfer", kinds: ["debit"] },
  { id: "subscriptions", label: "Subscriptions", kinds: ["debit"] },
  { id: "salary", label: "Salary", kinds: ["credit"] },
  { id: "refund", label: "Refund", kinds: ["credit"] },
  { id: "other", label: "Other", kinds: ["debit", "credit"] },
] as const;

export type ChannelId = (typeof CHANNELS)[number]["id"];
export type CategoryId = (typeof CATEGORIES)[number]["id"];
export type EntryKind = "credit" | "debit";

export function isChannelId(value: string): value is ChannelId {
  return CHANNELS.some((channel) => channel.id === value);
}

export function isCategoryId(value: string): value is CategoryId {
  return CATEGORIES.some((category) => category.id === value);
}

export function channelById(id: string) {
  return CHANNELS.find((channel) => channel.id === id) ?? CHANNELS[CHANNELS.length - 1];
}

export function categoryById(id: string) {
  return CATEGORIES.find((category) => category.id === id) ?? CATEGORIES[CATEGORIES.length - 1];
}

export function channelFromLabel(value: string): ChannelId | null {
  const key = value.trim().toLowerCase();
  if (!key) return null;
  return CHANNELS.find((channel) => channel.id === key || channel.label.toLowerCase() === key)?.id ?? null;
}

export function categoryFromLabel(value: string): CategoryId | null {
  const key = value.trim().toLowerCase();
  if (!key) return null;
  return CATEGORIES.find((category) => category.id === key || category.label.toLowerCase() === key)?.id ?? null;
}

export function categoryFits(category: CategoryId, kind: EntryKind): boolean {
  return (categoryById(category).kinds as readonly EntryKind[]).includes(kind);
}

export function categoriesFor(kind: EntryKind) {
  return CATEGORIES.filter((category) => (category.kinds as readonly EntryKind[]).includes(kind));
}
