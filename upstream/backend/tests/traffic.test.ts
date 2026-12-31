import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { getPlatformProxy } from "wrangler";
import { defaultPlan, GB, billedBytes } from "../../shared/traffic";
import { defaultReminder } from "../../shared/renewal";
import { initDb } from "../src/config";
import { checkAndInitializeDatabase } from "../src/db/seed";
import type { Bindings } from "../src/models/db";
import { configureTraffic, recordTraffic, trafficSummary, trafficLevel } from "../src/models/traffic";
import { saveGlobalRules } from "../src/repositories/alertRules";
import { exportSnapshot, restoreSnapshot, validateSnapshot } from "../src/repositories/backup";
import { getAgentDetail, updateAgentService, updateAgentStatusService } from "../src/services/AgentService";

const network = (sent: number, received = 0) => [
  { interface: "eth0", bytes_sent: sent, bytes_recv: received },
  { interface: "lo", bytes_sent: sent, bytes_recv: received },
];

test("分网卡建立基线，忽略回环、重复和乱序样本，校准后继续计量", () => {
  const now = Date.now();
  const sample = (n: number, up: number, down: number) => ({
    timestamp: new Date(now + n).toISOString(), network: network(up, down),
  });
  const first = recordTraffic(null, [sample(0, 5000, 3000)], now)!;
  const second = recordTraffic(first, [sample(1, 5100, 3030), sample(2, 10, 20)], now + 2)!;
  assert.equal(second.current.upload, 110);
  assert.equal(second.current.download, 50);
  assert.equal(second.current.used, 160);
  assert.equal(recordTraffic(second, [sample(2, 10, 20), sample(1, 5100, 3030)], now + 3), null);
  assert.equal(billedBytes(110, 50, "upload"), 110);
  assert.equal(billedBytes(110, 50, "download"), 50);
  const plan = { ...defaultPlan, quota: 1000, mode: "max" as const, interfaces: ["eth0"] };
  const edited = configureTraffic(second, { plan, used: 800 }, now + 4);
  const third = recordTraffic(edited, [sample(5, 20, 190)], now + 5)!;
  assert.equal(third.current.used, 910);
  assert.deepEqual(trafficSummary(third, false, now + 5)?.total, { upload: 20, download: 190 });
  assert.equal(trafficLevel(third.current), 90);
});

test("UTC+8 闰月末重置，分摊跨期增量，归档上期校准与配额，离线也显示新周期", () => {
  const boundary = Date.parse("2028-02-29T00:00:00+08:00");
  const plan = { ...defaultPlan, resetDay: 31, quota: 1000 };
  const state = configureTraffic(null, { plan, used: 850 }, boundary - 60000);
  const before = recordTraffic(state, [{ network: network(200) }], boundary - 30000)!;
  before.notified = 80;
  assert.equal(trafficSummary(before, true, boundary)!.current.used, 0);
  const after = recordTraffic(before, [{ network: network(400) }], boundary + 30000)!;
  assert.equal(after.history[0].start, "2028-01-31");
  assert.equal(after.history[0].used, 950);
  assert.equal(after.current.start, "2028-02-29");
  assert.equal(after.current.end, "2028-03-31");
  assert.equal(after.current.used, 100);
  assert.deepEqual(trafficSummary(after, false, boundary + 30000)?.total, { upload: 400, download: 0 });
  assert.equal(after.notified, 0);
  assert.equal(before.current.used, 850);
});

test("D1 流量告警遵循通知设置，每档只发一次，备份恢复后延续基线", async t => {
  const proxy = await getPlatformProxy<Bindings>({
    configPath: fileURLToPath(new URL("../../wrangler.toml", import.meta.url)),
    persist: false, experimental: { remoteBindings: false },
  });
  t.after(() => proxy.dispose());
  initDb(proxy.env);
  const db = proxy.env.DB;
  assert((await checkAndInitializeDatabase(db)).initialized);
  await db.prepare(`INSERT INTO agents (id, name, token, status, created_by, created_at, updated_at)
    VALUES (1, 'example', 'local', 'active', 1, '2026', '2026')`).run();
  await db.prepare(`INSERT INTO notification_channels (id, name, type, config, created_by)
    VALUES (1, 'local', 'wecom', ?, 1)`).bind(JSON.stringify({ webhookUrl: "https://example.invalid/mock" })).run();
  const agents = {
    enabled: true, channels: [1], onOffline: true, onRecovery: true,
    onCpuThreshold: false, cpuThreshold: 90, onMemoryThreshold: false, memoryThreshold: 90,
    onDiskThreshold: false, diskThreshold: 90, onTrafficThreshold: true, reminder: defaultReminder,
  };
  assert(await saveGlobalRules(1, {
    agents, monitors: { enabled: false, onDown: false, onRecovery: false, channels: [] },
  }));
  const plan = { ...defaultPlan, quota: 100 * GB };
  assert.equal((await updateAgentService(2, 1, { traffic: { plan } })).status, 404);
  assert.equal((await updateAgentService(1, 1, { traffic: { plan: { ...plan, resetDay: 32 } } })).status, 400);
  assert((await updateAgentService(1, 1, { traffic: { plan } })).success);
  let errorCode = 0;
  const send = t.mock.method(globalThis, "fetch", async () => Response.json({ errcode: errorCode }));
  const report = (sent: number) => updateAgentStatusService({
    token: "local", ip_addresses: [], network: network(sent * GB),
  });
  await report(100);
  await report(179);
  assert.equal(send.mock.callCount(), 0);
  await Promise.all([report(180), report(180)]);
  await report(181);
  assert.equal(send.mock.callCount(), 1);
  await updateAgentService(1, 1, { notification: { mode: "off" } });
  await report(190);
  assert.equal(send.mock.callCount(), 1);
  await updateAgentService(1, 1, { notification: { mode: "inherit" } });
  await report(191);
  assert.equal(send.mock.callCount(), 2);
  const snapshot = await exportSnapshot(db, "compact");
  const legacy = structuredClone(snapshot);
  legacy.columns.agents = legacy.columns.agents.filter(field => field !== "traffic");
  for (const row of legacy.data.agents) delete row.traffic;
  legacy.columns.notification_settings = legacy.columns.notification_settings.filter(field => field !== "on_traffic_threshold");
  for (const row of legacy.data.notification_settings) delete row.on_traffic_threshold;
  await validateSnapshot(db, legacy);
  assert.equal(legacy.data.agents[0].traffic, null);
  await restoreSnapshot(db, snapshot, "test", null);
  await report(195);
  assert.equal(send.mock.callCount(), 2);
  errorCode = 40001;
  await report(200);
  await report(210);
  assert.equal(send.mock.callCount(), 3);
  const details = await getAgentDetail(1, 1);
  assert.equal(details?.traffic?.current.used, 110 * GB);
  assert.deepEqual(details?.traffic?.total, { upload: 210 * GB, download: 0 });
  assert(!("counters" in details!.traffic!));
  assert.equal(await db.prepare("SELECT json_extract(traffic, '$.notified') AS level FROM agents WHERE id=1").first("level"), 90);
  await db.prepare("UPDATE agents SET traffic = json_set(traffic, '$.retry.after', 0) WHERE id=1").run();
  errorCode = 0;
  await report(211);
  await report(212);
  assert.equal(send.mock.callCount(), 4);
});
