import { diskCapacity } from "../../../shared/disk";
import { formatTraffic } from "../../../shared/traffic";
import { trafficLevel, type TrafficMeter } from "../models/traffic";
import { claimTrafficAlert, retryTrafficAlertLater } from "../repositories/agent";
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
import { lt } from "drizzle-orm";
import { agentMetrics24h } from "../db/schema";
import { effectiveSettings } from "../repositories/notification";
import { agentRules, type Agent } from "../models";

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
      last_seen: lastSeen,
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

// 一次上报只读取一次规则；同一批次内的多个超限指标合并发送。
export async function handleAgentThresholdNotification(
  agent: Pick<Agent, "id" | "created_by" | "name" | "hostname" | "ip_addresses" | "os">,
  cpu: number,
  memory: number,
  disks: string,
  previousDisks: string | null,
  traffic: TrafficMeter | null,
) {
  try {
    const row = await effectiveSettings(agent.created_by, "agent", agent.id);
    if (!row) return;
    const rules = agentRules(row);
    if (!rules.channels.length) return;

    const disk = rules.onDiskThreshold ? diskCapacity(disks)?.percent : undefined;
    const diskExceeded = disk !== undefined && disk >= rules.diskThreshold;
    const diskCrossed = diskExceeded && (diskCapacity(previousDisks)?.percent ?? -1) < rules.diskThreshold;
    const exceeded = [
      { name: "CPU", value: cpu, enabled: rules.onCpuThreshold, threshold: rules.cpuThreshold },
      { name: "内存", value: memory, enabled: rules.onMemoryThreshold, threshold: rules.memoryThreshold },
      { name: "磁盘总", value: disk ?? NaN, enabled: diskCrossed, threshold: rules.diskThreshold },
    ].filter(metric => metric.enabled && Number.isFinite(metric.value) && metric.value >= metric.threshold);
    const lines = exceeded.map(metric =>
      `${metric.name}使用率：${metric.value.toFixed(1)}%（阈值 ${metric.threshold}%）`
    );
    const events = exceeded.length ? [exceeded.map(metric => metric.name).join("、") + "使用率告警"] : [];
    let claimedLevel = 0;
    if (rules.onTrafficThreshold && traffic?.current.quota) {
      const level = trafficLevel(traffic.current);
      const coolingDown = traffic.retry?.level === level && Date.now() < traffic.retry.after;
      // 同次上报跨过多档只提示最高档，已经提醒过的档位在本周期内不再发送。
      if (!coolingDown && level > traffic.notified && await claimTrafficAlert(agent.id, traffic, level)) {
        claimedLevel = level;
        const { used, quota, end } = traffic.current;
        events.push("月流量达到 " + level + "%");
        lines.push(`本期流量：${formatTraffic(used)} / ${formatTraffic(quota)}（${(used / quota * 100).toFixed(1)}%）`,
          `重置时间：${end} 00:00（UTC+8）`);
      }
    }
    if (!events.length) return;
    const details = lines.join("\n");
    const variables = {
      name: agent.name,
      status: events.join(" · "),
      previous_status: "normal",
      time: new Date().toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" }),
      hostname: agent.hostname || "未知",
      ip_addresses: getFormattedIPAddresses(agent.ip_addresses),
      os: agent.os || "未知",
      error: details,
      details,
    };
    const result = await sendNotification("agent", agent.id, variables, rules.channels, agent.created_by);
    if (!result.success && claimedLevel && traffic) {
      await retryTrafficAlertLater(agent.id, traffic, claimedLevel);
    }
  } catch (error) {
    console.error("处理客户端阈值通知失败", agent.id, error);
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
