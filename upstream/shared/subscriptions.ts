import { daysUntil, defaultReminder, extendDate, type ReminderRule } from "./renewal";

export interface SubscriptionRules {
  enabled: boolean;
  channels: number[];
  reminder: ReminderRule;
}

export const defaultSubscriptionRules: SubscriptionRules = {
  enabled: false,
  channels: [],
  reminder: { ...defaultReminder, enabled: true, includeAuto: true },
};

export const subscriptionTemplate = {
  name: "订阅到期提醒",
  type: "subscription",
  subject: "${event} · ${summary}",
  content: "${name} · ${remaining}\n到期日期：${due}\n${context}\n${billing}\n续订方式：${auto}",
};

export interface SubscriptionDetails {
  category: string;
  provider: string;
  notes: string;
  start: string | null;
  amount: number | null;
  currency: string;
  mode: "cycle" | "reset";
  period: number;
  unit: "day" | "month" | "year";
  lunar: boolean;
  // null 跟随全局；独立配置可以单独关闭。
  notification: SubscriptionRules | null;
}

export interface SubscriptionInput {
  name: string;
  due: string;
  enabled: boolean;
  auto: boolean;
  details: SubscriptionDetails;
}

export interface Subscription extends SubscriptionInput {
  id: number;
  anchor: number;
  revision: number;
}

export interface SubscriptionPayment {
  id: number;
  subscriptionId: number;
  date: string;
  due: string;
  amount: number;
  currency: string;
  automatic: boolean;
}

export function nextSubscriptionDue(item: Subscription, today: string, automatic = false) {
  const { mode, period, unit } = item.details;
  const reset = mode === "reset" && !automatic;
  const base = reset ? today : item.due;
  if (unit === "day") {
    const count = Math.max(1, Math.ceil(daysUntil(today, base) / period));
    return new Date(Date.parse(base) + count * period * 86400000).toISOString().slice(0, 10);
  }
  const months = period * (unit === "year" ? 12 : 1);
  const anchor = reset ? Number(base.slice(-2)) : item.anchor;
  // 保留原始扣款日，避免 1 月 31 日经 2 月后永久变成 28 日。
  const advance = (count: number) => {
    const first = extendDate(base.slice(0, 8) + "01", count * months);
    const end = new Date(first);
    end.setUTCMonth(end.getUTCMonth() + 1, 0);
    return first.slice(0, 8) + String(Math.min(anchor, end.getUTCDate())).padStart(2, "0");
  };
  const distance = (Number(today.slice(0, 4)) - Number(base.slice(0, 4))) * 12
    + Number(today.slice(5, 7)) - Number(base.slice(5, 7));
  const count = Math.max(1, Math.ceil(distance / months));
  const next = advance(count);
  return next < today ? advance(count + 1) : next;
}

export function lunarDate(date: string) {
  try {
    return new Intl.DateTimeFormat("zh-CN-u-ca-chinese", {
      month: "long", day: "numeric", timeZone: "UTC",
    }).format(new Date(date));
  } catch {
    return "";
  }
}
