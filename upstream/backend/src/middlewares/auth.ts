import { Context, Next } from "hono";
import { jwt } from "hono/jwt";
import type { AppEnv } from "../models/db";
import { getJwtSecret } from "../utils/jwt";
import { getSetting } from "../repositories/settings";

/**
 * JWT认证中间件
 * 验证请求中的JWT令牌并将解码的payload存入上下文
 */
export const jwtMiddleware = async (c: Context<AppEnv>, next: Next) => {
  // 跳过所有非 API 路径的认证检查（用于静态文件服务）
  if (!c.req.path.startsWith("/api/")) {
    return next();
  }

  // 跳过特定的 API 端点
  if (
    (c.req.path.endsWith("/status") ||
      c.req.path.endsWith("/register") ||
      c.req.path.endsWith("/login")) &&
    c.req.method === "POST"
  ) {
    return next();
  }

  // 新增：跳过获取新用户注册设置的公共接口
  if (c.req.path === "/api/settings/allow_new_user_registration" && c.req.method === "GET") {
    return next();
  }

  if (c.req.path.endsWith("/data") && c.req.method === "GET") {
    return next();
  }
  // 无登录态的状态页仅允许读取已公开主机的指标，由查询校验公开范围。
  if (
    !c.req.header("Authorization") &&
    (c.req.path.endsWith("/metrics") ||
      c.req.path.endsWith("/metrics/latest")) &&
    c.req.method === "GET"
  ) {
    return next();
  }
  const middleware = jwt({
    secret: getJwtSecret(c.env),
    alg: "HS256",
  });
  return middleware(c, async () => {
    // 恢复可能替换整个用户表，不能让旧 JWT 继续以同一个 ID 访问新账号。
    const version = await getSetting("session_version");
    if ((c.get("jwtPayload").sessionVersion ?? null) !== version) {
      c.res = c.json({ success: false, message: "请重新登录" }, 401);
      return;
    }
    await next();
  });
};
