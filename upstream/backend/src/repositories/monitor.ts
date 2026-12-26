import { Monitor } from "../models";

import { db } from "../config";
import {
  monitors,
  monitorStatusHistory24h,
  monitorDailyStats,
} from "../db/schema";
import { eq, desc, asc, and, inArray, lt, gte, sql, or } from "drizzle-orm";

/**
 * 监控相关的数据库操作
 */

// 旧版创建接口曾将 JSON 字符串再次序列化，编辑接口则只序列化一次。
export function parseMonitorHeaders(value: unknown): Record<string, string> {
  for (let depth = 0; depth < 2 && typeof value === "string"; depth++) {
    try {
      value = JSON.parse(value);
    } catch {
      return {};
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, String(entry)]));
}

// 获取需要检查的监控列表
export async function getMonitorsToCheck() {
  return db.select().from(monitors).where(and(
    eq(monitors.active, 1),
    sql`coalesce(${monitors.is_checking}, 0) = 0`,
    sql`coalesce(${monitors.is_retrying}, 0) = 0`,
    sql`coalesce(unixepoch(${monitors.last_checked}), 0)
      + coalesce(nullif(${monitors.interval}, 0), 60) <= unixepoch('now')`
  )).orderBy(asc(monitors.last_checked));
}

// 获取单个监控详情
export async function getMonitorById(id: number, userId: number, userRole: string) {
  const monitor = await db.select().from(monitors).where(eq(monitors.id, id));

  if (monitor.length === 0) {
    return null;
  }

  // 权限检查：管理员或所有者
  if (userRole !== 'admin' && monitor[0].created_by !== userId) {
    return null;
  }

  return { ...monitor[0], headers: parseMonitorHeaders(monitor[0].headers) };
}

// 仅修改当前用户的排序。若列表已变化或包含其他用户的 ID，整次更新不生效。
export async function updateMonitorOrder(userId: number, ids: number[]) {
  const result = await db.run(sql`WITH ordering AS (
      SELECT value AS id, key + 1 AS position FROM json_each(${JSON.stringify(ids)})
    )
    UPDATE ${monitors} AS m SET sort_order = ordering.position
    FROM ordering WHERE m.id = ordering.id AND m.created_by = ${userId}
      AND (SELECT count(*) FROM monitors WHERE created_by = ${userId}) = ${ids.length}
      AND (SELECT count(*) FROM monitors JOIN ordering USING (id) WHERE created_by = ${userId}) = ${ids.length}`);
  return result.meta.changes === ids.length;
}

// 获取所有监控
export async function getAllMonitors(userId: number) {
  const result = await db
    .select()
    .from(monitors)
    .where(eq(monitors.created_by, userId))
    .orderBy(desc(monitors.created_at));

  return result.map((monitor: Monitor) => ({
    ...monitor, headers: parseMonitorHeaders(monitor.headers),
  }));
}

// 获取单个监控状态历史 24小时内
export async function getMonitorStatusHistoryIn24h(monitorId: number) {
  return await db
    .select()
    .from(monitorStatusHistory24h)
    .where(and(
      eq(monitorStatusHistory24h.monitor_id, monitorId),
      gte(monitorStatusHistory24h.timestamp, new Date(Date.now() - 86400000).toISOString())
    ))
    .orderBy(asc(monitorStatusHistory24h.timestamp));
}

// 概览只需要每个网站最近一次状态变化，不向浏览器发送整天的探测明细。
export async function getRecentMonitorChanges(userId: number) {
  const cutoff = new Date(Date.now() - 86400000).toISOString();
  return db.all(sql`WITH samples AS (
    SELECT h.monitor_id, h.timestamp, h.status, h.id,
      lag(h.status) OVER (PARTITION BY h.monitor_id ORDER BY h.timestamp, h.id) AS previous
    FROM ${monitorStatusHistory24h} AS h
    JOIN ${monitors} AS m ON m.id = h.monitor_id
    WHERE m.created_by = ${userId} AND h.timestamp >= ${cutoff}
  ), changes AS (
    SELECT *, row_number() OVER (PARTITION BY monitor_id ORDER BY timestamp DESC, id DESC) AS n
    FROM samples WHERE status <> previous
  )
  SELECT monitor_id, timestamp, status, previous FROM changes WHERE n = 1 ORDER BY timestamp DESC`);
}

// 获取所有监控状态历史 24小时内
export async function getAllMonitorStatusHistoryIn24h(userId: number) {
  const monitorIds = db.select({ id: monitors.id }).from(monitors).where(eq(monitors.created_by, userId));
  // 计算24小时前的时间戳
  const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  return await db
    .select()
    .from(monitorStatusHistory24h)
    // fix: 使用 inArray 查询多个监控项，并添加24小时时间过滤
    .where(
      and(
        inArray(monitorStatusHistory24h.monitor_id, monitorIds),
        gte(monitorStatusHistory24h.timestamp, twentyFourHoursAgo)
      )
    )
    .orderBy(asc(monitorStatusHistory24h.timestamp));
}

// 用读取时的版本竞争检查权；配置修改或另一轮检查会使旧版本失效。
export async function claimMonitorCheck(monitor: Monitor, manual: boolean) {
  const started = new Date(Math.max(Date.now(), (Date.parse(monitor.updated_at) || 0) + 1)).toISOString();
  const [claimed] = await db.update(monitors)
    .set({ is_checking: 1, updated_at: started })
    .where(and(
      eq(monitors.id, monitor.id),
      eq(monitors.updated_at, monitor.updated_at),
      manual ? undefined : eq(monitors.active, 1),
      sql`coalesce(${monitors.is_checking}, 0) = 0`,
      sql`coalesce(${monitors.is_retrying}, 0) = 0`
    )).returning({ id: monitors.id });
  return claimed ? started : null;
}

function checkOwner(id: number, started: string) {
  return and(eq(monitors.id, id), eq(monitors.updated_at, started), eq(monitors.is_checking, 1));
}

export async function ownsMonitorCheck(id: number, started: string) {
  const [owner] = await db.select({ id: monitors.id }).from(monitors).where(checkOwner(id, started));
  return Boolean(owner);
}

export async function updateCheckFlags(id: number, started: string, retrying: boolean) {
  const [updated] = await db.update(monitors)
    .set({ is_checking: retrying ? 1 : 0, is_retrying: retrying ? 1 : 0 })
    .where(checkOwner(id, started))
    .returning({ id: monitors.id });
  return Boolean(updated);
}

export async function finishMonitorCheck(
  id: number, started: string, status: string, duration: number, code: number | null, error: string | null
) {
  const now = new Date().toISOString();
  const ownsCheck = checkOwner(id, started);
  // D1 batch 是事务。两个语句都验证归属，避免暂停、编辑或删除后写回过时结果。
  const [, updated] = await db.batch([
    db.insert(monitorStatusHistory24h).select(sql`
      SELECT NULL, id, ${status}, ${now}, ${duration}, ${code ?? 0}, ${error}
      FROM ${monitors} WHERE ${ownsCheck}`),
    db.update(monitors).set({
      status, last_checked: now, response_time: duration, last_status_code: code, last_error: error,
      is_checking: 0, is_retrying: 0, updated_at: now,
    }).where(ownsCheck).returning({ id: monitors.id }),
  ]);
  return updated.length > 0;
}

// 创建新监控
export async function createMonitor(
  name: string,
  url: string,
  method: string = "GET",
  interval: number = 60,
  timeout: number = 30,
  expectedStatus: number = 200,
  headers: Record<string, string> = {},
  body: string = "",
  userId: number,
  remark: string = ""
) {
  const now = new Date().toISOString();

  const [newMonitor] = await db
    .insert(monitors)
    .values({
      name: name,
      url: url,
      method: method,
      interval: interval,
      timeout: timeout,
      expected_status: expectedStatus,
      headers: JSON.stringify(headers),
      body: body,
      remark,
      created_by: userId,
      active: 1,
      status: "pending",
      response_time: 0,
      last_checked: null,
      is_retrying: 0,
      created_at: now,
      updated_at: now,
    })
    .returning();

  if (!newMonitor) {
    throw new Error("创建监控失败");
  }

  return { ...newMonitor, headers: parseMonitorHeaders(newMonitor.headers) };
}

// 更新监控配置
export async function updateMonitorConfig(
  id: number,
  // fix: 修正 Monitor 类型的使用
  updates: Partial<Monitor>,
  statements: unknown[] = []
) {

  // 准备更新数据对象
  const updateData: { [key: string]: any } = {
    updated_at: new Date().toISOString(),
  };

  if (updates.name !== undefined) updateData.name = updates.name;
  if (updates.url !== undefined) updateData.url = updates.url;
  if (updates.method !== undefined) updateData.method = updates.method;
  if (updates.interval !== undefined) updateData.interval = updates.interval;
  if (updates.timeout !== undefined) updateData.timeout = updates.timeout;
  if (updates.expected_status !== undefined) updateData.expected_status = updates.expected_status;
  if (updates.headers !== undefined) updateData.headers = JSON.stringify(updates.headers);
  if (updates.body !== undefined) updateData.body = updates.body;
  if (updates.active !== undefined) updateData.active = updates.active ? 1 : 0;
  if (updates.remark !== undefined) updateData.remark = updates.remark;


  // 如果没有要更新的字段，则提前返回
  if (Object.keys(updateData).length <= 1 && !statements.length) { // 只有 updated_at
    return { message: "没有提供要更新的字段" };
  }

  // 执行更新
  const update = db
    .update(monitors)
    .set({ ...updateData, is_retrying: 0, is_checking: 0 })
    .where(eq(monitors.id, id))
    .returning();
  const [updatedMonitor] = statements.length ? (await db.batch([update, ...statements]))[0] : await update;

  if (!updatedMonitor) {
    throw new Error("更新监控失败");
  }

  return { ...updatedMonitor, headers: parseMonitorHeaders(updatedMonitor.headers) };
}

// 删除监控
export async function deleteMonitor(id: number) {
  await db.batch([
    db.delete(monitorStatusHistory24h).where(eq(monitorStatusHistory24h.monitor_id, id)),
    db.delete(monitorDailyStats).where(eq(monitorDailyStats.monitor_id, id)),
    db.delete(monitors).where(eq(monitors.id, id)),
  ]);
}

// 新增：根据用户ID删除监控
export async function deleteMonitorsByUserId(userId: number) {
  const userMonitors = await getAllMonitors(userId);
  // fix: 为参数 'm' 明确添加 Monitor 类型
  const monitorIds = userMonitors.map((m: Monitor) => m.id);

  if (monitorIds.length === 0) {
    return;
  }

  // 批量删除关联的历史数据和每日统计数据
  await db.delete(monitorStatusHistory24h).where(inArray(monitorStatusHistory24h.monitor_id, monitorIds));
  await db.delete(monitorDailyStats).where(inArray(monitorDailyStats.monitor_id, monitorIds));

  // 批量删除监控
  await db.delete(monitors).where(inArray(monitors.id, monitorIds));
}


export async function getMonitorDailyStatsById(id: number) {
  // 查询每日统计数据
  return await db
    .select()
    .from(monitorDailyStats)
    .where(eq(monitorDailyStats.monitor_id, id))
    .orderBy(asc(monitorDailyStats.date));
}

export async function getAllMonitorDailyStats(userId: number) {
  const monitorIds = db.select({ id: monitors.id }).from(monitors).where(eq(monitors.created_by, userId));
  return await db
    .select()
    .from(monitorDailyStats)
    // fix: 使用 inArray 查询多个监控项
    .where(inArray(monitorDailyStats.monitor_id, monitorIds))
    .orderBy(asc(monitorDailyStats.date));
}

// 重置卡住的监控（is_checking=1 且 updated_at 超过10分钟）
export async function resetStuckMonitors() {
  const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();

  await db
    .update(monitors)
    .set({
      is_checking: 0,
      is_retrying: 0,
      updated_at: new Date().toISOString()
    })
    .where(
      and(
        or(eq(monitors.is_checking, 1), eq(monitors.is_retrying, 1)),
        lt(monitors.updated_at, tenMinutesAgo)
      )
    );
}

// 只汇总完整的 UTC 日。即使错过午夜的调度，下轮也可补齐；已汇总的日期不会被残余明细覆盖。
export async function aggregateMonitorHistory(now: Date) {
  const today = now.toISOString().slice(0, 10);
  await db.run(sql`INSERT INTO ${monitorDailyStats}
    (monitor_id, date, total_checks, up_checks, down_checks, avg_response_time,
     min_response_time, max_response_time, availability, created_at)
    SELECT h.monitor_id, substr(h.timestamp, 1, 10), count(*),
      sum(h.status = 'up'), sum(h.status = 'down'),
      coalesce(avg(h.response_time) FILTER (WHERE h.response_time > 0), 0),
      coalesce(min(h.response_time) FILTER (WHERE h.response_time > 0), 0),
      coalesce(max(h.response_time) FILTER (WHERE h.response_time > 0), 0),
      100.0 * sum(h.status = 'up') / count(*), ${now.toISOString()}
    FROM ${monitorStatusHistory24h} AS h
    WHERE h.timestamp < ${today}
    GROUP BY h.monitor_id, substr(h.timestamp, 1, 10)
    HAVING NOT EXISTS (
      SELECT 1 FROM ${monitorDailyStats} AS d
      WHERE d.monitor_id = h.monitor_id AND d.date = substr(h.timestamp, 1, 10)
    )`);

  const cutoff = new Date(now.getTime() - 86400000).toISOString();
  await db.run(sql`DELETE FROM ${monitorStatusHistory24h}
    WHERE timestamp < ${cutoff} AND EXISTS (
      SELECT 1 FROM ${monitorDailyStats} AS d
      WHERE d.monitor_id = monitor_status_history_24h.monitor_id
        AND d.date = substr(monitor_status_history_24h.timestamp, 1, 10)
    )`);
}

