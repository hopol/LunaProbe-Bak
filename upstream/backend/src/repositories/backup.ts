import { migrateNotificationTemplates } from "../db/migrateNotificationTemplates";
import { automaticLocation, manualLocation } from "../utils/location";
import { renewalSchema, reminderSchema } from "../models/renewal";
import { subscriptionSchema } from "../models/subscription";
import { trafficSchema } from "../models/traffic";
import { subscriptionTemplate } from "../../../shared/subscriptions";
import { getTableName } from "drizzle-orm";
import * as schema from "../db/schema";
import type { D1Database } from "../models/db";

// 按外键依赖顺序插入，删除时反向执行。迁移记录由目标 Worker 管理。
const core = [
  schema.users, schema.settings, schema.agents, schema.monitors,
  schema.statusPageConfig, schema.statusPageAgents, schema.statusPageMonitors,
  schema.notificationChannels, schema.notificationTemplates,
  schema.notificationSettings, schema.monitorDailyStats,
  schema.renewalDeliveries, schema.subscriptions, schema.subscriptionPayments, schema.subscriptionDeliveries,
].map((table) => getTableName(table));

export const history = [
  "agent_metrics_24h", "monitor_status_history_24h", "notification_history",
] as const;
const tables = [...core, ...history];
type HistoryTable = typeof history[number];
type Row = Record<string, string | number | null>;
type Columns = Record<string, string[]>;

export interface Snapshot {
  version: 1;
  mode: "full" | "compact";
  createdAt: string;
  columns: Columns;
  data: Record<string, Row[]>;
  history: Record<string, { count: number; end: number }>;
}

export class InvalidBackup extends Error {}

// 不同年代的 D1 可能有补充字段。用实际列清单比对，绝不接受文件提供的 SQL 标识符。
async function readColumns(db: D1Database): Promise<Columns> {
  const results = await db.batch<{ name: string }>(
    tables.map(name => db.prepare(`PRAGMA table_info("${name}")`))
  );
  const columns: Columns = {};
  tables.forEach((name, i) => {
    const fields = results[i].results?.map(field => field.name).sort();
    if (!fields?.length || fields.some(key => !/^[a-zA-Z_]\w*$/.test(key))) {
      throw new InvalidBackup("数据库结构异常，请检查迁移记录");
    }
    columns[name] = fields;
  });
  return columns;
}

export async function exportSnapshot(db: D1Database, mode: Snapshot["mode"]) {
  const columns = await readColumns(db);
  const compact = mode === "compact";
  // 同一事务读取配置和历史表边界。仅追加的明细按此上界分页，忽略备份开始后的上报。
  const results = await db.batch<Row>([
    ...core.map(name => {
      let filter = "";
      if (name === "settings") filter = " WHERE key <> 'session_version'";
      if (compact && name === "monitor_daily_stats") filter = " WHERE 0";
      return db.prepare(`SELECT * FROM "${name}"${filter}`);
    }),
    ...history.map(name => db.prepare(compact ? "SELECT 0 AS count, 0 AS end" :
      `SELECT COUNT(*) AS count, COALESCE(MAX(id), 0) AS end FROM "${name}"`)),
  ]);
  const snapshot: Snapshot = {
    version: 1, mode, createdAt: new Date().toISOString(), columns, data: {}, history: {},
  };
  core.forEach((name, i) => {
    const rows = results[i].results;
    if (!rows) throw new Error("未读取到数据");
    snapshot.data[name] = rows;
  });
  history.forEach((name, i) => {
    const bounds = results[core.length + i].results?.[0];
    if (!bounds) throw new Error("未读取到历史记录范围");
    snapshot.history[name] = { count: Number(bounds.count), end: Number(bounds.end) };
  });
  return snapshot;
}

export async function readHistory(db: D1Database, name: HistoryTable, after: number, end: number) {
  const result = await db.prepare(
    `SELECT * FROM "${name}" WHERE id > ? AND id <= ? ORDER BY id LIMIT 500`
  ).bind(after, end).all<Row>();
  return result.results;
}

function checkRows(rows: Row[], fields: string[]) {
  for (const row of rows) {
    if (Object.keys(row).length !== fields.length || fields.some(key => {
      const value = row[key];
      return value !== null && typeof value !== "string" && !Number.isFinite(value);
    })) throw new InvalidBackup("备份包含不完整的数据行");
    if ("id" in row && (!Number.isSafeInteger(row.id) || Number(row.id) <= 0)) {
      throw new InvalidBackup("记录 ID 无效");
    }
  }
}

export async function validateSnapshot(db: D1Database, snapshot: Snapshot) {
  const columns = await readColumns(db);
  // 旧快照按自己的列清单校验和插入。缺失的标记在还原事务内与 0016 同步回填。
  if (snapshot.columns.notification_templates && !snapshot.columns.notification_templates.includes("is_custom")) {
    columns.notification_templates = columns.notification_templates.filter(field => field !== "is_custom");
  }
  const subscriptionTables = ["subscriptions", "subscription_payments", "subscription_deliveries"];
  if (subscriptionTables.every(name => !snapshot.data[name] && !snapshot.columns[name])) {
    for (const name of subscriptionTables) {
      snapshot.columns[name] = columns[name];
      snapshot.data[name] = [];
    }
  }
  // 0013 以前的备份没有续费资料和提醒记录。
  if (snapshot.columns.agents && !snapshot.columns.agents.includes("renewal") &&
      snapshot.data.agents && !snapshot.data.renewal_deliveries) {
    snapshot.columns.agents.push("renewal");
    snapshot.columns.agents.sort();
    for (const row of snapshot.data.agents) row.renewal = null;
    snapshot.columns.renewal_deliveries = columns.renewal_deliveries;
    snapshot.data.renewal_deliveries = [];
  }
  if (Object.keys(snapshot.data).length !== core.length ||
      Object.keys(snapshot.history).length !== history.length ||
      Object.keys(snapshot.columns).length !== tables.length) {
    throw new InvalidBackup("备份表清单不完整");
  }
  // 0010 以前的备份没有定位字段，部分旧实例也没有备注。只补这些可空列。
  const agentFields = snapshot.columns.agents;
  // 0017 之前没有流量计量数据；恢复后用第一次采样建立基线。
  if (agentFields && !agentFields.includes("traffic")) {
    agentFields.push("traffic");
    agentFields.sort();
    for (const row of snapshot.data.agents) row.traffic = null;
  }
  const ruleFields = snapshot.columns.notification_settings;
  if (ruleFields && !ruleFields.includes("on_traffic_threshold")) {
    ruleFields.push("on_traffic_threshold");
    ruleFields.sort();
    for (const row of snapshot.data.notification_settings) row.on_traffic_threshold = 1;
  }
  if (agentFields && snapshot.data.agents && !agentFields.includes("geo_auto") && !agentFields.includes("geo_override")) {
    for (const field of ["geo_auto", "geo_override", "remark"]) {
      if (agentFields.includes(field)) continue;
      agentFields.push(field);
      for (const row of snapshot.data.agents) row[field] = null;
    }
    agentFields.sort();
  }
  // 0012 以前未记录上下线时间，不能用最后一次心跳代替。
  if (agentFields && snapshot.data.agents && !agentFields.includes("status_changed_at")) {
    agentFields.push("status_changed_at");
    agentFields.sort();
    for (const row of snapshot.data.agents) row.status_changed_at = null;
  }
  // 0018 之前没有系统开机时间和运行时长，等待新版 Agent 再次上报。
  if (agentFields && !agentFields.includes("boot_time") && !agentFields.includes("uptime")) {
    agentFields.push("boot_time", "uptime");
    agentFields.sort();
    for (const row of snapshot.data.agents) {
      row.boot_time = null;
      row.uptime = null;
    }
  }
  // 0011 补齐部分旧库缺少的监控列，并为原有站点保留默认排序。
  const monitorFields = snapshot.columns.monitors;
  if (monitorFields && snapshot.data.monitors) {
    for (const field of ["remark", "last_status_code", "last_error", "sort_order"]) {
      if (monitorFields.includes(field)) continue;
      monitorFields.push(field);
      for (const row of snapshot.data.monitors) row[field] = field === "sort_order" ? 0 : null;
    }
    monitorFields.sort();
  }
  for (const name of tables) {
    if (JSON.stringify(columns[name]) !== JSON.stringify(snapshot.columns[name])) {
      throw new InvalidBackup("备份与当前数据库结构不同，请使用相同版本恢复");
    }
  }
  for (const name of core) {
    if (!snapshot.data[name]) throw new InvalidBackup("缺少数据表");
    checkRows(snapshot.data[name], columns[name]);
  }
  if (columns.notification_templates.includes("is_custom") &&
      snapshot.data.notification_templates.some(row => row.is_custom !== 0 && row.is_custom !== 1)) {
    throw new InvalidBackup("通知模板自定义标记无效");
  }
  for (const name of history) {
    const bounds = snapshot.history[name];
    if (!bounds || bounds.count > bounds.end || (bounds.count === 0 && bounds.end !== 0) ||
        (snapshot.mode === "compact" && bounds.count !== 0)) {
      throw new InvalidBackup("历史记录范围无效");
    }
  }
  for (const agent of snapshot.data.agents) {
    try {
      if (agent.traffic !== null) trafficSchema.parse(JSON.parse(String(agent.traffic)));
    } catch {
      throw new InvalidBackup("主机流量数据无效");
    }
    try {
      if (agent.geo_auto !== null) automaticLocation.parse(JSON.parse(String(agent.geo_auto)));
      if (agent.geo_override !== null) manualLocation.parse(JSON.parse(String(agent.geo_override)));
    } catch {
      throw new InvalidBackup("主机位置数据无效");
    }
  }
  try {
    for (const row of snapshot.data.subscriptions) {
      subscriptionSchema.parse({ ...row, enabled: !!row.enabled, auto: !!row.auto, details: JSON.parse(String(row.details)) });
    }
    for (const row of snapshot.data.agents) {
      if (row.renewal !== null) renewalSchema.parse(JSON.parse(String(row.renewal)));
    }
    for (const row of snapshot.data.notification_settings) {
      if (row.renewal_reminder !== null) reminderSchema.parse(JSON.parse(String(row.renewal_reminder)));
    }
  } catch {
    throw new InvalidBackup("订阅、续费信息或到期提醒配置无效");
  }
  const { users, settings, monitor_daily_stats } = snapshot.data;
  if (!users.some(user => user.role === "admin" && user.username &&
      /^\$2[aby]\$\d\d\$[./A-Za-z0-9]{53}$/.test(String(user.password)))) {
    throw new InvalidBackup("缺少有效管理员账号");
  }
  if (settings.some(row => row.key === "session_version") ||
      (snapshot.mode === "compact" && monitor_daily_stats.length)) {
    throw new InvalidBackup("备份包含不应恢复的数据");
  }
  return columns;
}

export async function stageHistory(
  db: D1Database, restoreId: string, name: HistoryTable, part: number, rows: Row[]
) {
  const fields = await db.prepare(`PRAGMA table_info("${name}")`).all<{ name: string }>();
  checkRows(rows, fields.results!.map(field => field.name));
  const now = new Date().toISOString();
  await db.prepare(`INSERT INTO restore_chunks
    (restore_id, table_name, part, rows_json, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)`).bind(restoreId, name, part, JSON.stringify(rows), now, now).run();
}

export function discardStaging(db: D1Database, id: string) {
  return db.prepare("DELETE FROM restore_chunks WHERE restore_id = ?").bind(id);
}

export async function restoreSnapshot(
  db: D1Database, snapshot: Snapshot, restoreId: string, sessionVersion: string | null
) {
  const beforeSubscriptions = !snapshot.columns.subscriptions;
  const columns = await validateSnapshot(db, snapshot);
  // 断言与写入同属一个 D1 batch。缺片或另一次恢复先完成时触发错误，整批回滚。
  const commands = [db.prepare(`SELECT CASE WHEN
    (SELECT value FROM settings WHERE key = 'session_version') IS ?
    THEN 1 ELSE json('stale session') END`).bind(sessionVersion)];
  for (const name of [...tables].reverse()) {
    commands.push(db.prepare(`DELETE FROM "${name}"`));
  }
  // 大量指标由 SQLite 直接从分片展开，避免每行一条语句或超过 D1 参数上限。
  const insert = (name: string) => {
    const fields = columns[name].map(key => `"${key}"`).join(", ");
    const values = columns[name].map(key => `json_extract(item.value, '$.${key}')`).join(", ");
    return `INSERT INTO "${name}" (${fields}) SELECT ${values}`;
  };
  for (const name of core) {
    const rows = snapshot.data[name];
    if (!rows.length) continue;
    commands.push(db.prepare(`${insert(name)} FROM json_each(?) AS item`).bind(JSON.stringify(rows)));
  }
  if (!columns.notification_templates.includes("is_custom")) {
    commands.push(...migrateNotificationTemplates(db));
  }
  // 恢复旧版本数据会覆盖 0015 迁移创建的模板，为还原后的账号补齐订阅模板。
  if (beforeSubscriptions) {
    const { name, type, subject, content } = subscriptionTemplate;
    commands.push(db.prepare(`INSERT INTO notification_templates
      (name, type, subject, content, is_default, is_custom, created_by, created_at, updated_at)
      SELECT ?, ?, ?, ?, 1, 0, u.id, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP FROM users u
      WHERE NOT EXISTS (SELECT 1 FROM notification_templates WHERE created_by = u.id AND type = ?)`)
      .bind(name, type, subject, content, type));
  }
  for (const name of history) {
    commands.push(db.prepare(`${insert(name)}
      FROM restore_chunks AS chunk, json_each(chunk.rows_json) AS item
      WHERE chunk.restore_id = ? AND chunk.table_name = ?`).bind(restoreId, name));
  }
  const checks = history.map(name =>
    `(SELECT COUNT(*) = ? AND COALESCE(MAX(id), 0) = ? FROM "${name}")`
  );
  const bounds = history.flatMap(name => [snapshot.history[name].count, snapshot.history[name].end]);
  commands.push(
    db.prepare(`SELECT CASE WHEN ${checks.join(" AND ")}
      THEN 1 ELSE json('missing history') END`).bind(...bounds),
    db.prepare("UPDATE monitors SET is_checking = 0, is_retrying = 0"),
    db.prepare("INSERT INTO settings (key, value) VALUES ('session_version', ?)").bind(crypto.randomUUID()),
    discardStaging(db, restoreId),
  );
  await db.batch(commands);
}
