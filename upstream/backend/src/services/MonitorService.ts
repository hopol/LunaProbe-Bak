import { itemRuleStatements } from "../repositories/alertRules";
import * as models from "../models";
import * as repositories from "../repositories";
import * as NotificationService from "./NotificationService";

export async function getMonitorsToCheck() {
  return await repositories.getMonitorsToCheck();
}

async function performSingleCheck(monitor: models.Monitor) {
  const start = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), (monitor.timeout || 30) * 1000);
  try {
    const method = monitor.method || "GET";
    const response = await fetch(monitor.url, {
      method,
      headers: repositories.parseMonitorHeaders(monitor.headers),
      body: method === "GET" || method === "HEAD" ? undefined : monitor.body || "",
      signal: controller.signal,
    });
    const responseTime = Date.now() - start;
    // 只检查状态码，不下载整个响应体。
    await response.body?.cancel().catch(() => {});
    const statusCode = response.status;
    const expected = monitor.expected_status;
    const matches = expected >= 1 && expected <= 5
      ? Math.floor(statusCode / 100) === expected
      : statusCode === expected;
    return {
      responseTime, statusCode,
      error: matches ? null : `状态码不符合预期: ${statusCode}, 预期: ${getExpectedStatusDisplay(expected)}`,
    };
  } catch (error) {
    return {
      responseTime: Date.now() - start,
      statusCode: null,
      error: controller.signal.aborted
        ? `请求超时（${monitor.timeout || 30} 秒）`
        : error instanceof Error ? error.message : String(error),
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function checkMonitor(
  monitor: models.Monitor,
  skipRetry = false,
  runAttempt: <T>(attempt: () => Promise<T>) => Promise<T> = attempt => attempt()
) {
  const skipped = {
    success: false, status: "checking", previous_status: monitor.status,
    error: "监控正在检查中或配置已更改", responseTime: 0, statusCode: null,
  };
  let started: string | null = null;
  try {
    const first = await runAttempt(async () => {
      const claim = await repositories.claimMonitorCheck(monitor, skipRetry);
      if (!claim) return null;
      started = claim;
      return { claim, result: await performSingleCheck(monitor) };
    });
    if (!first) return skipped;

    let result = first.result;
    if (!skipRetry && result.error !== null) {
      if (!await repositories.updateCheckFlags(monitor.id, first.claim, true)) return skipped;
      for (let retry = 0; retry < 2 && result.error !== null; retry++) {
        await new Promise(resolve => setTimeout(resolve, 30000));
        const next = await runAttempt(async () => {
          if (!await repositories.ownsMonitorCheck(monitor.id, first.claim)) return null;
          return performSingleCheck(monitor);
        });
        if (!next) return skipped;
        result = next;
      }
    }

    const status = result.error === null ? "up" : "down";
    const saved = await repositories.finishMonitorCheck(
      monitor.id, first.claim, status, result.responseTime, result.statusCode, result.error
    );
    if (!saved) return skipped;
    return { ...result, success: status === "up", status, previous_status: monitor.status };
  } catch (error) {
    console.error("监控检查失败", monitor.id);
    if (started) {
      await repositories.updateCheckFlags(monitor.id, started, false).catch(() => {
        console.error("释放监控检查标记失败", monitor.id);
      });
    }
    return { ...skipped, status: "error", error: error instanceof Error ? error.message : String(error) };
  }
}

export async function saveMonitorOrder(userId: number, ids: unknown) {
  if (!Array.isArray(ids) || ids.length === 0 || new Set(ids).size !== ids.length ||
      !ids.every(id => Number.isSafeInteger(id) && id > 0)) {
    return { success: false, status: 400 } as const;
  }
  const saved = await repositories.updateMonitorOrder(userId, ids);
  return { success: saved, status: saved ? 200 : 409 } as const;
}

export async function getAllMonitors(userId: number) {
  const result = await repositories.getAllMonitors(userId);

  return {
    success: true,
    monitors: result,
    status: 200,
  };
}

export async function getMonitorById(id: number, userId: number, userRole: string) {
  const monitor = await repositories.getMonitorById(id, userId, userRole);

  if (!monitor) {
    return { success: false, message: "监控不存在或无权访问", status: 404 };
  }

  // 获取历史状态数据
  const historyResult = await repositories.getMonitorStatusHistoryIn24h(id);

  return {
    success: true,
    monitor: {
      ...monitor,
      history: historyResult,
    },
    status: 200,
  };
}

export async function createMonitor(data: any, userId: number) {
  try {
    // 验证必填字段
    if (!data.name || !data.url || !data.method) {
      return { success: false, message: "缺少必填字段", status: 400 };
    }

    // 创建新监控
    const newMonitor = await repositories.createMonitor(
      data.name,
      data.url,
      data.method,
      data.interval || 60,
      data.timeout || 30,
      data.expected_status || 200,
      repositories.parseMonitorHeaders(data.headers),
      data.body || "",
      userId,
      data.remark || ""
    );

    return {
      success: true,
      monitor: newMonitor,
      status: 201,
    };
  } catch (error) {
    console.error("创建监控错误:", error);
    return {
      success: false,
      message: "创建监控失败",
      error: error instanceof Error ? error.message : String(error),
      status: 500,
    };
  }
}

export async function updateMonitor(id: number, data: any, userId: number, userRole: string, ctx?: any) {
  try {
    // 检查监控是否存在并验证权限
    const monitor = await repositories.getMonitorById(id, userId, userRole);

    if (!monitor) {
      return { success: false, message: "监控不存在或无权访问", status: 404 };
    }

    // 准备更新数据
    const updateData: Partial<models.Monitor> = {};

    // 检查是否是从暂停状态恢复
    const isResuming = (data.active === true || data.active === 1) && (monitor.active === 0 || monitor.active === false);

    if (data.name !== undefined) updateData.name = data.name;
    if (data.url !== undefined) updateData.url = data.url;
    if (data.method !== undefined) updateData.method = data.method;
    if (data.interval !== undefined) updateData.interval = data.interval;
    if (data.timeout !== undefined) updateData.timeout = data.timeout;
    if (data.expected_status !== undefined)
      updateData.expected_status = data.expected_status;
    if (data.headers !== undefined) updateData.headers = repositories.parseMonitorHeaders(data.headers);
    if (data.body !== undefined) updateData.body = data.body;
    if (data.active !== undefined) updateData.active = data.active;
    if (data.status !== undefined) updateData.status = data.status;
    if (data.responseTime !== undefined)
      updateData.response_time = data.responseTime;
    if (data.lastChecked !== undefined)
      updateData.last_checked = data.lastChecked;
    if (data.remark !== undefined) updateData.remark = data.remark;

    if (data.notification !== undefined && monitor.created_by !== userId) {
      return { success: false, message: "无权修改通知设置", status: 403 };
    }
    const statements = await itemRuleStatements(userId, "monitor", id, data.notification);
    if (!statements) return { success: false, message: "通知设置无效", status: 400 };
    const updatedMonitor = await repositories.updateMonitorConfig(id, updateData, statements);

    // 如果是从暂停状态恢复，立即执行一次检查（同步阻塞，不带重试）
    if (isResuming) {
      console.log(`监控 ${monitor.name} (ID: ${id}) 从暂停状态恢复，同步执行检查...`);
      await checkMonitor(updatedMonitor as models.Monitor, true);
    }

    if (typeof updatedMonitor === "object" && "message" in updatedMonitor) {
      return {
        success: true,
        message: updatedMonitor.message,
        monitor: monitor,
        status: 200,
      };
    }

    return {
      success: true,
      monitor: updatedMonitor,
      status: 200,
    };
  } catch (error) {
    console.error("更新监控错误:", error);
    return {
      success: false,
      message: "更新监控失败",
      error: error instanceof Error ? error.message : String(error),
      status: 500,
    };
  }
}

export async function deleteMonitor(id: number, userId: number, userRole: string) {
  try {
    // 检查监控是否存在并验证权限
    const monitor = await repositories.getMonitorById(id, userId, userRole);

    if (!monitor) {
      return { success: false, message: "监控不存在或无权访问", status: 404 };
    }

    // 执行通知设置删除
    const notificationResult = await NotificationService.deleteNotificationSettings(
      "monitor",
      id,
      userId // 修复: 传入 userId
    );
    if (!notificationResult.success) {
      console.error("删除监控通知设置失败:", notificationResult.message);
      // 继续执行监控删除，不影响主流程
    }

    // 执行monitor删除
    await repositories.deleteMonitor(id);

    return {
      success: true,
      message: "监控已删除",
      status: 200,
    };
  } catch (error) {
    console.error("删除监控错误:", error);
    return {
      success: false,
      message: "删除监控失败",
      error: error instanceof Error ? error.message : String(error),
      status: 500,
    };
  }
}

export async function getMonitorStatusHistoryById(
  id: number,
  userId: number,
  userRole: string
) {
  try {
    // 检查监控是否存在并验证权限
    const monitor = await repositories.getMonitorById(id, userId, userRole);

    if (!monitor) {
      return { success: false, message: "监控不存在或无权访问", status: 404 };
    }

    // 获取历史状态
    const historyResult = await repositories.getMonitorStatusHistoryIn24h(id);

    return {
      success: true,
      history: historyResult,
      status: 200,
    };
  } catch (error) {
    console.error("获取监控历史错误:", error);
    return {
      success: false,
      message: "获取监控历史失败",
      error: error instanceof Error ? error.message : String(error),
      status: 500,
    };
  }
}

export async function getRecentMonitorChanges(userId: number) {
  return repositories.getRecentMonitorChanges(userId);
}

export async function getAllMonitorStatusHistory(userId: number) {
  const result = await repositories.getAllMonitorStatusHistoryIn24h(userId);
  return {
    success: true,
    history: result,
    status: 200,
  };
}

export async function manualCheckMonitor(id: number, userId: number, userRole: string, ctx?: any) {
  try {
    // 检查监控是否存在并验证权限
    const monitor = await repositories.getMonitorById(id, userId, userRole);

    if (!monitor) {
      return { success: false, message: "监控不存在或无权访问", status: 404 };
    }

    // 检查监控是否正在重试中
    if (monitor.is_retrying || monitor.is_checking) {
      return {
        success: false,
        message: "监控正在检查中，请稍后再试",
        status: 409,
      };
    }

    // 同步执行检查，不带重试
    const result = await checkMonitor(monitor, true);
    if (result.status === "checking" || result.status === "error") {
      return { success: false, message: "监控检查未完成，请稍后重试", status: result.status === "checking" ? 409 : 500 };
    }

    return {
      success: true,
      message: "监控检查完成",
      status: 200,
    };
  } catch (error) {
    console.error("手动检查监控错误:", error);
    return {
      success: false,
      message: "手动检查监控失败",
      error: error instanceof Error ? error.message : String(error),
      status: 500,
    };
  }
}

function getExpectedStatusDisplay(expectedStatus: number): string {
  if (expectedStatus >= 1 && expectedStatus <= 5) {
    return `${expectedStatus}xx`;
  }
  return String(expectedStatus);
}

export async function getMonitorDailyStats(id: number, userId: number, userRole: string) {
  // 权限检查
  const monitor = await repositories.getMonitorById(id, userId, userRole);
  if (!monitor) {
    return {
      success: false,
      message: "监控不存在或无权访问",
      status: 404,
      dailyStats: []
    };
  }

  const result = await repositories.getMonitorDailyStatsById(id);

  return {
    success: true,
    dailyStats: result,
    message: "获取监控每日统计数据成功",
    status: 200,
  };
}

export async function getAllMonitorDailyStats(userId: number) {
  // 获取所有监控
  const result = await repositories.getAllMonitorDailyStats(userId);
  return {
    success: true,
    dailyStats: result,
    message: "获取所有监控的每日统计数据成功",
    status: 200,
  };
}
