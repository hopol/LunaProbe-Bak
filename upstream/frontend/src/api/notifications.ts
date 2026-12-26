import { isAxiosError } from "axios";
import type { ItemNotifications } from "../../../shared/notifications";
import api from "./client";
import type {
  NotificationChannel,
  NotificationConfig,
  NotificationTemplate,
} from "../types/notification";

type BackendNotificationChannel = {
  id: number;
  name: string;
  type: string;
  config: string | Record<string, unknown> | null;
  enabled: number | boolean;
  created_by?: number;
  created_at?: string;
  updated_at?: string;
};

type BackendNotificationTemplate = {
  id: number;
  name: string;
  type: string;
  subject: string;
  content: string;
  is_default: number | boolean;
  is_custom: number | boolean;
  created_by?: number;
  created_at?: string;
  updated_at?: string;
};

export type NotificationSettings = NotificationConfig["settings"];

export interface NotificationConfigResponse {
  success: boolean;
  message?: string;
  data?: NotificationConfig;
}

const parseChannelConfig = (
  config: BackendNotificationChannel["config"]
): Record<string, unknown> => {
  if (!config) {
    return {};
  }

  if (typeof config === "string") {
    try {
      const parsed = JSON.parse(config);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch (error) {
      console.error("解析通知渠道配置失败:", error);
    }
    return {};
  }

  if (typeof config === "object" && !Array.isArray(config)) {
    return config as Record<string, unknown>;
  }

  return {};
};

const normalizeBoolean = (value: unknown, fallback = false): boolean => {
  if (typeof value === "boolean") {
    return value;
  }

  if (typeof value === "number") {
    return value !== 0;
  }

  if (typeof value === "string") {
    return value === "1" || value.toLowerCase() === "true";
  }

  return fallback;
};

const transformChannel = (
  channel: BackendNotificationChannel
): NotificationChannel => ({
  id: Number(channel.id),
  name: channel.name,
  type: channel.type,
  config: parseChannelConfig(channel.config),
  enabled: normalizeBoolean(channel.enabled, true),
  createdBy: channel.created_by,
  createdAt: channel.created_at,
  updatedAt: channel.updated_at,
});

const transformTemplate = (
  template: BackendNotificationTemplate
): NotificationTemplate => ({
  id: Number(template.id),
  name: template.name,
  type: template.type,
  subject: template.subject,
  content: template.content,
  isDefault: normalizeBoolean(template.is_default, false),
  isCustom: normalizeBoolean(template.is_custom, true),
  createdBy: template.created_by,
  createdAt: template.created_at,
  updatedAt: template.updated_at,
});

// 获取完整的通知配置
export const getNotificationConfig =
  async (): Promise<NotificationConfigResponse> => {
    try {
      const response = await api.get<{
        success: boolean;
        message?: string;
        data?: {
          channels?: BackendNotificationChannel[];
          templates?: BackendNotificationTemplate[];
          settings: NotificationSettings;
        };
      }>("/api/notifications");

      const backendData = response.data.data;

      if (!backendData) {
        return {
          success: response.data.success,
          message: response.data.message,
        };
      }

      const channels = Array.isArray(backendData.channels)
        ? (backendData.channels as BackendNotificationChannel[]).map(
            transformChannel
          )
        : [];

      const templates = Array.isArray(backendData.templates)
        ? (backendData.templates as BackendNotificationTemplate[]).map(
            transformTemplate
          )
        : [];

      return {
        success: response.data.success,
        message: response.data.message,
        data: {
          channels,
          templates,
          settings: backendData.settings,
        },
      };
    } catch (error) {
      console.error("获取通知配置失败:", error);
      return {
        success: false,
        message: "获取通知配置失败",
      };
    }
  };

// 获取通知渠道列表
export const getNotificationChannels = async (): Promise<{
  success: boolean;
  message?: string;
  channels?: NotificationChannel[];
}> => {
  try {
    const response = await api.get<{
      success: boolean;
      message?: string;
      data?: BackendNotificationChannel[];
    }>("/api/notifications/channels");

    const channels = Array.isArray(response.data.data)
      ? response.data.data.map(transformChannel)
      : [];

    return {
      success: response.data.success,
      message: response.data.message,
      channels,
    };
  } catch (error) {
    console.error("获取通知渠道失败:", error);
    return {
      success: false,
      message: "获取通知渠道失败",
    };
  }
};

// 获取通知模板列表
export const getNotificationTemplates = async (): Promise<{
  success: boolean;
  message?: string;
  templates?: NotificationTemplate[];
}> => {
  try {
    const response = await api.get<{
      success: boolean;
      message?: string;
      data?: BackendNotificationTemplate[];
    }>("/api/notifications/templates");

    const templates = Array.isArray(response.data.data)
      ? response.data.data.map(transformTemplate)
      : [];

    return {
      success: response.data.success,
      message: response.data.message,
      templates,
    };
  } catch (error) {
    console.error("获取通知模板失败:", error);
    return {
      success: false,
      message: "获取通知模板失败",
    };
  }
};

export async function saveNotificationSettings(settings: NotificationSettings) {
  await api.put("/api/notifications/settings", settings);
}

export async function getItemNotifications(type: "monitor" | "agent", id: number) {
  const response = await api.get<ItemNotifications>("/api/notifications/settings/" + type + "/" + id);
  return response.data;
}

export type ChannelTestResult = "sent" | "invalid" | "expired" | "timeout" | "failed" | "network";

export async function testNotificationChannel(
  channel: Pick<NotificationChannel, "type" | "config">,
  language: string
): Promise<ChannelTestResult> {
  try {
    const response = await api.post<{ success: boolean }>("/api/notifications/channels/test", channel, {
      params: { lang: language.startsWith("en") ? "en" : "zh" },
      timeout: 15000,
      validateStatus: () => true,
    });
    if (response.status === 400) return "invalid";
    if (response.status === 401) return "expired";
    if (response.status === 504) return "timeout";
    return response.status === 200 && response.data?.success ? "sent" : "failed";
  } catch (error) {
    // 请求配置中包含密钥，不记录 Axios 错误对象。
    return isAxiosError(error) && error.code === "ECONNABORTED" ? "timeout" : "network";
  }
}

// 创建通知渠道
export const createNotificationChannel = async (
  channel: Omit<NotificationChannel, "id" | "createdBy" | "createdAt" | "updatedAt">
): Promise<{
  success: boolean;
  message?: string;
  channelId?: number;
}> => {
  try {
    const response = await api.post<{
      success: boolean;
      message?: string;
      data?: { id: number };
    }>("/api/notifications/channels", channel);

    return {
      success: response.data.success,
      message: response.data.message,
      channelId: response.data.data?.id,
    };
  } catch (error) {
    console.error("创建通知渠道失败:", error);
    return {
      success: false,
      message: "创建通知渠道失败",
    };
  }
};

// 更新通知渠道
export const updateNotificationChannel = async (
  id: number,
  channel: Partial<
    Omit<NotificationChannel, "id" | "createdBy" | "createdAt" | "updatedAt">
  >
): Promise<{
  success: boolean;
  message?: string;
}> => {
  try {
    const payload: Record<string, unknown> = {};
    if (channel.name !== undefined) payload.name = channel.name;
    if (channel.type !== undefined) payload.type = channel.type;
    if (channel.config !== undefined) payload.config = channel.config;
    if (channel.enabled !== undefined) payload.enabled = channel.enabled;

    const response = await api.put<{
      success: boolean;
      message?: string;
    }>(`/api/notifications/channels/${id}`, payload);

    return response.data;
  } catch (error) {
    console.error("更新通知渠道失败:", error);
    return {
      success: false,
      message: "更新通知渠道失败",
    };
  }
};

// 删除通知渠道
export const deleteNotificationChannel = async (
  id: number
): Promise<{
  success: boolean;
  message?: string;
}> => {
  try {
    const response = await api.delete<{
      success: boolean;
      message?: string;
    }>(`/api/notifications/channels/${id}`);

    return response.data;
  } catch (error) {
    console.error("删除通知渠道失败:", error);
    return {
      success: false,
      message: "删除通知渠道失败",
    };
  }
};

// 创建通知模板
export const createNotificationTemplate = async (
  template: Omit<NotificationTemplate, "id" | "createdBy" | "createdAt" | "updatedAt">
): Promise<{
  success: boolean;
  message?: string;
  templateId?: number;
}> => {
  try {
    const payload = {
      name: template.name,
      type: template.type,
      subject: template.subject,
      content: template.content,
      is_default: template.isDefault,
      is_custom: template.isCustom,
    };

    const response = await api.post<{
      success: boolean;
      message?: string;
      data?: { id: number };
    }>("/api/notifications/templates", payload);

    return {
      success: response.data.success,
      message: response.data.message,
      templateId: response.data.data?.id,
    };
  } catch (error) {
    console.error("创建通知模板失败:", error);
    return {
      success: false,
      message: "创建通知模板失败",
    };
  }
};

// 更新通知模板
export const updateNotificationTemplate = async (
  id: number,
  template: Partial<
    Omit<NotificationTemplate, "id" | "createdBy" | "createdAt" | "updatedAt">
  >
): Promise<{
  success: boolean;
  message?: string;
}> => {
  try {
    const payload: Record<string, unknown> = {};
    if (template.name !== undefined) payload.name = template.name;
    if (template.type !== undefined) payload.type = template.type;
    if (template.subject !== undefined) payload.subject = template.subject;
    if (template.content !== undefined) payload.content = template.content;
    if (template.isCustom !== undefined) payload.is_custom = template.isCustom;
    if (template.isDefault !== undefined) {
      payload.is_default = template.isDefault;
    }

    const response = await api.put<{ success: boolean; message?: string }>(
      `/api/notifications/templates/${id}`,
      payload
    );
    return response.data;
  } catch (error) {
    console.error("更新通知模板失败:", error);
    return {
      success: false,
      message: "更新通知模板失败",
    };
  }
};

// 删除通知模板
export const deleteNotificationTemplate = async (
  id: number
): Promise<{
  success: boolean;
  message?: string;
}> => {
  try {
    const response = await api.delete(`/api/notifications/templates/${id}`);
    return response.data;
  } catch (error) {
    console.error("删除通知模板失败:", error);
    return {
      success: false,
      message: "删除通知模板失败",
    };
  }
};

// 获取通知历史记录
export const getNotificationHistory = async (params: {
  type?: string;
  targetId?: number;
  status?: string;
  limit?: number;
  offset?: number;
}): Promise<{
  success: boolean;
  message?: string;
  data?: any[];
}> => {
  try {
    // 构建查询参数
    const queryParams = new URLSearchParams();
    if (params.type) queryParams.append("type", params.type);
    if (params.targetId !== undefined)
      queryParams.append("targetId", params.targetId.toString());
    if (params.status) queryParams.append("status", params.status);
    if (params.limit !== undefined)
      queryParams.append("limit", params.limit.toString());
    if (params.offset !== undefined)
      queryParams.append("offset", params.offset.toString());

    const url = `/api/notifications/history?${queryParams.toString()}`;
    const response = await api.get(url);

    return response.data;
  } catch (error) {
    console.error("获取通知历史记录失败:", error);
    return {
      success: false,
      message: "获取通知历史记录失败",
    };
  }
};
