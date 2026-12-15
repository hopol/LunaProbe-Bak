// 监控类型定义
export interface Monitor {
  id: number;
  name: string;
  url: string;
  method: string;
  interval: number;
  timeout: number;
  expected_status: number;
  headers: Record<string, string>;
  body: string;
  created_by: number;
  active: boolean;
  status: string;
  response_time: number;
  last_checked: string;
  is_retrying: number; // 是否正在重试，0=否，1=是
  is_checking: number; // 是否正在检查，0=否，1=是
  last_status_code: number | null; // 最近一次检查的状态码
  last_error: string | null; // 最近一次检查的错误信息
  remark: string | null;
  created_at: string;
  updated_at: string;
}

// 监控历史记录类型
export interface MonitorStatusHistory {
  id: number;
  monitor_id: number;
  status: string;
  timestamp: string;
  response_time: number;
  status_code: number;
  error: string | null;
}

// 监控每日统计类型
export interface MonitorDailyStats {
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
