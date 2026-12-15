import { sign, verify } from "hono/jwt";
import type { Context } from "hono";
import { z } from "zod";
import type { AppEnv } from "../models/db";
import { getAgentDetail } from "../services/AgentService";
import { getUserById } from "../repositories/users";
import { getSetting } from "../repositories/settings";
import { getJwtSecret } from "../utils/jwt";
import { openTerminal } from "../services/TerminalService";

const portSchema = z.number().int().min(1).max(65535);
const ticketSchema = z.object({
  id: z.number().int().positive(),
  user: z.number().int().positive(),
  version: z.string().nullable(),
  ip: z.string().ip(),
  port: portSchema,
  exp: z.number(),
});

// Separate signing domain: a short-lived WebSocket ticket cannot serve as an API token.
const ticketKey = (c: Context<AppEnv>) => getJwtSecret(c.env) + ":terminal:v1";

export async function issueTerminalTicket(c: Context<AppEnv>) {
  const user = c.get("jwtPayload");
  const id = Number(c.req.param("id"));
  const body = z.object({ port: portSchema, ip: z.string().ip() }).strict()
    .safeParse(await c.req.json().catch(() => null));
  if (!body.success || !Number.isSafeInteger(id)) return c.body(null, 400);
  if ((await getUserById(user.id))?.role !== "admin") return c.body(null, 403);
  const agent = await getAgentDetail(id, user.id);
  // Never dial a hostname, a body-supplied target or a manually edited location.
  const ip = agent?.geo_auto?.ip;
  if (!ip || ip !== body.data.ip) return c.body(null, 409);
  const ticket = await sign({
    id, user: user.id, version: user.sessionVersion ?? null, ip, port: body.data.port,
    exp: Math.floor(Date.now() / 1000) + 30,
  }, ticketKey(c), "HS256");
  c.header("Cache-Control", "no-store");
  return c.json({ ticket });
}

export async function terminalUpgrade(c: Context<AppEnv>) {
  if (c.req.header("Upgrade")?.toLowerCase() !== "websocket") return c.body(null, 426);
  if (c.req.header("Origin") !== new URL(c.req.url).origin) return c.body(null, 403);
  const [protocol, ticket] = (c.req.header("Sec-WebSocket-Protocol") ?? "").split(/,\s*/);
  if (protocol !== "luna-ssh" || !ticket) return c.body(null, 401);
  const parsed = ticketSchema.safeParse(await verify(ticket, ticketKey(c), "HS256").catch(() => null));
  if (!parsed.success) return c.body(null, 401);
  const { id, user, ip, port, version } = parsed.data;
  if (id !== Number(c.req.param("id")) || version !== await getSetting("session_version")) {
    return c.body(null, 403);
  }
  const agent = await getAgentDetail(id, user);
  if (agent?.geo_auto?.ip !== ip || (await getUserById(user))?.role !== "admin") {
    return c.body(null, 403);
  }
  return openTerminal(ip, port);
}
