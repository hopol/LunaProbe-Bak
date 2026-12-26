import type { NotificationOverride } from "../../../shared/notifications";
import api from "./client";
import type { MonitorStatusHistory } from "../types/monitors";
import {
  MonitorResponse,
  MonitorsResponse,
  CreateMonitorRequest,
  UpdateMonitorRequest,
  MonitorStatusHistoryResponse,
  DailyStatsResponse,
} from "../types/monitors";

// 获取所有监控
export const getAllMonitors = async (): Promise<MonitorsResponse> => {
  const response = await api.get<MonitorsResponse>("/api/monitors");
  return response.data;
};

export interface MonitorChange {
  monitor_id: number;
  previous: MonitorStatusHistory["status"];
  status: MonitorStatusHistory["status"];
  timestamp: string;
}

export async function getMonitorChanges() {
  const response = await api.get<{ changes: MonitorChange[] }>("/api/monitors/changes");
  return response.data.changes;
}

export async function saveMonitorOrder(ids: number[]) {
  const response = await api.put<{ success: boolean }>("/api/monitors/order", { ids });
  return response.data.success;
}

// 获取所有每日统计
export const getAllDailyStats = async (): Promise<DailyStatsResponse> => {
  const response = await api.get<DailyStatsResponse>("/api/monitors/daily");
  return response.data;
};

// 获取单个监控每日统计
export const getMonitorDailyStats = async (id: number): Promise<DailyStatsResponse> => {
  const response = await api.get<DailyStatsResponse>(`/api/monitors/${id}/daily`);
  return response.data;
};

// 获取单个监控
export const getMonitor = async (id: number): Promise<MonitorResponse> => {
  const response = await api.get<MonitorResponse>(`/api/monitors/${id}`);
  return response.data;
};

// 创建监控
export const createMonitor = async (
  data: CreateMonitorRequest
): Promise<MonitorResponse> => {
  const response = await api.post<MonitorResponse>("/api/monitors", data);
  return response.data;
};

// 更新监控
export const updateMonitor = async (
  id: number,
  data: UpdateMonitorRequest & { notification?: NotificationOverride }
): Promise<MonitorResponse> => {
  const response = await api.put<MonitorResponse>(`/api/monitors/${id}`, data);
  return response.data;
};

// 删除监控
export const deleteMonitor = async (id: number): Promise<MonitorResponse> => {
  const response = await api.delete<MonitorResponse>(`/api/monitors/${id}`);
  return response.data;
};

// 获取单个监控历史 24小时内
export const getMonitorStatusHistoryById = async (
  id: number
): Promise<MonitorStatusHistoryResponse> => {
  const response = await api.get<MonitorStatusHistoryResponse>(
    `/api/monitors/${id}/history`
  );
  return response.data;
};

// 获取所有监控历史 24小时内
export const getAllMonitorHistory =
  async (): Promise<MonitorStatusHistoryResponse> => {
    const response = await api.get<MonitorStatusHistoryResponse>(
      `/api/monitors/history`
    );
    return response.data;
  };

// 手动检查监控
export const checkMonitor = async (
  id: number
): Promise<MonitorStatusHistoryResponse> => {
  const response = await api.post<MonitorStatusHistoryResponse>(
    `/api/monitors/${id}/check`
  );
  return response.data;
};
