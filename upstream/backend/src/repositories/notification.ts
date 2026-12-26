import { defaultTemplates } from "../../../shared/notificationTemplates";
import { agentRules, monitorRules, subscriptionRules } from "../models/notification";
import {
  NotificationChannel,
  NotificationTemplate,
  NotificationSettings,
  NotificationHistory,
  NotificationConfig,
} from "../models";
import { db } from "../config";
import {
  notificationChannels,
  notificationTemplates,
  notificationSettings,
  notificationHistory,
  subscriptions,
} from "../db/schema";
import { eq, desc, asc, and, count, isNull, inArray, or, sql, type SQL } from "drizzle-orm";

// 获取指定用户的所有通知渠道
export const getNotificationChannels = async (userId: number): Promise<
  NotificationChannel[]
> => {
  const result = await db
    .select()
    .from(notificationChannels)
    .where(eq(notificationChannels.created_by, userId)) // 根据用户ID过滤
    .orderBy(asc(notificationChannels.id));
  return result || [];
};

// 根据ID和用户ID获取通知渠道
export const getNotificationChannelById = async (
  id: number,
  userId: number
): Promise<NotificationChannel | null> => {
  const result = await db
    .select()
    .from(notificationChannels)
    .where(and(eq(notificationChannels.id, id), eq(notificationChannels.created_by, userId))); // 增加用户ID校验
  return result[0];
};

// 创建通知渠道 (保留不变, created_by 已包含用户信息)
export const createNotificationChannel = async (
  channel: Omit<NotificationChannel, "id" | "created_at" | "updated_at">
): Promise<number> => {
  const result = await db
    .insert(notificationChannels)
    .values({
      name: channel.name,
      type: channel.type,
      config: channel.config,
      enabled: channel.enabled ? 1 : 0,
      created_by: channel.created_by,
    })
    .returning();

  return result[0].id;
};

// 更新通知渠道
export const updateNotificationChannel = async (
  id: number,
  userId: number,
  channel: Partial<
    Omit<NotificationChannel, "id" | "created_at" | "updated_at">
  >
): Promise<boolean> => {
  const result = await db
    .update(notificationChannels)
    .set({
      name: channel.name,
      type: channel.type,
      config: channel.config,
      enabled: channel.enabled ? 1 : 0,
      updated_at: new Date().toISOString(),
    })
    .where(and(eq(notificationChannels.id, id), eq(notificationChannels.created_by, userId))); // 增加用户ID校验

  return result.success;
};

// 删除通知渠道
export const deleteNotificationChannel = async (
  id: number,
  userId: number
): Promise<boolean> => {
  try {
    if (!await getNotificationChannelById(id, userId)) return false;

    // 独立订阅失去最后一个渠道时明确关闭，不能回退到全局渠道。
    const channels = sql`json_extract(details, '$.notification.channels')`;
    const remaining = sql`(SELECT json_group_array(value) FROM json_each(${channels}) WHERE value != ${id})`;
    const settingsChannels = sql`CASE WHEN json_valid(channels) THEN channels ELSE '[]' END`;
    const now = new Date().toISOString();
    await db.batch([
      db.delete(notificationHistory).where(eq(notificationHistory.channel_id, id)),
      db.update(notificationSettings).set({
        channels: sql`(SELECT json_group_array(value) FROM json_each(${settingsChannels}) WHERE value != ${id})`,
        enabled: sql`CASE WHEN target_type = 'global-subscription' AND json_array_length(${settingsChannels}) = 1
          THEN 0 ELSE enabled END`,
        updated_at: now,
      }).where(and(eq(notificationSettings.user_id, userId),
        sql`${id} IN (SELECT value FROM json_each(${settingsChannels}))`)),
      db.update(subscriptions).set({
        details: sql`CASE WHEN json_array_length(${channels}) = 1
          THEN json_set(details, '$.notification.channels', json('[]'), '$.notification.enabled', json('false'))
          ELSE json_set(details, '$.notification.channels', json(${remaining})) END`,
        revision: sql`revision + 1`,
        updated_at: now,
      }).where(and(eq(subscriptions.created_by, userId),
        sql`${id} IN (SELECT value FROM json_each(${channels}))`)),
      db.delete(notificationChannels).where(and(eq(notificationChannels.id, id), eq(notificationChannels.created_by, userId))),
    ]);
    return true;
  } catch (error) {
    console.error("删除通知渠道失败:", error);
    return false;
  }
};

// 未自定义的模板只从数据库读取身份和名称，标题与正文始终跟随当前版本。
function resolveTemplate(row: typeof notificationTemplates.$inferSelect): NotificationTemplate {
  const defaults = !row.is_custom && defaultTemplates.find(item => item.type === row.type);
  return {
    ...row,
    is_default: Boolean(row.is_default),
    subject: defaults ? defaults.subject : row.subject,
    content: defaults ? defaults.content : row.content,
    created_at: row.created_at ?? "",
    updated_at: row.updated_at ?? "",
  };
}

// 获取指定用户的所有通知模板
export const getNotificationTemplates = async (userId: number): Promise<
  NotificationTemplate[]
> => {
  const result = await db
    .select()
    .from(notificationTemplates)
    .where(eq(notificationTemplates.created_by, userId)) // 根据用户ID过滤
    .orderBy(
      desc(notificationTemplates.is_default),
      asc(notificationTemplates.id)
    );
  return result.map(resolveTemplate);
};

// 根据ID和用户ID获取通知模板
export const getNotificationTemplateById = async (
  id: number,
  userId: number
): Promise<NotificationTemplate | null> => {
  const result = await db
    .select()
    .from(notificationTemplates)
    .where(and(eq(notificationTemplates.id, id), eq(notificationTemplates.created_by, userId)));
  return result[0] ? resolveTemplate(result[0]) : null;
};

// 创建通知模板
export const createNotificationTemplate = async (
  template: Omit<NotificationTemplate, "id" | "created_at" | "updated_at">
): Promise<number> => {
  const defaults = template.is_custom ? undefined : defaultTemplates.find(item => item.type === template.type);
  const result = await db
    .insert(notificationTemplates)
    .values({
      name: template.name,
      type: template.type,
      subject: defaults?.subject ?? template.subject,
      content: defaults?.content ?? template.content,
      is_default: template.is_default ? 1 : 0,
      is_custom: !defaults,
      created_by: template.created_by,
    })
    .returning();

  return result[0].id;
};

// 更新通知模板
export const updateNotificationTemplate = async (
  id: number,
  userId: number,
  template: Partial<
    Omit<NotificationTemplate, "id" | "created_at" | "updated_at">
  >
): Promise<boolean> => {
  const updateData: Partial<typeof notificationTemplates.$inferInsert> = {};

  if (template.name !== undefined) {
    updateData.name = template.name;
  }

  if (template.type !== undefined) {
    updateData.type = template.type;
  }

  if (template.is_custom !== undefined || template.subject !== undefined || template.content !== undefined) {
    const existing = await getNotificationTemplateById(id, userId);
    if (!existing) return false;
    if (template.is_custom === false) {
      const defaults = defaultTemplates.find(item => item.type === (template.type ?? existing.type));
      if (!defaults) return false;
      updateData.subject = defaults.subject;
      updateData.content = defaults.content;
      updateData.is_custom = false;
    } else {
      // 如果只提交了一项，另一项要保留当前有效文案，而非数据库中的旧版本。
      updateData.subject = template.subject ?? existing.subject;
      updateData.content = template.content ?? existing.content;
      updateData.is_custom = true;
    }
  }

  if (template.is_default !== undefined) {
    updateData.is_default = template.is_default ? 1 : 0;
  }

  if (Object.keys(updateData).length === 0) {
    return true; // 没有需要更新的字段时视为成功
  }

  updateData.updated_at = new Date().toISOString();
  const result = await db
    .update(notificationTemplates)
    .set(updateData)
    .where(and(eq(notificationTemplates.id, id), eq(notificationTemplates.created_by, userId)));

  return result.success; // fix: 返回 success 布尔值
};

// 删除通知模板
export const deleteNotificationTemplate = async (
  id: number,
  userId: number
): Promise<boolean> => {
  const result = await db
    .delete(notificationTemplates)
    .where(and(eq(notificationTemplates.id, id), eq(notificationTemplates.created_by, userId)));

  return result.success; // fix: 返回 success 布尔值
};


// 获取指定用户的全局通知设置
export const getGlobalSettings = async (userId: number) => {
  const rows: NotificationSettings[] = await db.select().from(notificationSettings)
    .where(and(eq(notificationSettings.user_id, userId),
      inArray(notificationSettings.target_type, ["global-monitor", "global-agent", "global-subscription"])))
    .orderBy(asc(notificationSettings.id));
  return {
    monitorSettings: rows.find(row => row.target_type === "global-monitor") ?? null,
    agentSettings: rows.find(row => row.target_type === "global-agent") ?? null,
    subscriptionSettings: rows.find(row => row.target_type === "global-subscription") ?? null,
  };
};

// 启用的单项规则（包括静音规则）优先；旧版未启用的单项规则仍跟随全局。
export function effectiveRuleId(userId: number | SQL, type: "monitor" | "agent", id: number | SQL) {
  return sql`(
    SELECT id FROM ${notificationSettings}
    WHERE user_id = ${userId} AND (
      (target_type = ${type} AND target_id = ${id} AND enabled = 1)
      OR target_type = ${"global-" + type}
    )
    ORDER BY (target_type = ${type}) DESC, id LIMIT 1
  )`;
}

export async function effectiveSettings(userId: number, type: "monitor" | "agent", id: number): Promise<NotificationSettings | undefined> {
  const [row] = await db.select().from(notificationSettings)
    .where(eq(notificationSettings.id, effectiveRuleId(userId, type, id)));
  return row?.enabled ? row : undefined;
}

// 创建或更新通知设置
export const createOrUpdateSettings = async (
  settings: Omit<NotificationSettings, "id" | "created_at" | "updated_at">
): Promise<number> => {
  // 初始化数据使用 NULL，创建账号时使用 0。两者都是全局设置。
  const condition =
    settings.target_id === 0
      ? or(isNull(notificationSettings.target_id), eq(notificationSettings.target_id, 0))
      : eq(notificationSettings.target_id, settings.target_id);
  // 先检查是否已存在相同的设置
  const existingSettings = await db
    .select()
    .from(notificationSettings)
    .where(
      and(eq(notificationSettings.target_type, settings.target_type), eq(notificationSettings.user_id, settings.user_id), condition)
    ).orderBy(asc(notificationSettings.id)).limit(1);

  if (existingSettings.length > 0) {
    const existingSetting = existingSettings[0];
    // 如果已存在则更新
    await db
      .update(notificationSettings)
      .set({
        enabled: settings.enabled ? 1 : 0,
        on_down: settings.on_down ? 1 : 0,
        on_recovery: settings.on_recovery ? 1 : 0,
        on_offline: settings.on_offline ? 1 : 0,
        on_cpu_threshold: settings.on_cpu_threshold ? 1 : 0,
        cpu_threshold: settings.cpu_threshold,
        on_memory_threshold: settings.on_memory_threshold ? 1 : 0,
        memory_threshold: settings.memory_threshold,
        on_disk_threshold: settings.on_disk_threshold ? 1 : 0,
        disk_threshold: settings.disk_threshold,
        channels: settings.channels,
        updated_at: new Date().toISOString(),
      })
      .where(eq(notificationSettings.id, existingSetting.id));
    return existingSetting.id;
  } else {
    // 如果不存在则创建
    const result = await db
      .insert(notificationSettings)
      .values({
        user_id: settings.user_id,
        target_type: settings.target_type,
        target_id: settings.target_id,
        enabled: settings.enabled ? 1 : 0,
        on_down: settings.on_down ? 1 : 0,
        on_recovery: settings.on_recovery ? 1 : 0,
        on_offline: settings.on_offline ? 1 : 0,
        on_cpu_threshold: settings.on_cpu_threshold ? 1 : 0,
        cpu_threshold: settings.cpu_threshold,
        on_memory_threshold: settings.on_memory_threshold ? 1 : 0,
        memory_threshold: settings.memory_threshold,
        on_disk_threshold: settings.on_disk_threshold ? 1 : 0,
        disk_threshold: settings.disk_threshold,
        channels: settings.channels,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .returning();

    return result[0].id;
  }
};


// 记录通知历史 (保留不变)
export const createNotificationHistory = async (
  history: Omit<NotificationHistory, "id" | "sent_at">
): Promise<number> => {
  const result = await db
    .insert(notificationHistory)
    .values({
      type: history.type,
      target_id: history.target_id,
      channel_id: history.channel_id,
      template_id: history.template_id,
      status: history.status,
      content: history.content,
      error: history.error,
    })
    .returning();

  return result[0].id;
};

// 获取通知历史记录 (这个可以考虑是否也需要用户隔离)
export const getNotificationHistory = async (filter: {
  type?: string | undefined;
  targetId?: number | undefined;
  status?: string | undefined;
  limit?: number | undefined;
  offset?: number | undefined;
}): Promise<{ total: number; records: NotificationHistory[] }> => {
  // 构建查询
  let whereConditions = [];
  let whereParams = [];

  if (filter.type) {
    whereConditions.push("type = ?");
    whereParams.push(filter.type);
  }

  if (filter.targetId !== undefined) {
    whereConditions.push("target_id = ?");
    whereParams.push(filter.targetId);
  }

  if (filter.status) {
    whereConditions.push("status = ?");
    whereParams.push(filter.status);
  }

  const whereClause =
    whereConditions.length > 0 ? `WHERE ${whereConditions.join(" AND ")}` : "";

  // 查询总数
  const countResult = await db
    .select({ count: count() })
    .from(notificationHistory)
    .where(whereClause);
  const total = countResult?.count || 0;

  // 查询记录

  const recordsResult = await db
    .select()
    .from(notificationHistory)
    .where(whereClause)
    .orderBy(desc(notificationHistory.sent_at))
    .limit(filter.limit || 10)
    .offset(filter.offset || 0);

  return {
    total,
    records: recordsResult || [],
  };
};

// 获取指定用户的完整通知配置
export const getNotificationConfig = async (userId: number): Promise<NotificationConfig> => {
  const [channels, templates, global] = await Promise.all([
    getNotificationChannels(userId), getNotificationTemplates(userId), getGlobalSettings(userId),
  ]);
  return {
    channels, templates,
    settings: {
      monitors: monitorRules(global.monitorSettings),
      agents: agentRules(global.agentSettings),
      subscriptions: subscriptionRules(global.subscriptionSettings),
    },
  };
};

/**
 * 删除通知设置
 * @param type 通知类型，"monitor" 或 "agent"
 * @param id 目标ID，监控或客户端的ID
 * @return {Promise<boolean>} 删除是否成功
 */
export const deleteNotificationSettings = async (
  type: "monitor" | "agent",
  id: number,
  userId: number,
): Promise<boolean> => {
  // 执行删除操作
  try {
    await db
      .delete(notificationSettings)
      .where(
        and(
          eq(notificationSettings.target_type, type),
          eq(notificationSettings.target_id, id),
          eq(notificationSettings.user_id, userId)
        )
      );
  } catch (error) {
    console.error("[删除通知设置] 删除通知设置失败:", error);
    throw new Error("删除通知设置失败");
  }

  return true;
};

// 新增：根据用户ID删除通知设置
export const deleteNotificationSettingsByUserId = async (
  userId: number
): Promise<void> => {
  await db.delete(notificationSettings).where(eq(notificationSettings.user_id, userId));
};

// 新增：根据用户ID删除通知模板
export const deleteNotificationTemplatesByUserId = async (
  userId: number
): Promise<void> => {
  await db.delete(notificationTemplates).where(eq(notificationTemplates.created_by, userId));
};

// 新增：根据用户ID删除通知渠道
export const deleteNotificationChannelsByUserId = async (
  userId: number
): Promise<void> => {
  const userChannels = await db.select({id: notificationChannels.id}).from(notificationChannels).where(eq(notificationChannels.created_by, userId));
  if (userChannels.length > 0) {
    // 修复：为 map 回调中的参数 c 显式指定类型
    const channelIds = userChannels.map((c: { id: number }) => c.id);
    // 删除关联的通知历史
    await db.delete(notificationHistory).where(inArray(notificationHistory.channel_id, channelIds));
    // 删除通知渠道
    await db.delete(notificationChannels).where(inArray(notificationChannels.id, channelIds));
  }
};
