import { Monitor } from "../models";
import * as repositories from "../repositories";
import { getHourlySamples } from "../repositories/dashboard";

export async function getDashboardData(userId: number, hourly = false) {
  const [monitors, agents] = await Promise.all([
    repositories.getAllMonitors(userId),
    repositories.getAllAgents(userId),
  ]);

  if (monitors && monitors.length > 0) {
    monitors.forEach((monitor: Monitor) => {
      if (typeof monitor.headers === "string") {
        try {
          monitor.headers = JSON.parse(monitor.headers);
        } catch (e) {
          monitor.headers = {};
        }
      }
    });
  }
  if (!hourly) return { monitors, agents };
  const history = await getDashboardHistory(userId, agents).catch(error => {
    console.error("读取概览小时统计失败", error);
    return undefined;
  });
  return { monitors, agents, history };
}

interface Series {
  hours: (number | null)[];
  rate: number | null;
}

const hourMs = 3600000;

export async function getDashboardHistory(
  userId: number,
  agents: { id: number; created_at: string; keepalive: string | null }[],
  now = Date.now()
) {
  const end = Math.floor(now / 1000) * 1000;
  const start = end - 24 * hourMs;
  const { checks, reports } = await getHourlySamples(userId, start, end);
  const sites: Record<number, Series> = {};
  const hosts: Record<number, Series> = {};
  const totals = new Map<number, { successes: number; total: number }>();
  for (const { id, hour, successes, total } of checks) {
    const series = sites[id] ??= { hours: Array(24).fill(null), rate: null };
    series.hours[hour] = successes / total;
    // 按探测次数加权，避免把仅有一次检查的时段当成完整一小时。
    const counts = totals.get(id) ?? { successes: 0, total: 0 };
    counts.successes += successes;
    counts.total += total;
    totals.set(id, counts);
    series.rate = counts.successes / counts.total;
  }

  const samples = new Map<number, number[]>();
  for (const { id, hour, total } of reports) {
    const counts = samples.get(id) ?? Array(24).fill(0);
    counts[hour] = total;
    samples.set(id, counts);
  }
  for (const agent of agents) {
    const counts = samples.get(agent.id);
    const interval = Number(agent.keepalive) * 1000;
    if (!counts || !Number.isFinite(interval) || interval <= 0) continue;
    // 上报次数只能估算覆盖率。创建前不计入分母，额外上报不抵消其他小时的缺口。
    const first = Math.max(start, Date.parse(agent.created_at) || start);
    let covered = 0;
    const hours = counts.map((count, index) => {
      const duration = Math.min(hourMs, start + (index + 1) * hourMs - first);
      if (duration <= 0) return null;
      const received = Math.min(duration, count * interval);
      covered += received;
      return received / duration;
    });
    hosts[agent.id] = { hours, rate: end > first ? covered / (end - first) : null };
  }
  return { start, sites, hosts };
}
