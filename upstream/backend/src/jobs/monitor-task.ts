import type { Monitor } from "../models/monitor";
import { getMonitorsToCheck, checkMonitor, shouldSendNotification, sendNotification } from "../services";
import { aggregateMonitorHistory, resetStuckMonitors } from "../repositories";

async function checkMonitors() {
  await resetStuckMonitors();
  const monitors: Monitor[] = await getMonitorsToCheck();
  // 只限制正在发起的探测。重试等待和通知发送不占用探测名额。
  const waiting: Array<() => void> = [];
  let available = 5;
  async function runAttempt<T>(attempt: () => Promise<T>): Promise<T> {
    if (available > 0) available--;
    else await new Promise<void>(resolve => waiting.push(resolve));
    try {
      return await attempt();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else available++;
    }
  }

  await Promise.all(monitors.map(async monitor => {
    const result = await checkMonitor(monitor, false, runAttempt);
    await handleMonitorNotification(monitor, result);
  }));
}

async function handleMonitorNotification(
  monitor: Monitor,
  checkResult: Awaited<ReturnType<typeof checkMonitor>>
) {
  const isRecovery = checkResult.previous_status === "down" && checkResult.status === "up";
  const isFailure = checkResult.previous_status === "up" && checkResult.status === "down";
  if (!isRecovery && !isFailure) return;

  try {
    const notificationCheck = await shouldSendNotification(
      monitor.created_by, "monitor", monitor.id, checkResult.previous_status, checkResult.status
    );
    if (!notificationCheck.shouldSend || !notificationCheck.channels.length) return;

    const variables = {
      name: monitor.name,
      status: checkResult.status,
      previous_status: checkResult.previous_status || "未知",
      time: new Date().toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" }),
      url: monitor.url,
      response_time: `${checkResult.responseTime}ms`,
      status_code: checkResult.statusCode
        ? checkResult.statusCode.toString()
        : "无",
      expected_status: monitor.expected_status.toString(),
      error: checkResult.error || "无",
      details: `URL: ${monitor.url}\n响应时间: ${checkResult.responseTime
        }ms\n状态码: ${checkResult.statusCode || "无"}\n错误信息: ${checkResult.error || "无"
        }`,
    };

    const result = await sendNotification(
      "monitor", monitor.id, variables, notificationCheck.channels, monitor.created_by
    );
    if (!result.success) console.error("发送监控通知失败", monitor.id);
  } catch {
    console.error("处理监控通知失败", monitor.id);
  }
}

export default {
  async scheduled(event: { scheduledTime: number }) {
    const now = new Date(event.scheduledTime ?? Date.now());
    const tasks = [checkMonitors()];
    if (now.getUTCMinutes() === 5) tasks.push(aggregateMonitorHistory(now));
    const results = await Promise.allSettled(tasks);
    for (const result of results) {
      if (result.status === "rejected") console.error("监控任务失败", result.reason);
    }
  },
};
