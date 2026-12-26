import { daysUntil, type Renewal } from "../../../shared/renewal";
export * from "../../../shared/renewal";

export const cycles = [1, 3, 6, 12];

export function matchesRenewal(info: Renewal | null | undefined, filter: string, today: string) {
  if (filter === "unset") return !info?.due;
  if (filter === "auto") return !!info?.auto;
  if (filter === "expired") return !!info?.due && info.due < today;
  if (filter === "soon") return !!info?.due && info.due >= today && daysUntil(info.due, today) <= 30;
  return true;
}

export function renewalSummary(hosts: {renewal?: Renewal | null}[], today: string) {
  const costs = new Map<string, { monthly: number; due: number }>();
  let soon = 0;
  for (const {renewal} of hosts) {
    if (!renewal) continue;
    const { due, currency, amount, months } = renewal;
    if (due && due < today) continue;
    if (matchesRenewal(renewal, "soon", today)) soon++;
    if (amount === null) continue;
    const thisMonth = due?.slice(0, 7) === today.slice(0, 7);
    if (!months && !thisMonth) continue;
    const totals = costs.get(currency) ?? { monthly: 0, due: 0 };
    if (months) totals.monthly += amount / months;
    if (thisMonth) totals.due += amount;
    costs.set(currency, totals);
  }
  return { soon, costs };
}
