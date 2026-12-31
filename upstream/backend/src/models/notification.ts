import { defaultReminder, type ReminderRule } from "../../../shared/renewal";
import { defaultSubscriptionRules, type SubscriptionRules } from "../../../shared/subscriptions";
import type { GlobalRules, AgentRules, MonitorRules } from "../../../shared/notifications";

// 通知渠道类型定义
export interface NotificationChannel {
  id: number;
  name: string;
  type: string; // email, telegram
  config: string; // JSON字符串
  enabled: boolean;
  created_by: number;
  created_at: string;
  updated_at: string;
}

// 通知模板类型定义
export interface NotificationTemplate {
  id: number;
  name: string;
  type: string; // default, custom
  subject: string;
  content: string;
  is_default: boolean;
  is_custom: boolean;
  created_by: number;
  created_at: string;
  updated_at: string;
}

// 统一通知设置类型定义
export interface NotificationSettings {
  on_traffic_threshold?: boolean;
  renewal_reminder?: ReminderRule | null;
  id: number;
  user_id: number;
  target_type: string; // global-monitor, global-agent, monitor, agent
  target_id: number | 0; // 当target_type为monitor或agent时有效，存储monitor_id或agent_id

  enabled: boolean;
  on_down: boolean; // 适用于monitor类型
  on_recovery: boolean; // 适用于monitor和agent类型

  on_offline: boolean; // 适用于agent类型
  on_cpu_threshold: boolean; // 适用于agent类型
  cpu_threshold: number; // 适用于agent类型
  on_memory_threshold: boolean; // 适用于agent类型
  memory_threshold: number; // 适用于agent类型
  on_disk_threshold: boolean; // 适用于agent类型
  disk_threshold: number; // 适用于agent类型

  channels: string; // JSON字符串数组，存储channel IDs

  created_at: string;
  updated_at: string;
}

// 通知历史记录类型定义
export interface NotificationHistory {
  id: number;
  type: string; // monitor, agent, system
  target_id: number | null; // monitor_id或agent_id，系统通知为null
  channel_id: number;
  template_id: number;
  status: string; // success, failed, pending
  content: string;
  error: string | null;
  sent_at: string;
}

// 前端接口所需的通知配置类型
export interface NotificationConfig {
  channels: NotificationChannel[];
  templates: NotificationTemplate[];
  settings: GlobalRules;
}

function channelIds(raw: string | undefined): number[] {
  try {
    const ids: unknown = JSON.parse(raw || "[]");
    if (Array.isArray(ids)) return [...new Set(ids.map(Number).filter(id => Number.isSafeInteger(id) && id > 0))];
  } catch {
    // 无效的历史配置不能阻塞其他项目或改用全局渠道。
  }
  return [];
}

function commonRules(row?: NotificationSettings | null) {
  return {
    enabled: !!row?.enabled,
    onRecovery: row ? !!row.on_recovery : true,
    channels: channelIds(row?.channels),
  };
}

export function monitorRules(row?: NotificationSettings | null): MonitorRules {
  return { ...commonRules(row), onDown: row ? !!row.on_down : true };
}

export function subscriptionRules(row?: NotificationSettings | null): SubscriptionRules {
  return {
    enabled: !!row?.enabled,
    channels: channelIds(row?.channels),
    reminder: row?.renewal_reminder ?? defaultSubscriptionRules.reminder,
  };
}

export function agentRules(row?: NotificationSettings | null): AgentRules {
  return {
    ...commonRules(row),
    reminder: row?.renewal_reminder ?? defaultReminder,
    onOffline: row ? !!row.on_offline : true,
    onCpuThreshold: !!row?.on_cpu_threshold,
    cpuThreshold: row?.cpu_threshold ?? 90,
    onMemoryThreshold: !!row?.on_memory_threshold,
    memoryThreshold: row?.memory_threshold ?? 85,
    onDiskThreshold: !!row?.on_disk_threshold,
    onTrafficThreshold: !!(row?.on_traffic_threshold ?? true),
    diskThreshold: row?.disk_threshold ?? 90,
  };
}
