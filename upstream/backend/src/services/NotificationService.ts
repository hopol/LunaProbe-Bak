import type { ChannelTest } from "../models/channelTest";
import { defaultTemplates, renderAlert, type Tone } from "../../../shared/notificationTemplates";
import { renderNotificationEmail } from "../../../shared/notificationEmail";
import { formatSender } from "../../../shared/mailSender";
import * as models from "../models";
import * as repositories from "../repositories";

// 通知渠道相关服务
export async function getNotificationChannels(userId: number): Promise<
  models.NotificationChannel[]
> {
  return await repositories.getNotificationChannels(userId);
}

export async function getNotificationChannelById(
  id: number,
  userId: number
): Promise<models.NotificationChannel | null> {
  return await repositories.getNotificationChannelById(id, userId);
}

export async function createNotificationChannel(
  channel: Omit<models.NotificationChannel, "id" | "created_at" | "updated_at">
): Promise<{ success: boolean; id?: number; message?: string }> {
  try {
    // @ts-ignore
    const id = await repositories.createNotificationChannel(channel);
    return { success: true, id };
  } catch (error) {
    console.error("创建通知渠道失败:", error);
    return {
      success: false,
      message: error instanceof Error ? error.message : "创建通知渠道失败",
    };
  }
}

export async function updateNotificationChannel(
  id: number,
  userId: number,
  channel: Partial<
    Omit<models.NotificationChannel, "id" | "created_at" | "updated_at">
  >
): Promise<{ success: boolean; message?: string }> {
  try {
    const result = await repositories.updateNotificationChannel(id, userId, channel);
    return {
      success: result,
      message: result ? "通知渠道更新成功" : "通知渠道不存在或未做任何更改",
    };
  } catch (error) {
    console.error("更新通知渠道失败:", error);
    return {
      success: false,
      message: error instanceof Error ? error.message : "更新通知渠道失败",
    };
  }
}

export async function deleteNotificationChannel(
  id: number,
  userId: number,
): Promise<{ success: boolean; message?: string }> {
  try {
    const result = await repositories.deleteNotificationChannel(id, userId);
    return {
      success: result,
      message: result ? "通知渠道删除成功" : "通知渠道不存在",
    };
  } catch (error) {
    console.error("删除通知渠道失败:", error);
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message
          : "删除通知渠道失败，可能存在关联数据",
    };
  }
}

// 通知模板相关服务
export async function getNotificationTemplates(userId: number): Promise<
  models.NotificationTemplate[]
> {
  return await repositories.getNotificationTemplates(userId);
}

export async function getNotificationTemplateById(
  id: number,
  userId: number,
): Promise<models.NotificationTemplate | null> {
  return await repositories.getNotificationTemplateById(id, userId);
}

export async function createNotificationTemplate(
  template: Omit<
    models.NotificationTemplate,
    "id" | "created_at" | "updated_at"
  >
): Promise<{ success: boolean; id?: number; message?: string }> {
  try {
    const id = await repositories.createNotificationTemplate(template);
    return { success: true, id };
  } catch (error) {
    console.error("创建通知模板失败:", error);
    return {
      success: false,
      message: error instanceof Error ? error.message : "创建通知模板失败",
    };
  }
}

export async function updateNotificationTemplate(
  id: number,
  userId: number,
  template: Partial<
    Omit<models.NotificationTemplate, "id" | "created_at" | "updated_at">
  >
): Promise<{ success: boolean; message?: string }> {
  try {
    const result = await repositories.updateNotificationTemplate(id, userId, template);
    return {
      success: result,
      message: result ? "通知模板更新成功" : "通知模板不存在或未做任何更改",
    };
  } catch (error) {
    console.error("更新通知模板失败:", error);
    return {
      success: false,
      message: error instanceof Error ? error.message : "更新通知模板失败",
    };
  }
}

export async function deleteNotificationTemplate(
  id: number,
  userId: number,
): Promise<{ success: boolean; message?: string }> {
  try {
    const result = await repositories.deleteNotificationTemplate(id, userId);
    return {
      success: result,
      message: result ? "通知模板删除成功" : "通知模板不存在",
    };
  } catch (error) {
    console.error("删除通知模板失败:", error);
    return {
      success: false,
      message: error instanceof Error ? error.message : "删除通知模板失败",
    };
  }
}

// 通知设置相关服务,获取所有的通知设置
export async function getNotificationConfig(userId: number): Promise<models.NotificationConfig> {
  return await repositories.getNotificationConfig(userId);
}

export async function createOrUpdateSettings(
  settings: Omit<
    models.NotificationSettings,
    "id" | "created_at" | "updated_at"
  >
): Promise<{ success: boolean; id?: number; message?: string }> {
  try {
    const id = await repositories.createOrUpdateSettings(settings);
    return { success: true, id };
  } catch (error) {
    console.error("保存通知设置失败:", error);
    return {
      success: false,
      message: error instanceof Error ? error.message : "保存通知设置失败",
    };
  }
}

// 通知历史相关服务
export async function getNotificationHistory(filter: {
  type?: string | undefined;
  targetId?: number | undefined;
  status?: string | undefined;
  limit?: number | undefined;
  offset?: number | undefined;
}): Promise<{ total: number; records: models.NotificationHistory[] }> {
  return await repositories.getNotificationHistory(filter);
}

// 试发复用正式发送器，但不需要保存渠道或加载告警规则。
type DeliveryChannel = Pick<models.NotificationChannel, "name" | "type" | "config" | "enabled"> & {
  id?: number;
  testSignal?: AbortSignal;
};

function sendRequest(channel: DeliveryChannel, url: string, options: RequestInit) {
  if (!channel.testSignal) return fetch(url, options);
  // 未保存的 Webhook 只允许请求校验过的地址。
  return fetch(url, { ...options, signal: channel.testSignal, redirect: "manual" });
}

export async function testNotificationChannel({ type, config }: ChannelTest, english: boolean) {
  const name = {
    telegram: "Telegram", resend: "Resend",
    feishu: english ? "Feishu" : "飞书", wecom: english ? "WeCom" : "企业微信",
  }[type];
  const time = new Date().toLocaleString(english ? "en-US" : "zh-CN", { timeZone: "Asia/Shanghai" });
  const subject = english ? "🔔 LunaProbe · Test notification" : "🔔 LunaProbe · 测试通知";
  const content = english
    ? `Channel: ${name}\nSent at: ${time} (UTC+8)`
    : `通知渠道：${name}\n发送时间：${time}（UTC+8）`;
  const testSignal = AbortSignal.timeout(10000);
  const result = await sendNotificationByChannel({
    type, name, config: JSON.stringify(config), enabled: true, testSignal,
  }, subject, content);
  if (result.success) return "sent";
  return testSignal.aborted ? "timeout" : "failed";
}

// 通知渠道配置接口定义
interface TelegramConfig {
  botToken: string;
  chatId: string;
}

// 邮件配置接口
interface ResendConfig {
  apiKey: string;
  from: string;
  fromName?: string;
  to: string;
}

// 飞书配置接口
interface FeishuConfig {
  webhookUrl: string;
}

// 企业微信配置接口
interface WeComConfig {
  webhookUrl: string;
}



/**
 * 解析通知渠道配置
 */
function parseChannelConfig<T>(channel: DeliveryChannel): T {
  // 解析错误可能包含原始密钥，日志仅保留渠道 ID。
  if (typeof channel.config === "string") {
    try {
      return JSON.parse(channel.config) as T;
    } catch {
      console.error(`通知渠道 ${channel.id ?? "test"} 的配置格式无效`);
      return {} as T;
    }
  }
  return (channel.config ?? {}) as T;
}


// =================================================================
// Section: 各渠道发送器实现 (Sender Implementations)
// =================================================================

async function sendResendNotification(
  channel: DeliveryChannel,
  subject: string,
  content: string,
  tone: Tone = "info"
): Promise<{ success: boolean; error?: string }> {
  try {
    console.log(
      `[Resend通知] 开始处理Resend通知发送，渠道ID=${channel.id ?? "test"}，名称=${channel.name}`
    );

    // 解析渠道配置
    const config = parseChannelConfig<ResendConfig>(channel);

    // 检查必要参数
    if (!config.apiKey) {
      console.error(`[Resend通知] 缺少必要参数: apiKey`);
      return { success: false, error: "Resend API密钥不能为空" };
    }

    if (!config.from) {
      console.error(`[Resend通知] 缺少必要参数: from`);
      return { success: false, error: "Resend发件人不能为空" };
    }

    if (!config.to) {
      console.error(`[Resend通知] 缺少必要参数: to`);
      return { success: false, error: "Resend收件人不能为空" };
    }

    // 提取配置
    const apiKey = config.apiKey;
    const from = formatSender(config);
    if (!from) return { success: false, error: "发件人名称或邮箱格式无效" };
    const to = config.to.split(",").map((email) => email.trim());

    // 构建请求数据
    const requestData = {
      from,
      to,
      subject,
      text: content,
      html: renderNotificationEmail({ subject, content, tone }),
    };


    // 发送API请求
    console.log(`[Resend通知] 开始发送API请求到 https://api.resend.com/emails`);
    const response = await sendRequest(channel, "https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(requestData),
    });

    console.log(`[Resend通知] 收到API响应，状态码: ${response.status}`);

    // 解析响应
    const responseData = await response.json();

    if (response.ok && responseData.id) {
      console.log("[Resend通知] 发送成功");
      return { success: true };
    } else {
      return {
        success: false,
        error:
          responseData.message || `发送失败，HTTP状态码: ${response.status}`,
      };
    }
  } catch (error) {
    if (!channel.testSignal) console.error("[Resend通知] 发送Resend通知失败:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

/**
 * 发送Telegram通知
 */
async function sendTelegramNotification(
  channel: DeliveryChannel,
  subject: string,
  content: string
): Promise<{ success: boolean; error?: string }> {
  try {
    // 解析配置
    const config = parseChannelConfig<TelegramConfig>(channel);

    // 获取Bot令牌和聊天ID
    const botToken = config.botToken;
    const chatId = config.chatId;

    // 组合主题和内容
    const message = `${subject}\n\n${content}`;

    // 使用POST请求，避免URL中使用chat_id出现的问题
    const apiEndpoint = `https://api.telegram.org/bot${botToken}/sendMessage`;

    // 准备请求体
    const requestBody = {
      chat_id: chatId,
      text: message,
    };

    console.log("[Telegram通知] 开始发送POST请求...");
    const response = await sendRequest(channel, apiEndpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(requestBody),
    });

    const responseData = await response.json();

    if (response.ok && responseData.ok === true) {
      console.log("[Telegram通知] 发送成功:", responseData.result?.message_id);
      return { success: true };
    } else {
      return {
        success: false,
        error: responseData.description || "发送失败",
      };
    }
  } catch (error) {
    if (!channel.testSignal) console.error("发送Telegram通知失败:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

// =================================================================
// Section: 新的通知发送器抽象层 (Refactored Sender Abstraction)
// =================================================================

/**
 * 定义了通知发送器的统一接口。
 * 每种通知渠道（如邮件、Telegram）都必须实现这个接口。
 * "Good code is all about making the data structures, so the code is obvious."
 * 这个接口就是我们新的数据结构。
 */
interface NotificationSender {
  (
    channel: DeliveryChannel,
    subject: string,
    content: string,
    tone: Tone
  ): Promise<{ success: boolean; error?: string }>;
}

/**
 * 发送器注册表。
 * 这是一个从渠道类型字符串到其发送器实现的映射。
 * "Talk is cheap. Show me the code." 
 * 这段代码取代了原来愚蠢的 if-else 链。
 */
const senderRegistry: Record<string, NotificationSender> = {};

/**
 * 注册一个新的通知发送器。
 * @param type 渠道类型 (e.g., 'resend', 'telegram')
 * @param sender 实现了 NotificationSender 接口的函数
 */
function registerSender(type: string, sender: NotificationSender) {
  if (senderRegistry[type]) {
    console.warn(`[通知注册] 覆盖已存在的发送器: ${type}`);
  }
  senderRegistry[type] = sender;
  console.log(`[通知注册] 成功注册发送器: ${type}`);
}


/**
 * 根据渠道类型发送通知 (重构后)
 * 这个函数现在只负责查找和调用，不再关心具体实现。
 * "The point of interfaces is that you don't have to care."
 */
export async function sendNotificationByChannel(
  channel: DeliveryChannel,
  subject: string,
  content: string,
  tone: Tone = "info"
): Promise<{ success: boolean; error?: string }> {
  console.log(
    `[渠道分发] 开始处理渠道ID=${channel.id ?? "test"}，名称=${channel.name}，类型=${channel.type}的通知`
  );

  if (!channel.enabled) {
    console.log(`[渠道分发] 渠道ID=${channel.id ?? "test"}已禁用，跳过发送`);
    return { success: false, error: "通知渠道已禁用" };
  }

  const sender = senderRegistry[channel.type];
  if (sender) {
    console.log(`[渠道分发] 找到类型为 ${channel.type} 的发送器，开始执行`);
    return await sender(channel, subject, content, tone);
  } else {
    console.error(`[渠道分发] 不支持的通知渠道类型: ${channel.type}`);
    return { success: false, error: `不支持的通知渠道类型: ${channel.type}` };
  }
}



/**
 * 发送飞书通知
 */
async function sendFeishuNotification(
  channel: DeliveryChannel,
  subject: string,
  content: string,
  tone: Tone = "info"
): Promise<{ success: boolean; error?: string }> {
  try {
    const config = parseChannelConfig<FeishuConfig>(channel);
    const webhookUrl = config.webhookUrl;

    if (!webhookUrl) {
      console.error("[飞书通知] Webhook URL 不能为空");
      return { success: false, error: "飞书 Webhook URL 不能为空" };
    }

    const message = {
      msg_type: "interactive",
      card: {
        header: {
          template: { danger: "red", success: "green", warning: "orange", info: "blue" }[tone],
          title: {
            content: subject,
            tag: "plain_text",
          },
        },
        elements: [
          {
            tag: "div",
            text: {
              content: content,
              tag: "lark_md",
            },
          },
        ],
      },
    };
    
    const response = await sendRequest(channel, webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(message),
    });

    const responseData = await response.json();

    if (response.ok && (responseData.StatusCode === 0 || responseData.code === 0)) {
      console.log("[飞书通知] 发送成功");
      return { success: true };
    } else {
      return {
        success: false,
        error: responseData.StatusMessage || responseData.msg || "发送失败",
      };
    }
  } catch (error) {
    if (!channel.testSignal) console.error("发送飞书通知异常:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

// 注册已有的发送器
registerSender("resend", sendResendNotification);
registerSender("telegram", sendTelegramNotification);
registerSender("feishu", sendFeishuNotification);

/**
 * 发送企业微信通知
 */
async function sendWeComNotification(
  channel: DeliveryChannel,
  subject: string,
  content: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const config = parseChannelConfig<WeComConfig>(channel);
    const webhookUrl = config.webhookUrl;

    if (!webhookUrl) {
      console.error("[企业微信通知] Webhook URL 不能为空");
      return { success: false, error: "企业微信 Webhook URL 不能为空" };
    }

    // 企业微信的 Markdown 格式要求主题是加粗标题
    const markdownContent = `**${subject}**\n\n${content}`;

    const message = {
      msgtype: "markdown",
      markdown: {
        content: markdownContent,
      },
    };

    const response = await sendRequest(channel, webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(message),
    });

    const responseData = await response.json();

    if (response.ok && responseData.errcode === 0) {
      console.log("[企业微信通知] 发送成功");
      return { success: true };
    } else {
      return {
        success: false,
        error: `错误码: ${responseData.errcode}, 错误信息: ${responseData.errmsg}`,
      };
    }
  } catch (error) {
    if (!channel.testSignal) console.error("发送企业微信通知异常:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

registerSender("wecom", sendWeComNotification);

export async function sendNotification(
  type: "monitor" | "agent" | "system",
  targetId: number | null,
  variables: Record<string, string>,
  channelIds: number[],
  userId: number
): Promise<{
  success: boolean;
  results: Array<{ channelId: number; success: boolean; error?: string }>;
}> {
  try {
    console.log(
      `[发送通知] 开始发送${type}通知，目标ID=${targetId}，渠道数量=${channelIds.length}，渠道IDs:`,
      channelIds
    );

    if (!channelIds || channelIds.length === 0) {
      console.log("[发送通知] 没有指定通知渠道，跳过发送");
      return { success: false, results: [] };
    }

    // 获取默认的通知模板
    const templates = await repositories.getNotificationTemplates(userId);
    console.log(`[发送通知] 获取到${templates.length}个通知模板`);

    let defaultTemplate = templates.find(
      (t) => t.is_default && t.type === type
    );

    if (!defaultTemplate) {
      const fallbackTemplate = templates.find((t) => t.type === type);

      if (!fallbackTemplate) {
        console.error(`[发送通知] 找不到类型为${type}的任何通知模板`);
        return { success: false, results: [] };
      }

      console.warn(
        `[发送通知] 找不到类型为${type}的默认通知模板，使用ID=${fallbackTemplate.id}作为回退模板`
      );

      defaultTemplate = fallbackTemplate;
    }

    console.log(
      `[发送通知] 使用模板ID=${defaultTemplate.id}，名称=${defaultTemplate.name}`
    );

    // 替换变量
    const { subject, content, tone } = renderAlert(defaultTemplate, variables);

    // 获取所有通知渠道
    console.log(`[发送通知] 开始获取${channelIds.length}个通知渠道的详细信息`);
    const channels = await Promise.all(
      channelIds.map((id) => repositories.getNotificationChannelById(id, userId))
    );

    // 过滤掉不存在的渠道
    const validChannels = channels.filter(
      (ch): ch is models.NotificationChannel => ch !== null
    );

    console.log(
      `[发送通知] 有效渠道数量: ${validChannels.length}，类型分布:`,
      validChannels.map((c) => ({
        id: c.id,
        name: c.name,
        type: c.type,
        enabled: c.enabled,
      }))
    );

    if (validChannels.length === 0) {
      console.log("[发送通知] 没有找到有效的通知渠道");
      return { success: false, results: [] };
    }

    // 发送通知并记录结果
    console.log(`[发送通知] 开始向${validChannels.length}个渠道发送通知`);
    const results = await Promise.all(
      validChannels.map(async (channel) => {
        try {
          console.log(
            `[发送通知] 开始通过渠道ID=${channel.id}，名称=${channel.name}，类型=${channel.type}发送通知`
          );

          // 发送通知
          const sendResult = await sendNotificationByChannel(
            channel,
            subject,
            content,
            tone
          );

          console.log(
            `[发送通知] 渠道${channel.id}发送结果: success=${sendResult.success}`,
            sendResult.success ? "" : `, error=${sendResult.error}`
          );

          // 记录通知历史
          await repositories.createNotificationHistory({
            type,
            target_id: targetId,
            channel_id: channel.id,
            template_id: defaultTemplate.id,
            status: sendResult.success ? "success" : "failed",
            content: JSON.stringify({
              subject,
              content,
              variables,
            }),
            error: sendResult.error || null,
          });

          return {
            channelId: channel.id,
            success: sendResult.success,
            error: sendResult.error,
          };
        } catch (error) {
          console.error(`[发送通知] 通过渠道${channel.id}发送通知失败:`, error);

          // 记录错误
          await repositories.createNotificationHistory({
            type,
            target_id: targetId,
            channel_id: channel.id,
            template_id: defaultTemplate.id,
            status: "failed",
            content: JSON.stringify({
              subject,
              content,
              variables,
            }),
            error: error instanceof Error ? error.message : String(error),
          });

          return {
            channelId: channel.id,
            success: false,
            error: error instanceof Error ? error.message : String(error),
          };
        }
      })
    );

    // 检查是否至少有一个通知发送成功
    const anySuccess = results.some((r) => r.success);

    console.log(
      `[发送通知] 通知发送完成，总体结果: success=${anySuccess}，详细结果:`,
      results.map((r) => ({
        channelId: r.channelId,
        success: r.success,
        error: r.error,
      }))
    );

    return {
      success: anySuccess,
      results,
    };
  } catch (error) {
    console.error("[发送通知] 发送通知失败:", error);
    return {
      success: false,
      results: [
        {
          channelId: -1,
          success: false,
          error: error instanceof Error ? error.message : String(error),
        },
      ],
    };
  }
}

/**
 * 判断是否应该发送通知
 */
export async function shouldSendNotification(
  userId: number,
  type: "monitor" | "agent",
  id: number,
  prevStatus: string,
  currentStatus: string
): Promise<{ shouldSend: boolean; channels: number[] }> {
  const row = await repositories.effectiveSettings(userId, type, id);
  if (!row) return { shouldSend: false, channels: [] };

  const rules = type === "monitor" ? models.monitorRules(row) : models.agentRules(row);
  const failed = "onDown" in rules
    ? currentStatus === "down" && prevStatus !== "down" && rules.onDown
    : currentStatus === "offline" && prevStatus !== "offline" && rules.onOffline;
  const recovered = type === "monitor"
    ? prevStatus === "down" && currentStatus === "up"
    : prevStatus === "offline" && currentStatus === "online";
  return {
    shouldSend: rules.channels.length > 0 && (failed || (recovered && rules.onRecovery)),
    channels: rules.channels,
  };
}

/**
 * 删除通知设置
 * @param type 通知类型
 * @param id 通知设置ID
 * @param userId 用户ID
 */
export async function deleteNotificationSettings(
  type: "monitor" | "agent",
  id: number,
  userId: number
): Promise<{ success: boolean; message?: string }> {
  try {
    console.log(`[删除通知设置] 开始删除${type}通知设置，ID=${id}，用户ID=${userId}`);
    // 执行删除操作
    await repositories.deleteNotificationSettings(type, id, userId);
  } catch (error) {
    console.error("[删除通知设置] 删除通知设置失败:", error);
    return {
      success: false,
      message: error instanceof Error ? error.message : "删除通知设置失败",
    };
  }
  return {
    success: true,
    message: `${type}通知设置删除成功`,
  };
}

/**
 * 为新用户创建默认的通知设置
 * @param userId 新用户的ID
 */
export async function createDefaultNotificationSettingsForUser(userId: number): Promise<void> {
  try {
    console.log(`为新用户 ${userId} 创建默认通知设置...`);
    for (const template of defaultTemplates) {
      await repositories.createNotificationTemplate({
        ...template, is_default: true, is_custom: false, created_by: userId,
      });
    }

    // 创建默认通知设置，用户自行选择接收渠道
    await repositories.createOrUpdateSettings({
      user_id: userId,
      target_type: "global-monitor",
      target_id: 0,
      enabled: false,
      on_down: true,
      on_recovery: true,
      on_offline: true, // 确保所有布尔字段都有值
      on_cpu_threshold: false,
      cpu_threshold: 90,
      on_memory_threshold: false,
      memory_threshold: 85,
      on_disk_threshold: false,
      disk_threshold: 90,
      channels: "[]",
    });

    await repositories.createOrUpdateSettings({
      user_id: userId,
      target_type: "global-agent",
      target_id: 0,
      enabled: false,
      on_down: true,
      on_recovery: true,
      on_offline: true,
      on_cpu_threshold: true,
      cpu_threshold: 80,
      on_memory_threshold: true,
      memory_threshold: 80,
      on_disk_threshold: true,
      disk_threshold: 90,
      channels: "[]",
    });

    console.log(`为新用户 ${userId} 创建默认通知设置成功`);
  } catch (error) {
    console.error(`为新用户 ${userId} 创建默认通知设置失败:`, error);
    // 此处不向上抛出异常，以免影响用户创建的主流程
  }
}
