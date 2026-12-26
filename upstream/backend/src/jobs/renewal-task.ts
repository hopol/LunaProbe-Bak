import { reminderBody, reminderMessage, reminderValues, type MessageTemplate } from "../../../shared/notificationTemplates";
import { lunarDate, subscriptionTemplate, type SubscriptionDetails } from "../../../shared/subscriptions";
import { advanceSubscriptions } from "../repositories/subscriptions";
import { billingClock, daysUntil, reminderTemplate, type Renewal } from "../../../shared/renewal";
import {
  claimRenewals, cleanRenewals, finishRenewals, pendingRenewals,
  type ReminderCandidate, type ReminderItem, type ReminderKind,
} from "../repositories/renewal";
import { getNotificationChannelById, sendNotificationByChannel } from "../services/NotificationService";

function formatReminder(row: ReminderCandidate, day: string, template: MessageTemplate): ReminderItem {
  const renewal: Renewal & Partial<SubscriptionDetails> = JSON.parse(row.renewal);
  const location = row.location ? JSON.parse(row.location) : null;
  const due = renewal.due!;
  const days = daysUntil(due, day);
  const en = row.language === "en";
  const relative = en
    ? (days < 0 ? `${-days}d overdue` : days ? `${days}d left` : "Due today")
    : (days < 0 ? `已过期 ${-days} 天` : days ? `剩余 ${days} 天` : "今天到期");
  const values: Record<string, string> = {
    name: row.name,
    region: [location?.country, location?.city].filter(Boolean).join(" · "),
    provider: renewal.provider,
    category: renewal.category || "",
    due: renewal.lunar ? [due, lunarDate(due)].filter(Boolean).join(" · ") : due,
    remaining: relative,
    price: renewal.amount === null ? "" : renewal.amount + " " + renewal.currency,
    cycle: renewal.months ? renewal.months + (en ? " mo" : " 个月") : "",
    auto: renewal.auto ? (en ? "Auto-renew" : "自动续费") : (en ? "Manual" : "手动续费"),
  };
  if (renewal.unit) {
    const unit = en ? { day: "d", month: "mo", year: "yr" } : { day: "天", month: "个月", year: "年" };
    values.cycle = renewal.period + " " + unit[renewal.unit];
    values.region = values.category;
    if (renewal.auto) values.auto = en ? "Auto-extend" : "自动顺延";
    else if (renewal.mode === "reset") values.auto = en ? "Reset" : "到期重置";
  }
  const data = reminderValues(values, en);
  const line = reminderBody(template, data, en);
  return { id: row.id, due, line: line.slice(0, 900), values: data };
}

export async function checkRenewals(now = Date.now()) {
  const { today, time } = billingClock(now);
  if (time === "00:00") await cleanRenewals(today);
  await Promise.all([
    dispatch("renewal", now),
    advanceSubscriptions(today).then(() => dispatch("subscription", now)),
  ]);
}

async function dispatch(kind: ReminderKind, now: number) {
  const { today, time } = billingClock(now);
  const timestamp = new Date(now).toISOString();
  const retryBefore = new Date(now - 300000).toISOString();
  const rows = await pendingRenewals(today, time, retryBefore, kind);
  const groups = new Map<string, ReminderCandidate[]>();
  for (const row of rows) {
    const key = row.channel + ":" + row.language;
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }

  // 限制每轮子请求；尚未领取的消息在下一轮继续发送。
  let budget = 8;
  for (const group of groups.values()) {
    const id = group[0].channel;
    if (!budget) break;
    const owner = group[0].owner;
    const channel = await getNotificationChannelById(id, owner);
    if (!channel?.enabled) continue;
    const defaults = kind === "subscription" ? subscriptionTemplate : reminderTemplate;
    const template = group[0].is_custom ? {
      ...defaults,
      isCustom: true,
      subject: group[0].subject ?? defaults.subject,
      content: group[0].template ?? defaults.content,
    } : defaults;
    const items = group.map(row => formatReminder(row, today, template));
    while (items.length && budget > 0) {
      const batch: ReminderItem[] = [];
      let bytes = 0;
      while (items.length) {
        const length = new TextEncoder().encode(items[0].line).length + 2;
        if (bytes + length > 3400 && batch.length) break;
        bytes += length;
        batch.push(items.shift()!);
      }
      budget--;
      const claimed = await claimRenewals(batch, id, owner, today, timestamp, retryBefore, kind);
      if (!claimed.length) continue;
      const message = reminderMessage(template, claimed, group[0].language === "en", claimed[0].due < today);
      const result = await sendNotificationByChannel(channel, message.subject, message.content, message.tone);
      await finishRenewals(claimed, id, today, timestamp, result.success, kind);
    }
  }
}
