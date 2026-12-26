import { and, eq, lt, sql } from "drizzle-orm";
import { db } from "../config";
import { agents, notificationChannels, notificationSettings, notificationTemplates, renewalDeliveries, subscriptions, subscriptionDeliveries } from "../db/schema";
import { effectiveRuleId } from "./notification";

const hostRule = effectiveRuleId(sql`a.created_by`, "agent", sql`a.id`);

export type ReminderKind = "renewal" | "subscription";

function source(kind: ReminderKind) {
  if (kind === "subscription") {
    const rule = sql`json_extract(a.details, '$.notification')`;
    return {
      deliveries: subscriptionDeliveries,
      key: sql`subscription_id`,
      candidates: sql`
        SELECT a.id, a.name, a.created_by AS owner, a.due, NULL AS location,
          json_set(a.details, '$.due', a.due, '$.auto', a.auto) AS renewal,
          CASE WHEN ${rule} IS NULL THEN s.channels ELSE json_extract(${rule}, '$.channels') END AS destinations,
          CASE WHEN ${rule} IS NULL THEN s.renewal_reminder ELSE json_extract(${rule}, '$.reminder') END AS schedule
        FROM ${subscriptions} a
        LEFT JOIN ${notificationSettings} s ON s.id = (
          SELECT id FROM notification_settings WHERE user_id = a.created_by
            AND target_type = 'global-subscription' ORDER BY id LIMIT 1
        )
        WHERE a.enabled = 1 AND COALESCE(json_extract(${rule}, '$.enabled'), s.enabled) = 1
      `,
    };
  }
  return {
    deliveries: renewalDeliveries,
    key: sql`agent_id`,
    candidates: sql`
      SELECT a.id, a.name, a.created_by AS owner, a.renewal, COALESCE(a.geo_override, a.geo_auto) AS location,
        json_extract(a.renewal, '$.due') AS due, s.channels AS destinations, s.renewal_reminder AS schedule
      FROM ${agents} a
      JOIN ${notificationSettings} s ON s.id = ${hostRule}
      WHERE a.renewal IS NOT NULL AND s.enabled = 1
    `,
  };
}

export interface ReminderCandidate {
  id: number;
  owner: number;
  channel: number;
  name: string;
  renewal: string;
  location: string | null;
  language: string;
  is_custom: number | null;
  template: string | null;
  subject: string | null;
}

// 实时读取主机通知的总开关和默认渠道，避免更换通知渠道后仍向原渠道发送。
export async function pendingRenewals(
  day: string, time: string, retryBefore: string, kind: ReminderKind = "renewal"
): Promise<ReminderCandidate[]> {
  const { candidates, deliveries, key } = source(kind);
  return db.all(sql`
    WITH candidates AS (${candidates})
    SELECT c.*, json_extract(c.schedule, '$.language') AS language,
      n.id AS channel, t.is_custom, t.content AS template, t.subject FROM candidates c
    LEFT JOIN ${notificationTemplates} t ON t.id = (
      SELECT id FROM ${notificationTemplates}
      WHERE created_by = c.owner AND type = ${kind} ORDER BY is_default DESC, id LIMIT 1
    )
    JOIN ${notificationChannels} n ON n.created_by = c.owner AND n.enabled = 1
      AND n.id IN (SELECT value FROM json_each(CASE WHEN json_valid(c.destinations) THEN c.destinations ELSE '[]' END))
    LEFT JOIN ${deliveries} d ON d.day = ${day} AND d.${key} = c.id
      AND d.due = c.due AND d.channel_id = n.id
    WHERE c.due IS NOT NULL AND json_extract(c.schedule, '$.enabled') = 1 AND json_extract(c.schedule, '$.time') <= ${time}
      AND (NOT json_extract(c.renewal, '$.auto') OR json_extract(c.schedule, '$.includeAuto'))
      AND ((c.due < ${day} AND json_extract(c.schedule, '$.overdue'))
        OR julianday(c.due) - julianday(${day}) IN (SELECT value FROM json_each(c.schedule, '$.days')))
      AND (d.${key} IS NULL OR (d.state != 'sent' AND d.attempts < 3 AND d.updated_at <= ${retryBefore}))
    ORDER BY n.id, c.due, c.id LIMIT 100
  `);
}

export interface ReminderItem {
  id: number;
  due: string;
  line: string;
  values: Record<string, string>;
}

// 同一项目、到期日、日期、渠道只允许一个 Worker 领取，领取时重新核对归属、开关和渠道。
export async function claimRenewals(
  items: ReminderItem[], channel: number, owner: number, day: string, now: string, retryBefore: string,
  kind: ReminderKind = "renewal",
) {
  const { candidates, deliveries, key } = source(kind);
  const ids: { target: number }[] = await db.all(sql`
    INSERT INTO ${deliveries} (day, ${key}, channel_id, due, state, attempts, created_at, updated_at)
    SELECT ${day}, a.id, ${channel}, a.due, 'pending', 1, ${now}, ${now}
    FROM json_each(${JSON.stringify(items.map(({ id, due }) => ({ id, due })))}) i
    JOIN (${candidates}) a ON a.id = json_extract(i.value, '$.id')
    WHERE a.owner = ${owner} AND a.due = json_extract(i.value, '$.due')
      AND json_extract(a.schedule, '$.enabled') = 1
      AND ${channel} IN (SELECT value FROM json_each(a.destinations))
    ON CONFLICT(day, ${key}, channel_id, due) DO UPDATE SET
      attempts = attempts + 1, state = 'pending', updated_at = excluded.updated_at
    WHERE state != 'sent' AND attempts < 3 AND updated_at <= ${retryBefore}
    RETURNING ${key} AS target
  `);
  return items.filter(item => ids.some(row => row.target === item.id));
}

export async function finishRenewals(
  items: ReminderItem[], channel: number, day: string, now: string, sent: boolean, kind: ReminderKind = "renewal",
) {
  const { deliveries, key } = source(kind);
  await db.update(deliveries).set({ state: sent ? "sent" : "failed" })
    .where(and(eq(deliveries.day, day), eq(deliveries.channel_id, channel), eq(deliveries.updated_at, now),
      sql`${key} IN (SELECT value FROM json_each(${JSON.stringify(items.map(item => item.id))}))`));
}

export async function cleanRenewals(day: string) {
  await db.batch([
    db.delete(renewalDeliveries).where(lt(renewalDeliveries.day, day)),
    db.delete(subscriptionDeliveries).where(lt(subscriptionDeliveries.day, day)),
  ]);
}
