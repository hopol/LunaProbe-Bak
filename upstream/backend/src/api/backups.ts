import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import bcrypt from "bcryptjs";
import type { AppEnv } from "../models/db";
import { getFullUserById } from "../repositories/users";
import {
  discardStaging, exportSnapshot, history, InvalidBackup, readHistory,
  restoreSnapshot, stageHistory, validateSnapshot,
} from "../repositories/backup";

export const backups = new Hono<AppEnv>();
const integer = z.number().int().nonnegative().safe();
const mode = z.enum(["full", "compact"]);
const row = z.record(z.union([z.string(), z.number().finite(), z.null()]));
const snapshotSchema = z.object({
  version: z.literal(1),
  mode,
  createdAt: z.string().datetime(),
  columns: z.record(z.array(z.string())),
  data: z.record(z.array(row)),
  history: z.record(z.object({ count: integer, end: integer })),
}).strict();
const requestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("export"), mode, password: z.string() }),
  z.object({ action: z.literal("history"), name: z.enum(history), after: integer, end: integer }),
  z.object({ action: z.literal("preview"), snapshot: snapshotSchema }),
  z.object({
    action: z.literal("stage"), id: z.string().uuid(), name: z.enum(history),
    part: integer, rows: z.array(row).min(1).max(500),
  }),
  z.object({ action: z.literal("discard"), id: z.string().uuid() }),
  z.object({
    action: z.literal("restore"), id: z.string().uuid(), snapshot: snapshotSchema,
    password: z.string(), confirm: z.literal("REPLACE"),
  }),
]);

backups.post("/", bodyLimit({ maxSize: 5 * 1024 * 1024 }), async (c) => {
  c.header("Cache-Control", "no-store");
  const payload = c.get("jwtPayload");
  if (payload?.role !== "admin") return c.json({ message: "仅管理员可操作" }, 403);
  const admin = await getFullUserById(payload.id);
  if (admin?.role !== "admin" || admin.username !== payload.username) {
    return c.json({ message: "管理员身份已变更" }, 403);
  }
  const parsed = requestSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ message: "备份格式或版本无效" }, 400);
  const request = parsed.data;
  const db = c.env.DB;
  try {
    if ("password" in request && !(await bcrypt.compare(request.password, admin.password))) {
      return c.json({ message: "当前管理员密码错误" }, 403);
    }
    switch (request.action) {
      case "export":
        return c.json(await exportSnapshot(db, request.mode));
      case "history":
        return c.json(await readHistory(db, request.name, request.after, request.end));
      case "preview":
        await validateSnapshot(db, request.snapshot);
        break;
      case "stage":
        await stageHistory(db, request.id, request.name, request.part, request.rows);
        break;
      case "discard":
        await discardStaging(db, request.id).run();
        break;
      case "restore":
        await restoreSnapshot(db, request.snapshot, request.id, payload.sessionVersion ?? null);
        break;
    }
    return c.json({ success: true });
  } catch (error) {
    if (error instanceof InvalidBackup) return c.json({ message: error.message }, 400);
    return c.json({ message: "数据库操作失败，请检查数据关联、文件大小及 D1 配额" }, 500);
  }
});
