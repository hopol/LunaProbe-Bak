import { z } from "zod";
import { billingClock } from "../../../shared/renewal";
import {
  billedBytes, defaultPlan, includesInterface, networkTotals, trafficModes, trafficLevels,
  type TrafficPeriod, type TrafficPlan, type TrafficSummary,
} from "../../../shared/traffic";
import { dueDate } from "./renewal";

const bytes = z.number().int().nonnegative().safe();
const nic = z.string().min(1).max(160);
const planSchema = z.object({
  quota: bytes.min(1).nullable(),
  resetDay: z.number().int().min(1).max(31),
  mode: z.enum(trafficModes),
  interfaces: z.array(nic).max(128).refine(names => new Set(names).size === names.length),
}).strict();
export const trafficEdit = z.object({ plan: planSchema, used: bytes.optional() }).strict();

const counter = z.object({ interface: nic, bytes_sent: bytes, bytes_recv: bytes });
const period = z.object({
  start: dueDate, end: dueDate, upload: bytes, download: bytes, used: bytes,
  mode: z.enum(trafficModes), quota: bytes.min(1).nullable(),
});
export const trafficSchema = z.object({
  plan: planSchema, current: period, history: z.array(period).max(12),
  counters: z.array(counter), sampled: bytes, received: bytes,
  notified: z.union([z.literal(0), z.literal(80), z.literal(90), z.literal(100)]),
  retry: z.object({ level: z.number(), after: bytes }).optional(),
  revision: z.string().uuid(),
});
export type TrafficMeter = z.infer<typeof trafficSchema>;
type Counter = z.infer<typeof counter>;

function resetDate(today: string, day: number, offset: number) {
  const date = new Date(today);
  date.setUTCMonth(date.getUTCMonth() + offset + 1, 0);
  date.setUTCDate(Math.min(day, date.getUTCDate()));
  return date.toISOString().slice(0, 10);
}

function emptyPeriod(plan: TrafficPlan, today: string): TrafficPeriod {
  const offset = today < resetDate(today, plan.resetDay, 0) ? -1 : 0;
  return {
    start: resetDate(today, plan.resetDay, offset),
    end: resetDate(today, plan.resetDay, offset + 1),
    upload: 0, download: 0, used: 0, mode: plan.mode, quota: plan.quota,
  };
}

function advance(meter: TrafficMeter, today: string) {
  if (today < meter.current.end) return meter;
  return {
    ...meter, current: emptyPeriod(meter.plan, today), notified: 0 as const, retry: undefined,
    history: [meter.current, ...meter.history].slice(0, 12),
  };
}

function initial(plan: TrafficPlan, today: string): TrafficMeter {
  return {
    plan, current: emptyPeriod(plan, today), counters: [], history: [],
    sampled: 0, received: 0, notified: 0, revision: crypto.randomUUID(),
  };
}

// 离线主机也按当前日期显示新周期，无需定时扫描或在读请求中写库。
export function trafficSummary(state: TrafficMeter | null, detail = false, now = Date.now()): TrafficSummary | null {
  if (!state) return null;
  const { plan, current, history, counters } = advance(state, billingClock(now).today);
  const total = networkTotals(counters, plan.interfaces);
  if (!detail) return { plan, current, total };
  return { plan, current, total, history, interfaces: counters.map(item => item.interface) };
}

export function configureTraffic(state: TrafficMeter | null, edit: z.infer<typeof trafficEdit>, now = Date.now()) {
  const today = billingClock(now).today;
  const { plan, used } = edit;
  const meter = state ? advance(state, today) : initial(plan, today);
  const current = { ...meter.current, mode: plan.mode, quota: plan.quota };
  // 改重置日只调整下次结算日，避免重算、重复抵扣或丢失已经累计的用量。
  if (meter.plan.resetDay !== plan.resetDay) current.end = emptyPeriod(plan, today).end;
  if (plan.mode !== meter.plan.mode) current.used = billedBytes(current.upload, current.download, plan.mode);
  if (used !== undefined) current.used = used;
  // 跨期离线时校准后，不再把上个账期的网卡增量叠加到校准值上。
  const counters = state && state.current.start !== current.start ? [] : meter.counters;
  return { ...meter, plan, current, counters, revision: crypto.randomUUID() };
}

function readCounters(network: unknown) {
  const result = new Map<string, Counter>();
  if (!Array.isArray(network)) return result;
  for (const item of network) {
    const parsed = counter.safeParse(item);
    if (parsed.success) result.set(parsed.data.interface, parsed.data);
  }
  return result;
}

function addUsage(period: TrafficPeriod, upload: number, download: number): TrafficPeriod {
  const previous = billedBytes(period.upload, period.download, period.mode);
  const next = billedBytes(period.upload + upload, period.download + download, period.mode);
  return {
    ...period, upload: period.upload + upload, download: period.download + download,
    used: period.used + (next - previous),
  };
}

export interface TrafficSample {
  timestamp?: string;
  network?: unknown;
}

// Agent 时间只用于识别乱序、重放的采样；结算边界以服务端收到上报的时间为准。
export function recordTraffic(state: TrafficMeter | null, samples: TrafficSample[], now = Date.now()) {
  const today = billingClock(now).today;
  let meter = state ?? initial(defaultPlan, today);
  let changed = false;
  for (const sample of samples) {
    const timestamp = sample?.timestamp ? Date.parse(sample.timestamp) : NaN;
    const sampled = Number.isFinite(timestamp) && timestamp <= now + 300000 ? timestamp : now;
    if (sampled < meter.sampled || (sampled === meter.sampled && Number.isFinite(timestamp))) continue;
    const counters = readCounters(sample?.network);
    if (!counters.size) continue;
    const previous = new Map(meter.counters.map(item => [item.interface, item]));
    let upload = 0;
    let download = 0;
    for (const [name, item] of counters) {
      if (!includesInterface(name, meter.plan.interfaces)) continue;
      const last = previous.get(name);
      if (!last) continue;
      // 首次出现的网卡只建立基线；计数器归零后从新的读数继续累计。
      upload += item.bytes_sent >= last.bytes_sent ? item.bytes_sent - last.bytes_sent : item.bytes_sent;
      download += item.bytes_recv >= last.bytes_recv ? item.bytes_recv - last.bytes_recv : item.bytes_recv;
    }

    if (today >= meter.current.end) {
      const boundary = Date.parse(meter.current.end + "T00:00:00+08:00");
      // 相邻账期按时长拆分，跳过多个账期时重新建立基线，避免把整段离线流量算进本月。
      if (meter.current.end === emptyPeriod(meter.plan, today).start && now > meter.received) {
        const ratio = Math.max(0, (boundary - meter.received) / (now - meter.received));
        const oldUpload = Math.round(upload * ratio);
        const oldDownload = Math.round(download * ratio);
        meter = { ...meter, current: addUsage(meter.current, oldUpload, oldDownload) };
        upload -= oldUpload;
        download -= oldDownload;
      } else {
        upload = 0;
        download = 0;
      }
      meter = advance(meter, today);
    }
    const current = addUsage(meter.current, upload, download);
    if (![current.used, current.upload, current.download].every(Number.isSafeInteger)) continue;
    meter = {
      ...meter, sampled, received: now, counters: [...counters.values()],
      current,
    };
    changed = true;
  }
  if (!changed) return null;
  meter.revision = crypto.randomUUID();
  return meter;
}

export function trafficLevel(period: TrafficPeriod) {
  const { used, quota } = period;
  if (!quota) return 0;
  return trafficLevels.filter(level => used >= quota * level / 100).at(-1) ?? 0;
}
