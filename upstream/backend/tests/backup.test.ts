import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { getPlatformProxy } from "wrangler";
import worker from "../src/index";
import type { Bindings } from "../src/models/db";
import { encryptBackup, decryptBackup } from "../../frontend/src/lib/backupFile";

test("备份密码、完整性与随机盐", async () => {
  const data = { name: "测试服务器", token: crypto.randomUUID() };
  const passphrase = crypto.randomUUID();
  const file = await encryptBackup(data, passphrase);
  const bytes = new Uint8Array(await file.arrayBuffer());
  assert.notDeepEqual(bytes, new Uint8Array(await (await encryptBackup(data, passphrase)).arrayBuffer()));
  assert.deepEqual(await decryptBackup(file, passphrase), data);
  await assert.rejects(decryptBackup(file, "wrong"), /decryptError/);
  bytes[bytes.length - 1] ^= 1;
  await assert.rejects(decryptBackup(new Blob([bytes]), passphrase), /decryptError/);
});

test("本地 D1：备份恢复、位置覆盖、SSH 连接票据及权限校验", async (t) => {
  const proxy = await getPlatformProxy<Bindings>({
    configPath: fileURLToPath(new URL("../../wrangler.toml", import.meta.url)),
    persist: false,
    experimental: { remoteBindings: false },
  });
  t.after(() => proxy.dispose());
  const env = {
    ...proxy.env,
    JWT_SECRET: randomBytes(32).toString("hex"),
    AGENT_SECRET: randomBytes(32).toString("hex"),
  };
  const password = "admin123";
  let token = "";
  async function post(path: string, body: object, status = 200) {
    const response = await worker.fetch(new Request("http://localhost/api/" + path, {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }), env, proxy.ctx);
    assert.equal(response.status, status);
    if (status === 200) return response.json();
  }
  async function login() {
    token = (await post("auth/login", { username: "admin", password })).token;
  }
  const read = (mode = "full") => post("backups", { action: "export", mode, password });
  await post("backups", { action: "export", mode: "full", password }, 401);
  await login();
  const db = env.DB;
  await db.prepare(`INSERT INTO users (username, password, role, created_at, updated_at)
    SELECT 'reader', password, 'user', created_at, updated_at FROM users WHERE id = 1`).run();
  token = (await post("auth/login", { username: "reader", password })).token;
  await post("backups", { action: "export", mode: "full", password }, 403);
  await login();
  await post("backups", { action: "export", mode: "full", password: "wrong" }, 403);
  const original = await read();
  const incompatible = structuredClone(original);
  incompatible.columns.agents.pop();
  await post("backups", { action: "preview", snapshot: incompatible }, 400);
  await db.prepare(`INSERT INTO agents
    (id, name, token, created_by, created_at, updated_at, group_name, sort_order)
    VALUES (42, '测试主机', ?, 1, '2026', '2026', '香港', 9)`).bind(crypto.randomUUID()).run();
  await db.prepare(`INSERT INTO agent_metrics_24h (agent_id, cpu_usage)
    SELECT 42, value FROM json_each(?)`).bind(JSON.stringify(Array.from({ length: 501 }, (_, i) => i / 10))).run();
  const snapshot = await read();
  const compact = await read("compact");
  const name = "agent_metrics_24h";
  assert.equal(snapshot.history[name].count, 501);
  assert.equal(compact.history[name].count, 0);
  const page = (after: number) => post("backups", { action: "history", name, after, end: 501 });
  const first = await page(0);
  const last = await page(500);
  assert.equal(first.length, 500);
  assert.equal(last.length, 1);

  const id = crypto.randomUUID();
  const restore = (data: object, status = 200) => post("backups", {
    action: "restore", id, snapshot: data, password, confirm: "REPLACE",
  }, status);
  await restore(original);
  await post("backups", { action: "export", mode: "full", password }, 401);
  await login();
  await post("backups", { action: "preview", snapshot });
  await post("backups", { action: "stage", name, part: 0, id, rows: first });
  await restore(snapshot, 500);
  assert.deepEqual((await read()).data, original.data);
  await post("backups", { action: "stage", name, part: 1, id, rows: last });
  const broken = structuredClone(snapshot);
  broken.data.status_page_agents.push({ config_id: 1, agent_id: 100 });
  await restore(broken, 500);
  assert.deepEqual((await read()).data, original.data);

  await restore(snapshot);
  await login();
  assert.deepEqual((await read()).data, snapshot.data);
  assert.deepEqual(await page(500), last);
  await restore(compact);
  await login();
  assert.deepEqual((await read()).history, compact.history);
  assert.deepEqual((await read()).data.agents, snapshot.data.agents);

  // Older snapshots lack location, remark and system timing columns.
  const legacy = structuredClone(compact);
  for (const field of ["geo_auto", "geo_override", "remark", "boot_time", "uptime"]) {
    legacy.columns.agents = legacy.columns.agents.filter((key: string) => key !== field);
    delete legacy.data.agents[0][field];
  }
  await post("backups", { action: "preview", snapshot: legacy });
  await restore(legacy);
  await login();

  async function report(country: string, timing?: { boot_time: number; uptime: number }) {
    const request = new Request("http://localhost/api/agents/status", {
      method: "POST",
      headers: { "CF-Connecting-IP": "192.0.2.1", "Content-Type": "application/json" },
      body: JSON.stringify({ token: compact.data.agents[0].token, ip_addresses: ["10.0.0.1"], geo_override: null, ...timing }),
    });
    Object.defineProperty(request, "cf", { value: { country } });
    const response = await worker.fetch(request, env, proxy.ctx);
    assert.equal(response.status, 200);
  }

  async function edit(geo_override: unknown, expected = 200) {
    const response = await worker.fetch(new Request("http://localhost/api/agents/42", {
      method: "PUT",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({ geo_override }),
    }), env, proxy.ctx);
    assert.equal(response.status, expected);
    return (await response.json()).agent;
  }

  const location = { country: "DE", city: "Berlin", latitude: 52.52, longitude: 13.4 };
  await report("JP");
  await edit({ ...location, latitude: 100 }, 400);
  const agent = await edit(location);
  assert.equal(agent.geo_auto.country, "JP");
  assert.equal(agent.geo_auto.ip, "192.0.2.1");
  assert.equal(agent.token, undefined);
  assert.equal(agent.boot_time, null);
  assert.equal(agent.uptime, null);
  const now = Math.floor(Date.now() / 1000);
  await report("SG", { boot_time: now - 86400, uptime: 86400 });
  const saved = await read("compact");
  assert.equal(saved.data.agents[0].boot_time, now - 86400);
  assert.equal(saved.data.agents[0].uptime, 86400);
  await report("SG", { boot_time: now, uptime: 0 });
  const restarted = (await read("compact")).data.agents[0];
  assert.equal(restarted.boot_time, now);
  assert.equal(restarted.uptime, 0);
  assert.deepEqual(JSON.parse(saved.data.agents[0].geo_override), location);
  const invalid = structuredClone(saved);
  invalid.data.agents[0].geo_auto = "not JSON";
  await post("backups", { action: "preview", snapshot: invalid }, 400);

  const ssh = "agents/42/ssh";
  const target = { ip: "192.0.2.1", port: 22 };
  await post(ssh, { ...target, ip: "127.0.0.1" }, 409);
  await post(ssh, { ...target, port: 0 }, 400);
  const { ticket } = await post(ssh, target);
  assert.ok(ticket);
  async function upgrade(origin: string, id: number, proof: string) {
    const request = new Request("http://localhost/api/agents/" + id + "/ssh", {
      headers: { Origin: origin, Upgrade: "websocket", "Sec-WebSocket-Protocol": "luna-ssh, " + proof },
    });
    const response = await worker.fetch(request, env, proxy.ctx);
    return response.status;
  }
  assert.equal(await upgrade("https://example.org", 42, ticket), 403);
  assert.equal(await upgrade("http://localhost", 42, token), 401);
  assert.equal(await upgrade("http://localhost", 43, ticket), 403);
  await restore(saved);
  assert.equal(await upgrade("http://localhost", 42, ticket), 403);
  await login();
  const reset = await edit(null);
  assert.equal(reset.uptime, 86400);
  assert.equal(reset.boot_time, now - 86400);
  assert.equal(reset.geo_auto.country, "SG");
  assert.equal(reset.geo_override, null);
  token = (await post("auth/login", { username: "reader", password })).token;
  await edit(location, 404);
  await post(ssh, target, 403);
});
