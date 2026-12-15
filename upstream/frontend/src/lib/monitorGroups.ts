import type { MonitorWithDailyStatsAndStatusHistory as Site } from "@/types/monitors";

export function splitMonitorName(name: string) {
  const parts = name.split("/").map(part => part.trim()).filter(Boolean);
  const label = parts.pop() || name;
  return { label, group: parts.join(" / ") };
}

export function monitorName(group: string, label: string) {
  return [...group.split("/"), label].map(part => part.trim()).filter(Boolean).join(" / ");
}

export function siteState(site: Site) {
  if (!site.active) return "paused";
  if (site.status === "down" || site.status === "error") return "down";
  return site.status === "up" ? "up" : "pending";
}

export const siteOrders = ["default", "name", "downFirst", "slowFirst", "newest"] as const;
export type SiteOrder = typeof siteOrders[number];

export interface SiteGroup {
  path: string;
  sites: Site[];
}

export function groupSites(sites: Site[], order: SiteOrder, language: string): SiteGroup[] {
  const collator = new Intl.Collator(language, { numeric: true, sensitivity: "base" });
  const groups = new Map<string, Site[]>();
  const labels = new Map<number, string>();
  for (const site of sites) {
    const { label, group } = splitMonitorName(site.name);
    labels.set(site.id, label);
    const items = groups.get(group) || [];
    items.push(site);
    groups.set(group, items);
  }

  const priority = { down: 0, pending: 1, up: 2, paused: 3 };
  const latency = (site: Site) => site.active && site.last_checked ? site.response_time ?? -1 : -1;
  return Array.from(groups, ([path, items]) => {
    items.sort((a, b) => {
      let difference = 0;
      if (order === "default") {
        difference = (a.sort_order || Infinity) - (b.sort_order || Infinity);
      } else if (order === "downFirst") {
        difference = priority[siteState(a)] - priority[siteState(b)];
      } else if (order === "slowFirst") {
        difference = latency(b) - latency(a);
      } else if (order === "newest") {
        difference = b.created_at.localeCompare(a.created_at);
      }
      return difference || collator.compare(labels.get(a.id) || "", labels.get(b.id) || "") || a.id - b.id;
    });
    return { path, sites: items };
  }).sort((a, b) => {
    if (!a.path || !b.path) return Number(!a.path) - Number(!b.path);
    return collator.compare(a.path, b.path);
  });
}
