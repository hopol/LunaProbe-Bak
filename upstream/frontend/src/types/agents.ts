export interface AgentLocation {
  country: string;
  city: string;
  latitude: number;
  longitude: number;
  ip?: string;
}

export interface AgentGeography {
  geo_auto?: AgentLocation | null;
  geo_override?: AgentLocation | null;
}

/**
 * 客户端相关类型定义
 */

export interface AgentTiming {
  updated_at: string;
  boot_time?: number | null;
  uptime?: number | null;
}

export interface Agent extends AgentGeography, AgentTiming {
  traffic?: import("../../../shared/traffic").TrafficSummary | null;
  renewal?: import("../../../shared/renewal").Renewal | null;
  id: number;
  status_changed_at?: string | null;
  name: string;
  hostname?: string;
  ip_addresses?: string;
  status:
  | "active"
  | "inactive"
  | "connecting"
  | "unknown"
  | "online"
  | "offline";
  version?: string;
  os?: string;
  created_at: string;
  remark?: string;
  group_name?: string | null;
  sort_order: number;
  metrics?: MetricHistory[];
}

export interface AgentWithLatestMetrics extends AgentGeography, AgentTiming {
  traffic?: import("../../../shared/traffic").TrafficSummary | null;
  renewal?: import("../../../shared/renewal").Renewal | null;
  id: number;
  name: string;
  hostname?: string;
  ip_addresses?: string;
  status:
  | "active"
  | "inactive"
  | "connecting"
  | "unknown"
  | "online"
  | "offline";
  version?: string;
  os?: string;
  created_at: string;
  remark?: string;
  group_name?: string | null;
  sort_order: number;
  metrics?: MetricHistory;
}

export interface AgentResponse {
  success: boolean;
  agent?: Agent;
}

export interface AgentsResponse {
  success: boolean;
  agents?: Agent[];
  message?: string;
}

export interface AgentLayoutItem {
  id: number;
  group_name: string | null;
  sort_order: number;
}

// 指标历史数据接口
export interface MetricHistory {
  id: number;
  agent_id: number;
  timestamp: string;
  cpu_usage?: number;
  cpu_cores?: number;
  cpu_model?: string;
  memory_total?: number;
  memory_used?: number;
  memory_free?: number;
  memory_usage_rate?: number;
  load_1?: number;
  load_5?: number;
  load_15?: number;
  disk_metrics?: string; // JSON字符串
  network_metrics?: string; // JSON字符串
}

// 指标类型定义
export type MetricType = "cpu" | "memory" | "disk" | "network" | "load";
