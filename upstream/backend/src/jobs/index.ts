// 导出所有定时任务
import monitorTask from "./monitor-task";
import agentTask from "./agent-task";
import { checkRenewals } from "./renewal-task";
import { db } from "../config";
import * as schema from "../db/schema";
import { lt } from "drizzle-orm";

// 统一的定时任务处理函数
export const runScheduledTasks = async (event: any, env: any, ctx: any) => {
  try {
    // 避免慢站点的超时与重试推迟主机离线检测。
    const now = new Date(event.scheduledTime ?? Date.now());
    await Promise.all([
      monitorTask.scheduled(event),
      agentTask.scheduled(event, env, ctx),
      now.getUTCMinutes() % 5 === 0
        ? checkRenewals(now.getTime()).catch(error => console.error("到期提醒任务失败", error))
        : undefined,
    ]);
    const dayOfMonth = now.getDate();
    const hour = now.getHours();
    const minute = now.getMinutes();
    // 浏览器意外关闭时，清理未完成恢复留下的临时分片。
    if (minute === 15) {
      const cutoff = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
      await db.delete(schema.restoreChunks).where(lt(schema.restoreChunks.updated_at, cutoff));
    }
    if (dayOfMonth === 1 && hour === 0 && minute === 30) {
      console.log("每月1号零点30分执行清理任务...");
      await cleanupOldRecords();
    }
  } catch (error) {
    console.error("定时任务执行出错:", error);
  }
};

// 清理30天以前的历史记录
export async function cleanupOldRecords() {
  console.log("开始清理30天以前的历史记录...");

  // 清理30天以前的 monitor_daily_stats
  const now = new Date();
  now.setDate(now.getDate() - 30);
  const dateStr = now.toISOString().split("T")[0];
  await db.delete(schema.monitorDailyStats).where(
    lt(schema.monitorDailyStats.date, dateStr)
  )

  // 清理通知历史记录
  await db.delete(schema.notificationHistory).where(
    lt(schema.notificationHistory.sent_at, dateStr)
  )

  return {
    success: true,
  };
}
