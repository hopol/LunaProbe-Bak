import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { getPlatformProxy } from "wrangler";
import { diskCapacity } from "../../shared/disk";
import { defaultReminder } from "../../shared/renewal";
import { initDb } from "../src/config";
import { checkAndInitializeDatabase } from "../src/db/seed";
import type { Bindings } from "../src/models/db";
import { saveGlobalRules } from "../src/repositories/alertRules";
import { pendingRenewals } from "../src/repositories/renewal";
import { updateAgentService, updateAgentStatusService } from "../src/services/AgentService";

function disks(used: number) {
  return [
    { device: "/dev/sda1", fs_type: "ext4", total: 1000, used, usage_rate: used / 10 },
    { device: "/dev/loop0", fs_type: "squashfs", total: 5000, used: 5000, usage_rate: 100 },
    { device: "tmpfs", fs_type: "tmpfs", total: 5000, used: 5000, usage_rate: 100 },
  ];
}

test("磁盘按总容量加权，忽略镜像、内存盘和重复挂载", () => {
  const samples = disks(500);
  samples.push(samples[0], { device: "/dev/sdb", fs_type: "xfs", total: 250, used: 0, usage_rate: 0 });
  assert.deepEqual(diskCapacity(JSON.stringify(samples)), { total: 1250, used: 500, percent: 40 });
  assert.equal(diskCapacity("[]"), undefined);
});

test("主机提醒遵循通知模式，持续超限不重复发送磁盘告警", async t => {
  const proxy = await getPlatformProxy<Bindings>({
    configPath: fileURLToPath(new URL("../../wrangler.toml", import.meta.url)),
    persist: false,
    experimental: { remoteBindings: false },
  });
  t.after(() => proxy.dispose());
  initDb(proxy.env);
  const db = proxy.env.DB;
  assert((await checkAndInitializeDatabase(db)).initialized);
  await db.prepare(`INSERT INTO agents (id, name, token, status, created_by, created_at, updated_at, renewal)
    VALUES (1, 'example', 'local', 'active', 1, '2026', '2026', ?)`).bind(JSON.stringify({
    due: "2026-08-01", provider: "", months: 1, currency: "USD", amount: null, auto: false,
  })).run();
  await db.prepare(`INSERT INTO notification_channels (id, name, type, config, created_by)
    VALUES (1, 'local', 'wecom', ?, 1)`).bind(JSON.stringify({ webhookUrl: "https://example.invalid/mock" })).run();
  const agents = {
    enabled: true, channels: [1], onOffline: true, onRecovery: true,
    onCpuThreshold: false, cpuThreshold: 90, onMemoryThreshold: false, memoryThreshold: 90,
    onDiskThreshold: true, diskThreshold: 90, reminder: { ...defaultReminder, enabled: true },
  };
  assert(await saveGlobalRules(1, {
    agents, monitors: { enabled: false, onDown: false, onRecovery: false, channels: [] },
  }));
  const reminders = (time: string) => pendingRenewals("2026-07-25", time, "2026-07-24");
  assert.equal((await reminders("09:00")).length, 1);
  const rules = { ...agents, reminder: { ...agents.reminder, time: "10:00" } };
  assert((await updateAgentService(1, 1, { notification: { mode: "custom", rules } })).success);
  assert.equal((await reminders("09:00")).length, 0);
  assert.equal((await reminders("10:00")).length, 1);
  assert((await updateAgentService(1, 1, { notification: { mode: "off" } })).success);
  assert.equal((await reminders("10:00")).length, 0);
  assert((await updateAgentService(1, 1, { notification: { mode: "inherit" } })).success);
  assert.equal((await reminders("09:00")).length, 1);

  const send = t.mock.method(globalThis, "fetch", async () => Response.json({ errcode: 0 }));
  const report = (used: number) => updateAgentStatusService({ token: "local", ip_addresses: [], disks: disks(used) });
  await report(500);
  assert.equal(send.mock.callCount(), 0);
  await Promise.all([report(900), report(920)]);
  await report(990);
  assert.equal(send.mock.callCount(), 1);
  await report(800);
  await report(910);
  assert.equal(send.mock.callCount(), 2);
});
