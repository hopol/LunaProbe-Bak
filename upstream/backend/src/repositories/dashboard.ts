import { sql } from "drizzle-orm";
import { db } from "../config";
import { agents, agentMetrics24h, monitors, monitorStatusHistory24h } from "../db/schema";

// 在 D1 按小时汇总，只取当前用户的资源。两个查询都使用 (资源 ID, timestamp) 索引。
export async function getHourlySamples(userId: number, start: number, end: number) {
  const from = new Date(start).toISOString();
  const to = new Date(end).toISOString();
  const startSeconds = start / 1000;
  const [checks, reports] = await Promise.all([
    db.all(sql`
      SELECT monitor_id AS id, CAST((unixepoch(timestamp) - ${startSeconds}) / 3600 AS INTEGER) AS hour,
             sum(status = 'up') AS successes, count(*) AS total
      FROM ${monitorStatusHistory24h}
      WHERE monitor_id IN (SELECT id FROM ${monitors} WHERE created_by = ${userId})
        AND timestamp >= ${from} AND timestamp < ${to}
      GROUP BY monitor_id, hour`),
    db.all(sql`
      SELECT agent_id AS id, CAST((unixepoch(timestamp) - ${startSeconds}) / 3600 AS INTEGER) AS hour,
             count(DISTINCT timestamp) AS total
      FROM ${agentMetrics24h}
      WHERE agent_id IN (SELECT id FROM ${agents} WHERE created_by = ${userId})
        AND timestamp >= ${from} AND timestamp < ${to}
      GROUP BY agent_id, hour`),
  ]);
  return {
    checks: checks as { id: number; hour: number; successes: number; total: number }[],
    reports: reports as { id: number; hour: number; total: number }[],
  };
}
