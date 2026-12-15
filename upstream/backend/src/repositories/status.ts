import { StatusPageConfig, Agent, Bindings } from "../models";
import { db } from "../config";
import {
  monitors, monitorDailyStats, monitorStatusHistory24h,
  statusPageConfig,
  statusPageMonitors,
  statusPageAgents,
} from "../db/schema";
import { eq, desc, asc, and, count, sql, inArray, gte } from "drizzle-orm";

/**
 * 状态页相关的数据库操作
 */

// 获取所有状态页配置
export async function getAllStatusPageConfigs() {
  return await db.select().from(statusPageConfig);
}

// 新增：根据用户ID获取状态页配置
export async function getStatusPageConfigByUserId(userId: number) {
  const config = await db
    .select()
    .from(statusPageConfig)
    .where(eq(statusPageConfig.user_id, userId))
    .limit(1);
  return config[0];
}

// 获取配置的监控项
export async function getConfigMonitors(configId: number) {
  return await db
    .select()
    .from(statusPageMonitors)
    .where(eq(statusPageMonitors.config_id, configId));
}

// 获取配置的客户端
export async function getConfigAgents(configId: number) {
  return await db
    .select()
    .from(statusPageAgents)
    .where(eq(statusPageAgents.config_id, configId));
}

// 获取状态页配置
export async function getStatusPageConfigById(id: number) {
  const config = await db
    .select()
    .from(statusPageConfig)
    .where(eq(statusPageConfig.id, id));
  return config[0];
}

// 更新状态页配置
export async function updateStatusPageConfig(
  id: number,
  title: string,
  description: string,
  logoUrl: string,
  customCss: string
) {
  return await db
    .update(statusPageConfig)
    .set({
      title: title,
      description: description,
      logo_url: logoUrl,
      custom_css: customCss,
    })
    .where(eq(statusPageConfig.id, id));
}

// 创建状态页配置
export async function createStatusPageConfig(
  userId: number,
  title: string,
  description: string,
  logoUrl: string,
  customCss: string
) {
  const result = await db
    .insert(statusPageConfig)
    .values({
      user_id: userId,
      title: title,
      description: description,
      logo_url: logoUrl,
      custom_css: customCss,
    })
    .returning({ id: statusPageConfig.id }); // D1/SQLite 需要这样获取ID

  if (!result || result.length === 0) {
    throw new Error("创建状态页配置失败");
  }

  // 获取新插入的ID
  return result[0].id;
}

// 清除配置的监控项关联
export async function clearConfigMonitorLinks(configId: number) {
  return await db
    .delete(statusPageMonitors)
    .where(eq(statusPageMonitors.config_id, configId));
}

// 清除配置的客户端关联
export async function clearConfigAgentLinks(configId: number) {
  return await db
    .delete(statusPageAgents)
    .where(eq(statusPageAgents.config_id, configId));
}

// 添加监控项到配置
export async function addMonitorToConfig(configId: number, monitorId: number) {
  return await db.insert(statusPageMonitors).values({
    config_id: configId,
    monitor_id: monitorId,
  });
}

// 添加客户端到配置
export async function addAgentToConfig(configId: number, agentId: number) {
  return await db.insert(statusPageAgents).values({
    config_id: configId,
    agent_id: agentId,
  });
}

// 获取选中的监控项IDs
export async function getSelectedMonitors(configId: number) {
  return await db
    .select({ monitor_id: statusPageMonitors.monitor_id })
    .from(statusPageMonitors)
    .where(eq(statusPageMonitors.config_id, configId));
}

// 获取选中的客户端IDs
export async function getSelectedAgents(configId: number) {
  return await db
    .select({ agent_id: statusPageAgents.agent_id })
    .from(statusPageAgents)
    .where(eq(statusPageAgents.config_id, configId));
}

// 新增：根据用户ID删除状态页配置
export async function deleteStatusPageConfigByUserId(userId: number) {
  await db.delete(statusPageConfig).where(eq(statusPageConfig.user_id, userId));
}

// 公开接口只查询卡片所需字段，避免返回 URL、请求头、请求体、备注或异常原文。
export async function getPublicMonitors(configId: number, userId: number) {
  const ids = db.select({ id: monitors.id }).from(monitors)
    .innerJoin(statusPageMonitors, eq(statusPageMonitors.monitor_id, monitors.id))
    .where(and(eq(statusPageMonitors.config_id, configId), eq(monitors.created_by, userId)));
  const history = monitorStatusHistory24h;
  const cutoff = new Date(Date.now() - 86400000).toISOString();
  const [sites, stats, samples] = await db.batch([
    db.select({
      id: monitors.id, name: monitors.name, active: monitors.active, status: monitors.status,
      is_checking: monitors.is_checking, is_retrying: monitors.is_retrying,
      last_status_code: monitors.last_status_code,
    }).from(monitors).where(inArray(monitors.id, ids))
      .orderBy(asc(sql`nullif(${monitors.sort_order}, 0) IS NULL`), asc(monitors.sort_order), asc(monitors.name)),
    db.select().from(monitorDailyStats).where(inArray(monitorDailyStats.monitor_id, ids))
      .orderBy(asc(monitorDailyStats.date)),
    db.select({
      monitor_id: history.monitor_id, status: history.status, timestamp: history.timestamp,
      response_time: history.response_time,
    }).from(history).where(and(inArray(history.monitor_id, ids), gte(history.timestamp, cutoff)))
      .orderBy(asc(history.timestamp)),
  ]);

  type Site = { id: number; dailyStats: unknown[]; history: unknown[] };
  const byId = new Map<number, Site>();
  for (const site of sites) byId.set(site.id, { ...site, dailyStats: [], history: [] });
  for (const stat of stats) byId.get(stat.monitor_id)?.dailyStats.push(stat);
  for (const sample of samples) byId.get(sample.monitor_id)?.history.push(sample);
  return [...byId.values()];
}
