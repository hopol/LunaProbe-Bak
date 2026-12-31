import type { NotificationOverride } from "../../../shared/notifications";
import type { TrafficPlan } from "../../../shared/traffic";
import api from "./client";
import {
  Agent,
  AgentResponse,
  AgentsResponse,
  AgentWithLatestMetrics,
  MetricHistory,
  AgentLayoutItem,
} from "../types/agents";

export const generateToken = async (): Promise<{
  success: boolean;
  token?: string;
  message?: string;
}> => {
  try {
    const response = await api.post("/api/agents/token/generate");
    return response.data;
  } catch (error) {
    console.error("生成客户端注册令牌失败:", error);
    return {
      success: false,
      message: "生成客户端注册令牌失败",
    };
  }
};

export const getAllAgents = async (): Promise<AgentsResponse> => {
  const response = await api.get("/api/agents");
  return response.data;
};

export const getAgentsWithMetrics = async () => {
  const response = await api.get<{
    success: boolean;
    agents?: AgentWithLatestMetrics[];
    message?: string;
  }>("/api/agents?metrics=latest");
  return response.data;
};

export const updateAgentLayout = async (
  items: AgentLayoutItem[]
): Promise<{ success: boolean; message?: string }> => {
  const response = await api.put("/api/agents/layout", { items });
  return response.data;
};

export const getAgent = async (id: number): Promise<AgentResponse> => {
  const response = await api.get(`/api/agents/${id}`);
  return {
    success: true,
    agent: response.data.agent,
  };
};

export const deleteAgent = async (
  id: number
): Promise<{ success: boolean; message: string }> => {
  try {
    const response = await api.delete(`/api/agents/${id}`);
    return response.data;
  } catch (error) {
    console.error(`删除客户端 ${id} 失败:`, error);
    return {
      success: false,
      message: "删除客户端失败",
    };
  }
};

export const updateAgent = async (
  id: number,
  data: Partial<Omit<Agent, "traffic">> & {
    notification?: NotificationOverride;
    traffic?: { plan: TrafficPlan; used?: number };
  }
): Promise<AgentResponse> => {
  try {
    const response = await api.put(`/api/agents/${id}`, data);
    return response.data;
  } catch (error) {
    console.error(`更新客户端 ${id} 失败:`, error);
    return {
      success: false,
    };
  }
};

export const getAgentMetrics = async (
  id: number
): Promise<{
  success: boolean;
  agent?: MetricHistory[];
  message?: string;
}> => {
  try {
    const response = await api.get(`/api/agents/${id}/metrics`);
    return response.data;
  } catch (error) {
    console.error(`获取客户端 ${id} 的指标失败:`, error);
    return {
      success: false,
      message: "获取客户端指标失败",
    };
  }
};

export const getLatestAgentMetrics = async (
  id: number
): Promise<{
  success: boolean;
  agent?: MetricHistory;
  message?: string;
}> => {
  const response = await api.get(`/api/agents/${id}/metrics/latest`);
  return response.data;
};
