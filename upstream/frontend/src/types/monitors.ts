/**
 * 监控相关类型定义
 */

export interface Monitor {
  id: number;
  sort_order?: number;
  name: string;
  url: string;
  method: string;
  headers?: Record<string, string> | string | null;
  body?: string;
  remark?: string;
  expected_status?: number;
  interval: number;
  timeout: number;
  status: "up" | "down" | "pending" | "unknown" | "error";
  last_checked?: string;
  response_time?: number;
  user_id: number;
  created_by?: number;
  active?: number;
  is_retrying?: number; // 是否正在重试，0=否，1=是
  is_checking?: number; // 是否正在检查，0=否，1=是
  last_status_code?: number | null; // 最近一次检查的状态码
  last_error?: string | null; // 最近一次检查的错误信息
  created_at: string;
  updated_at: string;
}

export interface MonitorWithDailyStatsAndStatusHistory extends Monitor {
  dailyStats: DailyStats[];
  history: MonitorStatusHistory[];
}

export interface MonitorStatusHistory {
  id: number;
  monitor_id: number;
  status: "up" | "down";
  response_time?: number;
  timestamp?: string;
  status_code?: number;
  error?: string;
}

export interface MonitorStatusHistoryResponse {
  success: boolean;
  message: string;
  history?: MonitorStatusHistory[];
}

export interface MonitorResponse {
  success: boolean;
  message: string;
  monitor?: Monitor & { history?: MonitorStatusHistory[] };
}

export interface MonitorsResponse {
  success: boolean;
  message: string;
  monitors?: Monitor[];
}

export interface DailyStatsResponse {
  success: boolean;
  message: string;
  dailyStats?: DailyStats[];
}

export interface CreateMonitorRequest {
  name: string;
  url: string;
  method: string;
  headers?: Record<string, string>;
  body?: string;
  expected_status?: number;
  interval: number;
  timeout: number;
  remark?: string;
}

export interface UpdateMonitorRequest {
  name?: string;
  url?: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  expected_status?: number;
  interval?: number;
  timeout?: number;
  active?: boolean | number;
  remark?: string;
}

// 新增每日统计数据类型
export interface DailyStats {
  date: string;
  total_checks: number;
  up_checks: number;
  down_checks: number;
  avg_response_time: number;
  min_response_time: number;
  max_response_time: number;
  availability: number;
  monitor_id: number;
  created_at: string;
}
