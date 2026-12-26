import { issueTerminalTicket } from "./terminal";
import { z } from "zod";
import { dueDate } from "../models/renewal";
import { extendRenewal } from "../repositories/agent";
import { requestLocation } from "../utils/location";
import { Hono } from "hono";
import { AppEnv } from "../models/db";
import { Agent } from "../models/agent";
import {
  getAgents,
  getAgentDetail,
  updateAgentService,
  deleteAgentService,
  generateAgentToken,
  registerAgentService,
  updateAgentStatusService,
  getAgentMetrics,
  getLatestAgentMetrics,
  updateAgentLayoutService,
} from "../services/AgentService";

const agents = new Hono<{
  Bindings: AppEnv["Bindings"];
  Variables: AppEnv["Variables"] & { agent: Agent };
}>();

agents.post("/:id/ssh", issueTerminalTicket);

agents.put("/:id/renewal", async c => {
  const id = Number(c.req.param("id"));
  const result = z.object({ previous: dueDate, due: dueDate })
    .safeParse(await c.req.json().catch(() => null));
  if (!Number.isSafeInteger(id) || !result.success || result.data.due <= result.data.previous) {
    return c.json({ success: false, message: "新到期日必须晚于原日期" }, 400);
  }
  const changed = await extendRenewal(id, c.get("jwtPayload").id, result.data.previous, result.data.due);
  if (!changed) return c.json({ success: false, message: "主机信息已变更，请刷新" }, 409);
  return c.json({ success: true });
});

// 获取所有客户端
agents.get("/", async (c) => {
  const payload = c.get("jwtPayload");
  const result = await getAgents(payload.id, c.req.query("metrics") === "latest");

  return c.json(
    {
      success: result.success,
      agents: result.agents,
      message: result.message,
    },
    result.status as any
  );
});

// 保存服务器分组和手动排序
agents.put("/layout", async (c) => {
  const payload = c.get("jwtPayload");
  const data = await c.req.json();
  const result = await updateAgentLayoutService(payload.id, data.items);

  return c.json(
    {
      success: result.success,
      message: result.message,
    },
    result.status as any
  );
});

// 更新客户端信息
agents.put("/:id", async (c) => {
  const agentId = Number(c.req.param("id"));
  const payload = c.get("jwtPayload");
  const updateData = await c.req.json();

  const result = await updateAgentService(payload.id, agentId, updateData);

  return c.json(
    {
      success: result.success,
      message: result.message,
      agent: result.agent,
    },
    result.status as any
  );
});

// 删除客户端
agents.delete("/:id", async (c) => {
  try {
    const agentId = Number(c.req.param("id"));
    const payload = c.get("jwtPayload"); // 获取用户信息

    await deleteAgentService(agentId, payload.id); // 传入 userId

    return c.json(
      {
        success: true,
        message: "客户端已删除",
      },
      200
    );
  } catch (error) {
    return c.json(
      {
        success: false,
        message: error instanceof Error ? error.message : String(error),
      },
      500
    );
  }
});


// 生成客户端Token
agents.post("/token/generate", async (c) => {
  // 生成新令牌
  const newToken = await generateAgentToken(c.env);

  return c.json({
    success: true,
    message: "已生成客户端注册令牌",
    token: newToken,
  });
});

// 客户端自注册接口
agents.post("/register", async (c) => {
  const { token, name, hostname, ip_addresses, os, version } = await c.req.json();

  const result = await registerAgentService(
    c.env,
    token,
    name || "New Agent",
    hostname,
    ip_addresses,
    os,
    version,
    requestLocation(c.req.raw)
  );

  return c.json(
    {
      success: result.success,
      message: result.message,
      agent: result.agent,
    },
    result.status as any
  );
});

// 通过令牌更新客户端状态
agents.post("/status", async (c) => {
  const statusData = await c.req.json();

  try {
    await updateAgentStatusService(statusData, requestLocation(c.req.raw), (task) => {
      c.executionCtx.waitUntil(task);
    });
    return c.json(
      {
        success: true,
        message: "客户端状态已更新",
      },
      200
    );
  } catch (error) {
    return c.json(
      {
        success: false,
        message: error instanceof Error ? error.message : String(error),
      },
      500
    );
  }
});

// 获取单个客户端的指标
agents.get("/:id/metrics", async (c) => {
  const agentId = Number(c.req.param("id"));
  const result = await getAgentMetrics(agentId, c.get("jwtPayload")?.id);
  return c.json(
    {
      success: true,
      agent: result,
      message: "获取客户端指标成功",
    },
    200
  );
});

// 获取单个客户端的最新指标
agents.get("/:id/metrics/latest", async (c) => {
  const agentId = Number(c.req.param("id"));
  const result = await getLatestAgentMetrics(agentId, c.get("jwtPayload")?.id);
  return c.json(
    {
      success: true,
      agent: result,
      message: "获取客户端最新指标成功",
    },
    200
  );
});

// 获取单个客户端
agents.get("/:id", async (c) => {
  const agentId = Number(c.req.param("id"));

  const result = await getAgentDetail(agentId, c.get("jwtPayload").id);
  if (!result) return c.json({ success: false, message: "客户端不存在" }, 404);

  return c.json(
    {
      success: true,
      agent: result,
    },
    200
  );
});

export { agents };
