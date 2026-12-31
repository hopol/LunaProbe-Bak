import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import type { AgentRules, MonitorRules, ItemNotifications } from "../../../shared/notifications";
import { agentRules, monitorRules } from "../models/notification";
import { db } from "../config";
import { agents, monitors, notificationChannels, notificationSettings } from "../db/schema";
import { reminderSchema } from "../models/renewal";
import { subscriptionRulesSchema } from "../models/subscription";
import type { SubscriptionRules } from "../../../shared/subscriptions";
import { getGlobalSettings, effectiveSettings } from "./notification";

const threshold = z.number().int().min(0).max(100);
const common = z.object({
  enabled: z.boolean(),
  onRecovery: z.boolean(),
  channels: z.array(z.number().int().positive()).refine(ids => new Set(ids).size === ids.length),
});
const monitor = common.extend({ onDown: z.boolean() });
const agent = common.extend({
  reminder: reminderSchema,
  onOffline: z.boolean(),
  onCpuThreshold: z.boolean(),
  cpuThreshold: threshold,
  onMemoryThreshold: z.boolean(),
  memoryThreshold: threshold,
  onDiskThreshold: z.boolean(),
  onTrafficThreshold: z.boolean().default(true),
  diskThreshold: threshold,
});

type Target = "monitor" | "agent";

export async function itemNotifications(userId: number, type: Target, id: number): Promise<ItemNotifications | null> {
  const table = type === "agent" ? agents : monitors;
  const [owner] = await db.select({ id: table.id }).from(table)
    .where(and(eq(table.id, id), eq(table.created_by, userId)));
  if (!owner) return null;

  const c = notificationChannels;
  const [global, specific, channels] = await Promise.all([
    getGlobalSettings(userId),
    effectiveSettings(userId, type, id),
    db.select({ id: c.id, name: c.name, type: c.type, enabled: c.enabled })
      .from(c).where(eq(c.created_by, userId)).orderBy(c.id),
  ]);
  const defaults = type === "agent" ? global.agentSettings : global.monitorSettings;
  const custom = specific?.target_type === type;
  const row = custom ? specific : defaults;
  let rules = type === "agent" ? agentRules(row) : monitorRules(row);
  let mode: ItemNotifications["mode"] = custom ? "custom" : "inherit";
  if (custom && !rules.channels.length) {
    mode = "off";
    rules = type === "agent" ? agentRules(defaults) : monitorRules(defaults);
  }
  const available = new Set(channels.map((channel: { id: number }) => channel.id));
  rules.channels = rules.channels.filter(id => available.has(id));
  return {
    mode, rules, globalEnabled: !!defaults?.enabled,
    channels: channels.map((channel: ItemNotifications["channels"][number]) => ({
      ...channel, enabled: !!channel.enabled,
    })),
  };
}

export async function ownsChannels(userId: number, ids: number[]) {
  if (!ids.length) return true;
  const rows = await db.select({ id: notificationChannels.id }).from(notificationChannels)
    .where(and(eq(notificationChannels.created_by, userId), inArray(notificationChannels.id, ids)));
  return rows.length === ids.length;
}

function replaceRules(userId: number, type: Target | "subscription", id: number, rules?: AgentRules | MonitorRules | SubscriptionRules) {
  const target = id ? type : "global-" + type;
  const remove = db.delete(notificationSettings).where(and(
    eq(notificationSettings.user_id, userId), eq(notificationSettings.target_type, target),
    id ? eq(notificationSettings.target_id, id) : undefined,
  ));
  if (!rules) return [remove];

  const now = new Date().toISOString();
  const host = "onOffline" in rules ? rules : null;
  const insert = db.insert(notificationSettings).values({
    user_id: userId, target_type: target, target_id: id,
    enabled: Number(rules.enabled),
    renewal_reminder: "reminder" in rules ? rules.reminder : null,
    on_down: Number("onDown" in rules && rules.onDown),
    on_recovery: Number("onRecovery" in rules && rules.onRecovery),
    on_offline: Number(!!host?.onOffline),
    on_cpu_threshold: Number(!!host?.onCpuThreshold), cpu_threshold: host?.cpuThreshold,
    on_memory_threshold: Number(!!host?.onMemoryThreshold), memory_threshold: host?.memoryThreshold,
    on_disk_threshold: Number(!!host?.onDiskThreshold), disk_threshold: host?.diskThreshold,
    on_traffic_threshold: Number(!!host?.onTrafficThreshold),
    channels: JSON.stringify(rules.channels), created_at: now, updated_at: now,
  });
  return [remove, insert];
}

export async function itemRuleStatements(userId: number, type: Target, id: number, input: unknown) {
  if (input === undefined) return [];
  const parsed = z.discriminatedUnion("mode", [
    z.object({ mode: z.literal("inherit") }),
    z.object({ mode: z.literal("off") }),
    z.object({ mode: z.literal("custom"), rules: type === "agent" ? agent : monitor }),
  ]).safeParse(input);
  if (!parsed.success) return null;
  const value = parsed.data;
  if (value.mode === "inherit") return replaceRules(userId, type, id);
  if (value.mode === "off") {
    // 启用空规则，阻止状态、资源和到期通知回退至全局。
    return replaceRules(userId, type, id, { enabled: true, onRecovery: false, onDown: false, channels: [] });
  }
  if (!value.rules.channels.length || !await ownsChannels(userId, value.rules.channels)) return null;
  return replaceRules(userId, type, id, { ...value.rules, enabled: true });
}

export async function saveGlobalRules(userId: number, input: unknown) {
  const parsed = z.object({
    monitors: monitor, agents: agent, subscriptions: subscriptionRulesSchema.optional(),
  }).safeParse(input);
  if (!parsed.success) return false;
  const { monitors, agents, subscriptions } = parsed.data;
  const ids = [...new Set([...monitors.channels, ...agents.channels, ...(subscriptions?.channels ?? [])])];
  if (!await ownsChannels(userId, ids)) return false;
  await db.batch([
    ...replaceRules(userId, "monitor", 0, monitors),
    ...replaceRules(userId, "agent", 0, agents),
    ...(subscriptions ? replaceRules(userId, "subscription", 0, subscriptions) : []),
  ]);
  return true;
}
