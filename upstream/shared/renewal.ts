export interface ReminderSchedule {
  days: number[];
  time: string;
  overdue: boolean;
  includeAuto: boolean;
}

export interface ReminderRule extends ReminderSchedule {
  enabled: boolean;
  language: "zh" | "en";
}

export interface Renewal {
  due: string | null;
  provider: string;
  amount: number | null;
  currency: string;
  months: number | null;
  auto: boolean;
}

export const reminderTemplate = {
  name: "主机到期提醒",
  type: "renewal",
  subject: "${event} · ${summary}",
  content: "${name} · ${remaining}\n到期日期：${due}\n${context}\n${billing}\n续费方式：${auto}",
};

export const defaultReminder: ReminderRule = {
  enabled: false, language: "zh",
  days: [7, 3, 1, 0], time: "09:00", overdue: false, includeAuto: false,
};

export const currencies = ["USD", "CNY", "EUR", "HKD", "GBP", "JPY", "SGD", "CAD", "AUD", "TWD", "INR", "KRW", "RUB", "TRY", "BRL"] as const;

// A due date is a calendar day in UTC+8, independent of the viewer's browser zone.
export function billingClock(now = Date.now()) {
  const local = new Date(now + 8 * 3600000).toISOString();
  return { today: local.slice(0, 10), time: local.slice(11, 16) };
}

export function daysUntil(due: string, today: string) {
  return (Date.parse(due) - Date.parse(today)) / 86400000;
}

export function extendDate(date: string, months: number) {
  const target = new Date(date);
  const day = target.getUTCDate();
  target.setUTCMonth(target.getUTCMonth() + months, 1);
  const end = new Date(target);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  target.setUTCDate(Math.min(day, end.getUTCDate()));
  return target.toISOString().slice(0, 10);
}
