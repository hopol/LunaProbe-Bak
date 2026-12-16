// 定期检查客户端状态的任务
import {
  getActiveAgents,
  setAgentInactive,
  getAgentById,
  getFormattedIPAddresses,
} from "../services";
import { shouldSendNotification, sendNotification } from "../services";
import { Hono } from "hono";
import { db } from "../config";
import { and, eq,lt } from "drizzle-orm";
import { notificationSettings,agentMetrics24h } from "../db/schema";

const agentTask = new Hono<{}>();

interface AgentResult {
  id: number;
  updated_at: string;
  keepalive: string | null;
}

export const checkAgentsStatus = async () => {
  try {
    const now = new Date();
    const activeAgents = await getActiveAgents();
    // 检查每个活跃客户端的最后更新时间
    for (const agent of activeAgents as AgentResult[]) {
      const lastUpdateTime = new Date(agent.updated_at);
      const timeDiff = now.getTime() - lastUpdateTime.getTime();

      // 如果超过5个监控周期没有更新状态，将客户端状态设置为inactive
      if (timeDiff > parseInt(agent.keepalive || "60") * 5 * 1000) {
        // 读取后若收到新心跳，或已有另一任务发送离线通知，跳过。
        if (!await setAgentInactive(agent.id, agent.updated_at)) continue;

        await handleAgentStatusNotification(agent.id, "offline");
      }
    }
  } catch (error) {
    console.error("定时任务: 检查客户端状态出错:", error);
  }
};

export async function handleAgentStatusNotification(
  agentId: number,
  status: "online" | "offline"
) {
  try {
    const agent = await getAgentById(agentId);
    if (!agent) return;

    const previousStatus = status === "online" ? "offline" : "online";
    const { shouldSend, channels } = await shouldSendNotification(
      agent.created_by,
      "agent",
      agentId,
      previousStatus,
      status
    );
    if (!shouldSend || channels.length === 0) return;

    const hostname = agent.hostname || "未知";
    const ipAddresses = getFormattedIPAddresses(agent.ip_addresses);
    const os = agent.os || "未知";
    const lastSeen = new Date(agent.updated_at).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" });
    const variables = {
      name: agent.name,
      status,
      previous_status: previousStatus,
      time: new Date().toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" }),
      hostname,
      ip_addresses: ipAddresses,
      os,
      error: status === "offline" ? "客户端连接超时" : "无",
      details: `主机名: ${hostname}\nIP地址: ${ipAddresses}\n操作系统: ${os}\n最后连接时间: ${lastSeen}`,
    };

    const result = await sendNotification("agent", agentId, variables, channels, agent.created_by);
    if (!result.success) {
      console.error(`客户端状态通知发送失败 (ID: ${agentId}, 状态: ${status})`);
    }
  } catch (error) {
    console.error(`处理客户端状态通知时出错 (ID: ${agentId}, 状态: ${status}):`, error);
  }
}

/**
 * 处理客户端阈值超出通知
 * 此函数可以单独调用，也可以在客户端上报数据时触发
 */
export async function handleAgentThresholdNotification(
  agentId: number,
  metricType: string,
  value: number
) {
  try {
    // 获取客户端配置
    const agent = await getAgentById(agentId);

    if (!agent) {
      console.error(`找不到客户端 (ID: ${agentId})`);
      throw new Error(`找不到客户端 (ID: ${agentId})`);
    }

    const userId = agent.created_by; // 获取 userId

    // 根据具体的指标类型
    let metricName = "";
    let threshold = 0;
    let shouldSend = false;

    // 查询特定设置
    const settings = await db
      .select()
      .from(notificationSettings)
      .where(
        and(
          eq(notificationSettings.enabled, 1),
          eq(notificationSettings.target_id, agentId),
          eq(notificationSettings.target_type, "agent"),
          eq(notificationSettings.user_id, userId) // 增加 userId 过滤
        )
      );

    // 如果没有特定设置，查询全局设置
    const globalSettings = settings.length === 0
      ? await db
          .select()
          .from(notificationSettings)
          .where(
            and(
              eq(notificationSettings.enabled, 1),
              eq(notificationSettings.target_type, "global-agent"),
              eq(notificationSettings.user_id, userId) // 增加 userId 过滤
            )
          )
      : null;
    
    // 使用特定设置或全局设置
    const finalSettings = settings.length === 0 ? globalSettings?.[0] : settings[0];

    if (!finalSettings) {
      console.log(
        `客户端 ${agent.name} (ID: ${agentId}) 没有可用的通知设置，不发送通知`
      );
      return;
    }

    // 根据指标类型检查阈值
    switch (metricType) {
      case "cpu":
        metricName = "CPU使用率";
        threshold = finalSettings.cpu_threshold;
        shouldSend = finalSettings.on_cpu_threshold && value >= threshold;
        break;
      case "memory":
        metricName = "内存使用率";
        threshold = finalSettings.memory_threshold;
        shouldSend = finalSettings.on_memory_threshold && value >= threshold;
        break;
      case "disk":
        metricName = "磁盘使用率";
        threshold = finalSettings.disk_threshold;
        shouldSend = finalSettings.on_disk_threshold && value >= threshold;
        break;
      default:
        return; // 不支持的指标类型
    }

    if (!shouldSend) {
      return;
    }

    // 获取通知渠道
    let channels = [];
    try {
      channels = JSON.parse(finalSettings.channels);
    } catch (e) {
      console.error(`解析通知渠道失败 (${agent.name}, ID: ${agentId}):`, e);
      return;
    }

    if (channels.length === 0) {
      console.log(
        `客户端 ${agent.name} (ID: ${agentId}) 没有配置通知渠道，不发送通知`
      );
      return;
    }

    console.log(
      `客户端 ${
        agent.name
      } (ID: ${agentId}) ${metricName}超过阈值(${value.toFixed(
        2
      )}% >= ${threshold}%)，发送通知...`
    );

    // 准备通知变量
    const variables = {
      name: agent.name,
      status: `${metricName}告警`,
      previous_status: "normal", // 添加previous_status变量
      time: new Date().toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" }),
      hostname: agent.hostname || "未知",
      ip_addresses: getFormattedIPAddresses(agent.ip_addresses),
      os: agent.os || "未知",
      error: `${metricName}(${value.toFixed(2)}%)超过阈值(${threshold}%)`,
      details: `${metricName}: ${value.toFixed(
        2
      )}%\n阈值: ${threshold}%\n主机名: ${
        agent.hostname || "未知"
      }\nIP地址: ${getFormattedIPAddresses(agent.ip_addresses)}\n操作系统: ${
        agent.os || "未知"
      }`,
    };

    // 发送通知
    const notificationResult = await sendNotification(
      "agent",
      agentId,
      variables,
      channels,
      userId // 修复: 传入 userId
    );

    if (notificationResult.success) {
      console.log(
        `客户端 ${agent.name} (ID: ${agentId}) ${metricName}告警通知发送成功`
      );
    } else {
      console.error(
        `客户端 ${agent.name} (ID: ${agentId}) ${metricName}告警通知发送失败`
      );
    }
  } catch (error) {
    console.error(`处理客户端阈值通知时出错 (ID: ${agentId}):`, error);
  }
}

// 在 Cloudflare Workers 中设置定时触发器
export default {
  async scheduled(event: any, env: any, ctx: any) {
    await checkAgentsStatus();
    // 获取24小时前的时间
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const hour = new Date().getUTCHours();
    const minute = new Date().getUTCMinutes();
    // 每隔6小时清理一次 metrics 24h 表数据

    if (hour % 6 === 0 && minute === 5) {
      console.log("定时任务: 正在清理 metrics 24h 表数据...");
      await db.delete(agentMetrics24h).where(lt(agentMetrics24h.timestamp, yesterday));
    }
  },
  fetch: agentTask.fetch,
};
