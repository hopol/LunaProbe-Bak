import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { getPlatformProxy } from "wrangler";
import worker from "../src/index";
import type { Bindings } from "../src/models/db";

test("渠道试发只使用表单配置，验证四种发送结果，不保存渠道和告警记录", async t => {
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
  let token = "";
  const post = (path: string, body: object) => worker.fetch(new Request("http://localhost/api/" + path, {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify(body),
  }), env, proxy.ctx);
  const send = (type: string, config: object) =>
    post("notifications/channels/test", { type, config, subject: "ignored", enabled: false, id: 1 });

  assert.equal((await send("resend", {})).status, 401);
  const login = await post("auth/login", { username: "admin", password: "admin123" });
  token = (await login.json()).token;
  await env.DB.prepare(`INSERT INTO notification_channels (id, name, type, config, enabled, created_by)
    VALUES (1, 'existing', 'telegram', '{}', 0, 1)`).run();
  const readChannels = () => env.DB.prepare("SELECT * FROM notification_channels").all();
  const before = await readChannels();

  let response: Record<string, unknown> = { id: "mail" };
  const fetch = t.mock.method(globalThis, "fetch", async (_url: string, _init: RequestInit) => Response.json(response));
  assert.equal((await send("wecom", { webhookUrl: "https://example.com/cgi-bin/webhook/send?key=test" })).status, 400);
  assert.equal((await send("feishu", { webhookUrl: "https://open.feishu.cn/not-a-robot" })).status, 400);
  assert.equal((await send("resend", { from: "invalid", to: "demo@example.com", apiKey: "test" })).status, 400);
  assert.equal((await send("unknown", {})).status, 400);
  assert.equal(fetch.mock.callCount(), 0);

  const mail = await send("resend", {
    apiKey: "test", from: "ops@example.com", fromName: "运维", to: "a@example.com, b@example.com",
  });
  assert.equal(mail.status, 200);
  const payload = JSON.parse(String(fetch.mock.calls[0].arguments[1].body));
  assert.equal(payload.from, "运维 <ops@example.com>");
  assert.deepEqual(payload.to, ["a@example.com", "b@example.com"]);
  assert.match(payload.html, /LunaProbe · 测试通知/);
  assert.doesNotMatch(payload.subject, /ignored/);

  response = { ok: true };
  const telegram = { botToken: "123:demo", chatId: "-42" };
  assert.equal((await send("telegram", telegram)).status, 200);
  assert.equal(JSON.parse(String(fetch.mock.calls[1].arguments[1].body)).chat_id, "-42");
  response = { code: 0 };
  const feishu = { webhookUrl: "https://open.feishu.cn/open-apis/bot/v2/hook/demo" };
  assert.equal((await send("feishu", feishu)).status, 200);
  response = { errcode: 0 };
  const wecom = { webhookUrl: "https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=demo" };
  assert.equal((await send("wecom", wecom)).status, 200);
  assert.equal(fetch.mock.callCount(), 4);
  for (const call of fetch.mock.calls) {
    assert.equal(call.arguments[1].redirect, "manual");
    assert(call.arguments[1].signal);
    assert.match(String(call.arguments[1].body), /测试通知/);
  }

  response = { errcode: 40014, errmsg: "private-error" };
  const failed = await send("wecom", wecom);
  assert.equal(failed.status, 502);
  assert.deepEqual(await failed.json(), { success: false });
  assert.deepEqual((await readChannels()).results, before.results);
  assert.equal(await env.DB.prepare("SELECT COUNT(*) AS count FROM notification_history").first("count"), 0);
});
