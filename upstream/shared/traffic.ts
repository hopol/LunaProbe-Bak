export const trafficModes = ["sum", "upload", "download", "max"] as const;
export type TrafficMode = typeof trafficModes[number];

export interface TrafficPlan {
  quota: number | null;
  resetDay: number;
  mode: TrafficMode;
  interfaces: string[];
}

export interface TrafficPeriod {
  start: string;
  end: string;
  upload: number;
  download: number;
  used: number;
  mode: TrafficMode;
  quota: number | null;
}

export interface TrafficTotals {
  upload: number;
  download: number;
}

export interface TrafficSummary {
  plan: TrafficPlan;
  current: TrafficPeriod;
  total: TrafficTotals | null;
  history?: TrafficPeriod[];
  interfaces?: string[];
}

export const defaultPlan: TrafficPlan = { quota: null, resetDay: 1, mode: "sum", interfaces: [] };
export const trafficLevels = [80, 90, 100] as const;
export const GB = 1_000_000_000;

export function includesInterface(name: string, selected: string[]) {
  return selected.length ? selected.includes(name) : !/^(lo\d*$|loopback)/i.test(name);
}

// 总流量取网卡原始计数，不参与月度校准、配额或单向计费。
export function networkTotals(counters: unknown, selected: string[] = []): TrafficTotals | null {
  if (!Array.isArray(counters)) return null;
  const seen = new Set<string>();
  let upload = 0;
  let download = 0;
  for (const counter of counters) {
    const name = counter?.interface;
    if (!name || typeof name !== "string" || seen.has(name) || !includesInterface(name, selected)) continue;
    if (!Number.isSafeInteger(counter.bytes_sent) || counter.bytes_sent < 0 ||
        !Number.isSafeInteger(counter.bytes_recv) || counter.bytes_recv < 0) continue;
    seen.add(name);
    upload += counter.bytes_sent;
    download += counter.bytes_recv;
  }
  return seen.size ? { upload, download } : null;
}

export function formatTraffic(bytes: number) {
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  let amount = bytes;
  let unit = 0;
  while (amount >= 1000 && unit < units.length - 1) {
    amount /= 1000;
    unit++;
  }
  return Number(amount.toFixed(2)) + " " + units[unit];
}

export function billedBytes(upload: number, download: number, mode: TrafficMode) {
  switch (mode) {
    case "upload": return upload;
    case "download": return download;
    case "sum": return upload + download;
    case "max": return Math.max(upload, download);
  }
}
