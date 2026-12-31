import { manualLocation, type AgentLocation } from "../utils/location";
import { Bindings } from "../models/db";
import type { Agent } from "../models/agent";
import { renewalSchema } from "../models/renewal";
import { configureTraffic, trafficEdit, trafficSummary, type TrafficMeter } from "../models/traffic";
import * as AgentRepository from "../repositories";
import { generateToken, verifyToken } from "../utils/jwt";
import { itemRuleStatements } from "../repositories/alertRules";
import { handleAgentStatusNotification, handleAgentThresholdNotification } from "../jobs/agent-task";

/**
 * 获取所有客户端
 * @param db 数据库连接
 * @returns 客户端列表
 */
export async function getAgents(userId: number, withMetrics = false) {
  try {
    const result = await AgentRepository.getAllAgents(userId, withMetrics);
    return {
      success: true,
      agents: result || [],
      status: 200,
    };
  } catch (error) {
    console.error("获取客户端列表错误:", error);
    return {
      success: false,
      message: "获取客户端列表失败",
      error: error instanceof Error ? error.message : String(error),
      status: 500,
    };
  }
}

export interface AgentLayoutInput {
  id: number;
  group_name: string | null;
  sort_order: number;
}

/**
 * 保存当前用户的服务器分组和组内顺序。
 */
export async function updateAgentLayoutService(
  userId: number,
  items: AgentLayoutInput[]
) {
  try {
    if (!Array.isArray(items)) {
      return { success: false, message: "布局数据格式错误", status: 400 };
    }

    if (items.length === 0) {
      return { success: true, message: "服务器布局已保存", status: 200 };
    }

    const ids = items.map((item) => item.id);
    const uniqueIds = new Set(ids);
    const isValid = items.every(
      (item) =>
        Number.isInteger(item.id) &&
        item.id > 0 &&
        (item.group_name === null || typeof item.group_name === "string") &&
        Number.isInteger(item.sort_order) &&
        item.sort_order >= 0
    );

    if (!isValid || uniqueIds.size !== ids.length) {
      return { success: false, message: "布局数据无效", status: 400 };
    }

    const normalizedItems = items.map((item) => {
      const groupName = item.group_name?.trim() || null;
      return {
        ...item,
        group_name: groupName,
      };
    });

    if (normalizedItems.some((item) => (item.group_name?.length || 0) > 50)) {
      return { success: false, message: "分组名称不能超过 50 个字符", status: 400 };
    }

    const ownedAgents = await AgentRepository.getAgentsByIds(ids);
    if (
      ownedAgents.length !== ids.length ||
      ownedAgents.some((agent: Agent) => agent.created_by !== userId)
    ) {
      return { success: false, message: "无权修改部分服务器", status: 403 };
    }

    await AgentRepository.updateAgentLayout(normalizedItems);
    return { success: true, message: "服务器布局已保存", status: 200 };
  } catch (error) {
    console.error("保存服务器布局错误:", error);
    return {
      success: false,
      message: "保存服务器布局失败",
      error: error instanceof Error ? error.message : String(error),
      status: 500,
    };
  }
}

/**
 * 根据ID获取客户端详情
 * @param db 数据库连接
 * @param agentId 客户端ID
 * @returns 客户端详情
 */
export async function getAgentDetail(agentId: number, userId: number) {
  // 获取客户端信息
  const agent = await AgentRepository.getAgentById(agentId);

  if (!agent || agent.created_by !== userId) return null;

  // 不返回令牌，但保留其他所有字段
  const { token, ...rest } = agent;

  return {
    ...rest,
    traffic: trafficSummary(agent.traffic, true),
    ip_addresses: getFormattedIPAddresses(agent.ip_addresses as any),
  };
}

/**
 * 更新客户端信息
 * @param userId 当前用户
 * @param agentId 客户端ID
 * @param updateData 更新数据
 * @returns 更新结果
 */
export async function updateAgentService(
  userId: number,
  agentId: number,
  updateData: {
    traffic?: unknown;
    notification?: unknown;
    renewal?: unknown;
    geo_override?: unknown;
    name?: string;
    hostname?: string;
    ip_addresses?: string[];
    os?: string;
    version?: string;
    status?: string;
    remark?: string;
  }
) {
  try {
    // 获取当前客户端数据
    const agent = await AgentRepository.getAgentById(agentId);

    if (!agent || agent.created_by !== userId) {
      return { success: false, message: "客户端不存在", status: 404 };
    }

    // 验证数据
    if (updateData.name !== undefined && (typeof updateData.name !== "string" || !updateData.name.trim())) {
      return { success: false, message: "客户端名称不能为空", status: 400 };
    }

    const changes: Partial<Agent> = {};
    const edit = trafficEdit.optional().safeParse(updateData.traffic);
    if (!edit.success) return { success: false, message: "流量设置无效", status: 400 };
    const traffic = edit.data;
    if (updateData.renewal !== undefined) {
      const parsed = renewalSchema.nullable().safeParse(updateData.renewal);
      if (!parsed.success) return { success: false, message: "续费信息无效", status: 400 };
      changes.renewal = parsed.data;
    }
    if (updateData.geo_override !== undefined) {
      const parsed = manualLocation.nullable().safeParse(updateData.geo_override);
      if (!parsed.success) return { success: false, message: "位置数据无效", status: 400 };
      changes.geo_override = parsed.data;
    }
    if (updateData.ip_addresses) changes.ip_addresses = JSON.stringify(updateData.ip_addresses);
    if (typeof updateData.name === "string") changes.name = updateData.name.trim();
    for (const field of ["hostname", "os", "version", "status", "remark"] as const) {
      if (updateData[field] !== undefined) changes[field] = updateData[field] ?? null;
    }
    const statements = await itemRuleStatements(userId, "agent", agentId, updateData.notification);
    if (!statements) return { success: false, message: "通知设置无效", status: 400 };
    if (!Object.keys(changes).length && !statements.length && !traffic) {
      return { success: false, message: "缺少需要更新的字段", status: 400 };
    }
    const { token, ...updatedAgent } = await AgentRepository.updateAgent(agentId, changes, statements,
      traffic && { previous: agent.traffic, apply: (state: TrafficMeter | null) => configureTraffic(state, traffic) });

    return {
      success: true,
      message: "客户端信息已更新",
      agent: { ...updatedAgent, traffic: trafficSummary(updatedAgent.traffic, true) },
      status: 200,
    };
  } catch (error) {
    console.error("更新客户端错误:", error);
    return {
      success: false,
      message: "更新客户端失败",
      error: error instanceof Error ? error.message : String(error),
      status: 500,
    };
  }
}

/**
 * 删除客户端
 * @param agentId 客户端ID
 * @param userId 用户ID
 * @returns 删除结果
 */
export async function deleteAgentService(agentId: number, userId: number) {
  try {
    // 获取客户端信息
    const agent = await AgentRepository.getAgentById(agentId);
    if (!agent) {
      throw new Error("客户端不存在");
    }

    // 删除客户端通知设置
    await AgentRepository.deleteNotificationSettings("agent", agent.id, userId);

    // 执行删除客户端
    await AgentRepository.deleteAgent(agent.id);

    return true;
  } catch (error) {
    console.error("删除客户端错误:", error);
    throw error;
  }
}


/**
 * 生成客户端注册令牌
 * @param env 环境变量
 * @returns 生成结果
 */
export async function generateAgentToken(env: Bindings) {
  try {
    return await generateToken(env);
  } catch (error) {
    console.error("生成令牌错误:", error);
    throw new Error("生成令牌失败");
  }
}

/**
 * 验证客户端注册令牌
 * @param token 令牌
 * @param env 环境变量
 * @returns 验证结果
 */
export async function verifyAgentToken(token: string, env: Bindings) {
  try {
    return await verifyToken(token, env);
  } catch (error) {
    console.error("验证令牌错误:", error);
    return { valid: false, message: "令牌验证失败" };
  }
}

/**
 * 获取格式化后的IP地址
 * @param ipAddressesJson IP地址的JSON字符串
 * @returns 格式化后的IP地址
 */
export function getFormattedIPAddresses(
  ipAddressesJson: string | null
): string {
  try {
    if (!ipAddressesJson) return "未知";
    const ipArray = JSON.parse(String(ipAddressesJson));
    return Array.isArray(ipArray) && ipArray.length > 0
      ? ipArray.join(", ")
      : "未知";
  } catch (e) {
    return String(ipAddressesJson || "未知");
  }
}

export async function registerAgentService(
  env: Bindings,
  token: string,
  name: string,
  hostname: string | null = null,
  ipAddresses: string[] | null = null,
  os: string | null = null,
  version: string | null = null,
  location: AgentLocation | null = null
) {
  try {
    // 验证令牌
    if (!token) {
      return { success: false, message: "缺少注册令牌", status: 400 };
    }

    // 已注册的 Agent 使用 D1 中的令牌，不受首次注册期限或签名密钥轮换影响。
    const existingAgent = await AgentRepository.getAgentByToken(token);

    if (existingAgent && existingAgent.id) {
      return {
        success: true,
        message: "客户端已存在",
        status: 200,
        agent: {
          id: existingAgent.id,
        },
      };
    }

    // 验证令牌
    const tokenVerification = await verifyAgentToken(token, env);

    // 如果令牌无效，返回错误
    if (!tokenVerification.valid) {
      return {
        success: false,
        message: `注册令牌无效: ${tokenVerification.message}`,
        status: 400,
      };
    }

    // 查找管理员用户作为客户端创建者
    const adminId = await AgentRepository.getAdminUserId();

    // 创建新客户端
    const newAgent = await AgentRepository.createAgent(
      name,
      token,
      adminId,
      "active",
      hostname || "unknown",
      os || "unknown",
      version || "unknown",
      ipAddresses || [],
      null,
      location
    );

    return {
      success: true,
      message: "客户端注册成功",
      agent: { id: newAgent.id },
      status: 201,
    };
  } catch (error) {
    console.error("客户端注册错误:", error);
    return {
      success: false,
      message: "客户端注册失败",
      error: error instanceof Error ? error.message : String(error),
      status: 500,
    };
  }
}

export async function updateAgentStatusService(
  status: any,
  location: AgentLocation | null = null,
  waitUntil?: (task: Promise<void>) => void
) {
  try {
    const statusData = Array.isArray(status) ? status : [status];
    // 使用最后一条采样的系统时钟。旧版未上报时清空旧值，避免降级后继续显示过期时长。
    const latestSample = statusData.at(-1);
    const now = Math.floor(Date.now() / 1000);
    const bootTime = latestSample?.boot_time;
    const uptime = latestSample?.uptime;
    const hasBootTime = Number.isSafeInteger(bootTime) && bootTime > 0 && bootTime <= now;
    // 采集不到系统时间时两个值都可能为 0，只有开机时间有效时才接受 0 秒。
    const hasUptime = Number.isSafeInteger(uptime) && uptime <= now && (uptime > 0 || (uptime === 0 && hasBootTime));
    const report = {
      token: statusData[0]?.token,
      boot_time: hasBootTime ? bootTime : null,
      uptime: hasUptime ? uptime : null,
      ip_addresses: statusData[0]?.ip_addresses,
      hostname: statusData[0]?.hostname,
      os: statusData[0]?.os,
      version: statusData[0]?.version,
      keepalive: statusData[0]?.keepalive,
    };

    if (!report.token) {
      throw new Error("缺少API令牌");
    }
    // 通过token查找客户端
    const agent = await AgentRepository.getAgentByToken(report.token);

    if (!agent) throw new Error("客户端不存在");
    const { token, ...info } = report;

    const metrics = statusData.map((item) => ({
      agent_id: agent.id,
      timestamp: new Date().toISOString(),
      cpu_usage: item?.cpu?.usage,
      cpu_cores: item?.cpu?.cores,
      cpu_model: item?.cpu?.model_name,
      memory_total: item?.memory?.total,
      memory_used: item?.memory?.used,
      memory_free: item?.memory?.free,
      memory_usage_rate: item?.memory?.usage_rate,
      load_1: item?.load?.load1,
      load_5: item?.load?.load5,
      load_15: item?.load?.load15,
      disk_metrics: JSON.stringify(item?.disks || []),
      network_metrics: JSON.stringify(item?.network || []),
    }));

    const { recovered, previousDisks, traffic } = await AgentRepository.recordAgentReport(agent.id, {
      ...info,
      ip_addresses: JSON.stringify(info.ip_addresses),
      ...(location ? { geo_auto: location } : {}),
    }, metrics, agent.traffic, statusData);

    if (recovered) {
      const notification = handleAgentStatusNotification(agent.id, "online");
      if (waitUntil) waitUntil(notification);
      else await notification;
    }

    const latest = metrics[metrics.length - 1];
    const thresholdCheck = handleAgentThresholdNotification(
      { ...agent, hostname: info.hostname, os: info.os, ip_addresses: JSON.stringify(info.ip_addresses) },
      latest.cpu_usage, latest.memory_usage_rate, latest.disk_metrics, previousDisks, traffic,
    );
    if (waitUntil) waitUntil(thresholdCheck);
    else await thresholdCheck;

    return {
      agentId: agent.id,
    };
  } catch (error) {
    console.error("更新客户端状态错误:", error);
    throw error;
  }
}

export async function getAgentById(id: number): Promise<Agent | null> {
  const agent = await AgentRepository.getAgentById(id);
  return agent ?? null;
}

export async function getActiveAgents() {
  return await AgentRepository.getActiveAgents();
}

export async function setAgentInactive(id: number, lastUpdate: string) {
  return await AgentRepository.setAgentInactive(id, lastUpdate);
}

export async function getAgentMetrics(agentId: number, userId?: number) {
  return await AgentRepository.getAgentMetrics(agentId, userId);
}

export async function getLatestAgentMetrics(agentId: number, userId?: number) {
  return await AgentRepository.getLatestAgentMetrics(agentId, userId);
}
