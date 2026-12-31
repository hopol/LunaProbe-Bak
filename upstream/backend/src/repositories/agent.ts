import { Agent, Metrics } from "../models/agent";
import { trafficSummary, recordTraffic, type TrafficMeter, type TrafficSample } from "../models/traffic";
import { agents, agentMetrics24h, statusPageConfig, statusPageAgents } from "../db/schema";
import { db } from "../config";
import { getTableColumns, asc, desc, eq, inArray, and, sql, or } from "drizzle-orm";
/**
 * 客户端相关的数据库操作
 */

// 按 (agent_id, timestamp) 索引取最新记录，无上报的主机也保留。
const latestMetric = sql`${agentMetrics24h.id} = (
  SELECT m.id FROM ${agentMetrics24h} AS m WHERE m.agent_id = ${agents.id}
  ORDER BY m.timestamp DESC, m.id DESC LIMIT 1
)`;

export async function getPublicAgents(configId: number, userId: number) {
  return db.select({
    id: agents.id, name: agents.name, status: agents.status, updated_at: agents.updated_at,
    os: agents.os, metrics: agentMetrics24h,
  }).from(agents)
    .innerJoin(statusPageAgents, eq(statusPageAgents.agent_id, agents.id))
    .leftJoin(agentMetrics24h, latestMetric)
    .where(and(eq(agents.created_by, userId), eq(statusPageAgents.config_id, configId)))
    .orderBy(asc(agents.group_name), asc(agents.sort_order), desc(agents.created_at));
}

// 获取所有客户端
export async function getAllAgents(userId: number, withMetrics = false) {
  const { token, traffic, ...fields } = getTableColumns(agents);
  if (withMetrics) {
    const rows = await db.select({ ...fields, traffic, metrics: agentMetrics24h })
      .from(agents)
      .leftJoin(agentMetrics24h, latestMetric)
      .where(eq(agents.created_by, userId))
      .orderBy(asc(agents.group_name), asc(agents.sort_order), desc(agents.created_at));
    return rows.map((row: Omit<Agent, "token">) => ({ ...row, traffic: trafficSummary(row.traffic) }));
  }
  return await db
    .select(fields)
    .from(agents)
    .where(eq(agents.created_by, userId))
    .orderBy(asc(agents.group_name), asc(agents.sort_order), desc(agents.created_at));
}

export interface AgentLayoutItem {
  id: number;
  group_name: string | null;
  sort_order: number;
}

// 一次性写入完整布局，避免部分排序更新成功后产生重复序号。
export async function updateAgentLayout(items: AgentLayoutItem[]) {
  if (items.length === 0) return [];

  return await db.batch(
    items.map((item) =>
      db
        .update(agents)
        .set({
          group_name: item.group_name,
          sort_order: item.sort_order,
        })
        .where(eq(agents.id, item.id))
    )
  );
}

// 批量获取客户端详情
export async function getAgentsByIds(agentIds: number[]) {
  if (agentIds.length === 0) {
    return { results: [] };
  }
  return await db.select().from(agents).where(inArray(agents.id, agentIds));
}

// 批量获取客户端指标
export async function getAgentMetricsByIds(agentIds: number[]) {
  if (agentIds.length === 0) {
    return { results: [] };
  }
  return await db
    .select()
    .from(agentMetrics24h)
    .where(inArray(agentMetrics24h.agent_id, agentIds));
}

// 获取单个客户端详情
export async function getAgentById(id: number): Promise<Agent | null> {
  const agent = await db
    .select()
    .from(agents)
    .where(eq(agents.id, id))
    .limit(1);

  if (!agent || agent.length === 0) {
    return null;
  }

  return agent[0];
}

// 创建新客户端
export async function createAgent(
  name: string,
  token: string,
  createdBy: number,
  status: string = "inactive",
  hostname: string | null = null,
  os: string | null = null,
  version: string | null = null,
  ipAddresses: string[] | null = null,
  keepalive: string | null = null,
  location: Agent["geo_auto"] = null
) {
  const now = new Date().toISOString();

  // 将 ipAddresses 数组转换为 JSON 字符串
  const ipAddressesJson = ipAddresses ? JSON.stringify(ipAddresses) : null;

  const result = await db
    .insert(agents)
    .values({
      name,
      token,
      created_by: createdBy,
      status,
      created_at: now,
      updated_at: now,
      hostname,
      ip_addresses: ipAddressesJson,
      os,
      version,
      keepalive,
      geo_auto: location,
    })
    .returning();

  if (!result) {
    throw new Error("创建客户端失败");
  }
  return result[0];
}

const isOffline = inArray(agents.status, ["inactive", "offline"]);

const trafficRevision = sql<string | null>`json_extract(${agents.traffic}, '$.revision')`;

// 后台编辑和 Agent 上报各自只写入负责的列，避免上报覆盖手工位置。
function buildAgentUpdate(id: number, changes: Partial<typeof agents.$inferInsert>, previous?: TrafficMeter | null) {
  const now = new Date().toISOString();
  // 连续心跳和资料修改不改变恢复时间。
  const recoveredAt = changes.status === "active"
    ? sql`CASE WHEN ${isOffline} THEN ${now} ELSE ${agents.status_changed_at} END`
    : undefined;
  // 心跳、告警和人工校准可能并发。只用相同版本的基线更新流量，冲突时单独重算。
  const traffic = changes.traffic
    ? sql`CASE WHEN ${trafficRevision} IS ${previous?.revision ?? null}
        THEN ${JSON.stringify(changes.traffic)} ELSE ${agents.traffic} END`
    : undefined;
  return db.update(agents)
    .set({ ...changes, traffic, updated_at: changes.status === "active" ? now : undefined, status_changed_at: recoveredAt })
    .where(eq(agents.id, id));
}

async function retryTraffic(id: number, compute: (state: TrafficMeter | null) => TrafficMeter | null) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const [row] = await db.select({ traffic: agents.traffic }).from(agents).where(eq(agents.id, id));
    if (!row) return null;
    const traffic = compute(row.traffic);
    if (!traffic) return null;
    const [saved] = await db.update(agents).set({ traffic })
      .where(and(eq(agents.id, id), sql`${trafficRevision} IS ${row.traffic?.revision ?? null}`))
      .returning({ id: agents.id });
    if (saved) return traffic;
  }
  throw new Error("流量数据已变更，请重试");
}

export async function updateAgent(
  id: number,
  changes: Partial<typeof agents.$inferInsert>,
  statements: unknown[] = [],
  edit?: { previous: TrafficMeter | null; apply: (state: TrafficMeter | null) => TrafficMeter },
) {
  try {
    if (edit) changes.traffic = edit.apply(edit.previous);
    const update = Object.keys(changes).length
      ? buildAgentUpdate(id, changes, edit?.previous).returning()
      : db.select().from(agents).where(eq(agents.id, id));
    const updatedAgent = statements.length ? (await db.batch([update, ...statements]))[0] : await update;
    if (edit && updatedAgent[0] && updatedAgent[0].traffic?.revision !== changes.traffic?.revision) {
      updatedAgent[0].traffic = await retryTraffic(id, edit.apply);
    }
    return updatedAgent[0];
  } catch (error) {
    console.error("更新客户端失败:", error);
    throw new Error("更新客户端失败");
  }
}

// 只延长到期日；保留其他标签页修改的价格、提醒和位置，不改最后心跳时间。
export async function extendRenewal(id: number, owner: number, previous: string, due: string) {
  const [changed] = await db.update(agents)
    .set({ renewal: sql`json_set(${agents.renewal}, '$.due', ${due})` })
    .where(and(eq(agents.id, id), eq(agents.created_by, owner),
      sql`json_extract(${agents.renewal}, '$.due') = ${previous}`))
    .returning({ id: agents.id });
  return Boolean(changed);
}

// 删除客户端
export async function deleteAgent(id: number) {
  try {
    // 先删除关联的指标数据
    await db.delete(agentMetrics24h).where(eq(agentMetrics24h.agent_id, id));
    // 再删除客户端
    await db.delete(agents).where(eq(agents.id, id));
  } catch (error) {
    console.error("删除客户端失败:", error);
    throw new Error("删除客户端失败");
  }

  return { success: true, message: "客户端已删除" };
}

// 新增：根据用户ID删除客户端
export async function deleteAgentsByUserId(userId: number) {
  const userAgents = await getAllAgents(userId);
  // fix: 为参数 'a' 明确添加 Agent 类型
  const agentIds = userAgents.map((a: Agent) => a.id);

  if (agentIds.length === 0) {
    return;
  }

  // 批量删除关联的指标数据
  await db.delete(agentMetrics24h).where(inArray(agentMetrics24h.agent_id, agentIds));

  // 批量删除客户端
  await db.delete(agents).where(inArray(agents.id, agentIds));
}


// 通过令牌获取客户端
export async function getAgentByToken(token: string) {
  const agent = await db.select().from(agents).where(eq(agents.token, token));
  return agent[0];
}

// 获取活跃状态的客户端
export async function getActiveAgents() {
  const activeAgents = await db
    .select({
      id: agents.id,
      updated_at: agents.updated_at, keepalive: agents.keepalive,
    })
    .from(agents)
    .where(eq(agents.status, "active"));
  return activeAgents;
}

// 设置客户端为离线状态
export async function setAgentInactive(id: number, lastUpdate: string) {
  const [changed] = await db.update(agents)
    .set({ status: "inactive", status_changed_at: new Date().toISOString() })
    .where(and(eq(agents.id, id), eq(agents.status, "active"), eq(agents.updated_at, lastUpdate)))
    .returning({ id: agents.id });
  return Boolean(changed);
}

export async function recordAgentReport(
  id: number,
  info: Partial<typeof agents.$inferInsert>,
  metrics: Metrics[],
  previousTraffic: TrafficMeter | null,
  samples: TrafficSample[]
) {
  const now = Date.now();
  const compute = (state: TrafficMeter | null) => recordTraffic(state, samples, now);
  let traffic = compute(previousTraffic);
  // 同一事务读取上次状态和磁盘数据，避免并发心跳重复触发上线或磁盘超限。
  const [[previous], [saved]] = await db.batch([
    db.select({ offline: isOffline, disks: agentMetrics24h.disk_metrics })
      .from(agents).leftJoin(agentMetrics24h, latestMetric).where(eq(agents.id, id)),
    buildAgentUpdate(id, { ...info, status: "active", traffic }, previousTraffic)
      .returning({ revision: trafficRevision }),
    ...metrics.map((metric) => db.insert(agentMetrics24h).values(metric)),
  ]);
  if (traffic && saved?.revision !== traffic.revision) traffic = await retryTraffic(id, compute);
  return { recovered: !!previous?.offline, previousDisks: previous?.disks as string | null, traffic };
}

export async function claimTrafficAlert(id: number, meter: TrafficMeter, level: number) {
  const [saved] = await db.update(agents)
    .set({ traffic: sql`json_set(json_remove(${agents.traffic}, '$.retry'),
      '$.notified', ${level}, '$.revision', ${crypto.randomUUID()})` })
    .where(and(eq(agents.id, id), eq(trafficRevision, meter.revision)))
    .returning({ id: agents.id });
  return !!saved;
}

// 仅在所有渠道都失败时释放档位；避免覆盖已进入的新账期或更高档位。
export async function retryTrafficAlertLater(id: number, meter: TrafficMeter, level: number) {
  const after = Date.now() + 15 * 60_000;
  await db.update(agents)
    .set({ traffic: sql`json_set(${agents.traffic}, '$.revision', ${crypto.randomUUID()},
      '$.notified', ${meter.notified}, '$.retry', json_object('level', ${level}, 'after', ${after}))` })
    .where(and(eq(agents.id, id),
      sql`json_extract(${agents.traffic}, '$.current.start') = ${meter.current.start}`,
      sql`json_extract(${agents.traffic}, '$.notified') = ${level}`));
}

function readableAgentMetrics(agentId: number, userId?: number) {
  const visible = db.select({ id: agents.id }).from(agents)
    .leftJoin(statusPageConfig, eq(statusPageConfig.user_id, agents.created_by))
    .leftJoin(statusPageAgents, and(
      eq(statusPageAgents.config_id, statusPageConfig.id), eq(statusPageAgents.agent_id, agents.id)
    ))
    .where(and(eq(agents.id, agentId), or(
      userId === undefined ? undefined : eq(agents.created_by, userId),
      eq(statusPageAgents.agent_id, agentId)
    )));
  return inArray(agentMetrics24h.agent_id, visible);
}

// 获取指定客户端资源指标
export async function getAgentMetrics(agentId: number, userId?: number) {
  return await db
    .select()
    .from(agentMetrics24h)
    .where(readableAgentMetrics(agentId, userId));
}

// 获取指定客户端的最新指标
export async function getLatestAgentMetrics(agentId: number, userId?: number) {
  const metrics = await db
    .select()
    .from(agentMetrics24h)
    .where(readableAgentMetrics(agentId, userId))
    .orderBy(desc(agentMetrics24h.timestamp), desc(agentMetrics24h.id))
    .limit(1);
  return metrics[0];
}
