import assert from "node:assert/strict";
import { test } from "node:test";
import { formatSender } from "../../shared/mailSender";
import { renderNotificationEmail } from "../../shared/notificationEmail";
import { defaultTemplates, reminderBody, reminderMessage, reminderValues, renderAlert } from "../../shared/notificationTemplates";
import { fileURLToPath } from "node:url";
import { getPlatformProxy } from "wrangler";
import { initDb } from "../src/config";
import { runMigrations } from "../src/db/migration";
import { checkAndInitializeDatabase } from "../src/db/seed";
import type { Bindings } from "../src/models/db";
import { exportSnapshot, restoreSnapshot } from "../src/repositories/backup";
import { getNotificationTemplates, getNotificationTemplateById, updateNotificationTemplate } from "../src/repositories/notification";
import { sendNotificationByChannel } from "../src/services/NotificationService";

test("发件邮箱只接受单个地址，发件人名称单独设置且拒绝多行邮件头", () => {
  const from = "alerts@example.com";
  assert.equal(formatSender({ from }), "LunaProbe <alerts@example.com>");
  assert.equal(formatSender({ from, fromName: "月探" }), "月探 <alerts@example.com>");
  assert.equal(formatSender({ from: '"运维" <alerts@example.com>' }), null);
  assert.equal(formatSender({ from: "旧名称 <alerts@example.com>", fromName: "月探" }), null);
  assert.equal(formatSender({ from, fromName: "ops\r\nBcc: other@example.com" }), null);
  assert.equal(formatSender({ from: "alerts@example.com,other@example.com" }), null);
});

test("0016 迁移和旧备份仅回填一次，自定义标记与选用状态互相独立", async t => {
  const proxy = await getPlatformProxy<Bindings>({
    configPath: fileURLToPath(new URL("../../wrangler.toml", import.meta.url)),
    persist: false,
    experimental: { remoteBindings: false },
  });
  t.after(() => proxy.dispose());
  initDb(proxy.env);
  const db = proxy.env.DB;
  assert((await checkAndInitializeDatabase(db)).initialized);
  const initial = await getNotificationTemplates(1);
  assert.equal(initial.length, 4);
  assert(initial.every(row => row.is_default && !row.is_custom));

  // 在临时 D1 中模拟 0015：未修改、部分修改、独立模板三种记录。
  await db.batch([
    db.prepare("DELETE FROM migrations WHERE name = '0016_notification_template_custom.sql'"),
    db.prepare("ALTER TABLE notification_templates DROP COLUMN is_custom"),
    db.prepare("UPDATE notification_templates SET name = '我的模板', subject = ?, content = ? WHERE type = 'monitor'")
      .bind("【${status}】${name} 监控状态变更", "自定义：${name}\\n${diagnosis}"),
    db.prepare("UPDATE notification_templates SET subject = '主机到期提醒', content = ? WHERE type = 'renewal'")
      .bind("${name} · ${due} · ${remaining}\n${region} · ${provider} · ${price} / ${cycle} · ${auto}"),
    db.prepare("UPDATE notification_templates SET subject = '我的订阅', content = ? WHERE type = 'subscription'")
      .bind("${name} · ${due} · ${remaining}\n${category} · ${price} / ${cycle} · ${auto}"),
    db.prepare("UPDATE notification_templates SET is_default = 0 WHERE type = 'agent'"),
  ]);
  const oldSnapshot = await exportSnapshot(db, "compact");
  await runMigrations(db);
  const migrated = await getNotificationTemplates(1);
  const template = migrated.find(item => item.type === "monitor")!;
  assert(template.is_custom && template.is_default);
  assert.equal(template.name, "我的模板");
  assert(!migrated.find(item => item.type === "renewal")!.is_custom);
  assert(migrated.find(item => item.type === "agent")!.is_custom);
  const subscription = migrated.find(item => item.type === "subscription")!;
  assert(subscription.is_custom);
  assert.equal(subscription.subject, "我的订阅");
  assert.equal(subscription.content, initial.find(item => item.type === "subscription")!.content);
  const result = renderAlert(template, {
    name: "${status}", status: "down", status_code: "503", expected_status: "2",
  });
  assert.equal(result.subject, "🔴 网站异常 · ${status}");
  assert.equal(result.content, "自定义：${status}\nHTTP 状态：503（预期 2xx）");
  await restoreSnapshot(db, oldSnapshot, "old", null);
  assert.deepEqual(await getNotificationTemplates(1), migrated);

  const current = () => getNotificationTemplateById(template.id, 1);
  const defaults = initial.find(item => item.type === "monitor")!;
  assert(await updateNotificationTemplate(template.id, 1, { is_custom: false }));
  // 模拟内置模板换版：数据库文案过时，但未自定义时读取代码中的最新版本。
  await db.prepare("UPDATE notification_templates SET content = '过时文案' WHERE id = ?").bind(template.id).run();
  assert.equal((await current())?.content, defaults.content);
  assert(await updateNotificationTemplate(template.id, 1, { name: "改名" }));
  assert.equal((await current())?.is_custom, false);
  assert(await updateNotificationTemplate(template.id, 1, { subject: defaults.subject }));
  assert.equal((await current())?.content, defaults.content);
  assert.equal((await current())?.is_custom, true);
  const snapshot = await exportSnapshot(db, "compact");
  assert(await updateNotificationTemplate(template.id, 1, { is_custom: false }));
  const session = await db.prepare("SELECT value FROM settings WHERE key = 'session_version'").first<string>("value");
  await restoreSnapshot(db, snapshot, "new", session);
  await runMigrations(db);
  assert.equal((await current())?.is_custom, true);
  assert.equal((await current())?.is_default, true);
});

test("网站恢复时隐藏错误和敏感地址参数，主机超限逐项显示", () => {
  const monitor = defaultTemplates.find(template => template.type === "monitor")!;
  const result = renderAlert(monitor, {
    name: "API", status: "up", status_code: "200", expected_status: "2", time: "12:30",
    url: "https://user:secret@example.com/status?token=secret#secret", response_time: "42ms", error: "无",
  });
  assert.equal(result.tone, "success");
  assert.match(result.content, /地址：https:\/\/example.com\/status\n响应时间：42ms/);
  assert.doesNotMatch(result.content, /secret|错误|无|预期/);
  const agent = defaultTemplates.find(template => template.type === "agent")!;
  const alert = renderAlert(agent, {
    name: "东京", status: "CPU、内存使用率告警", details: "CPU：92%\n内存：93%", hostname: "未知", time: "09:00",
  });
  assert.equal(alert.subject, "🟠 CPU、内存超限 · 东京");
  assert.equal(alert.content, "CPU：92%\n内存：93%\n检测时间：09:00");
});

test("英文到期提醒保留合并标题，缺少费用或地区时不显示空行", () => {
  const template = defaultTemplates.find(item => item.type === "renewal")!;
  const data = reminderValues({ name: "Demo", remaining: "3d left", due: "2027-01-01", auto: "Manual" }, true);
  const item = { values: data, line: reminderBody(template, data, true) };
  const group = reminderMessage(template, [item, item], true, false);
  assert.match(group.subject, /2 items$/);
  assert.equal(group.content, item.line + "\n\n" + item.line);
  assert.doesNotMatch(reminderMessage(template, [item], true, false).content, /Demo/);
  assert.equal(reminderBody(template, data, true), "Demo · 3d left\nDue date: 2027-01-01\nRenewal: Manual");
});

test("旧版邮件状态标签与数字留出间距，区分状态范围和具体状态", () => {
  const html = renderNotificationEmail({
    subject: "网站异常",
    content: "📝 实际状态码: 503\n🎯 期望状态码: 2\n期望状态码：204",
    tone: "danger",
  });
  assert.match(html, /📝 实际状态<\/td>\s*<td [^>]*padding-left:12px[^>]*>503<\/td>/);
  assert.match(html, /🎯 期望状态<\/td>\s*<td [^>]*>2xx<\/td>/);
  assert.match(html, /期望状态<\/td>\s*<td [^>]*>204<\/td>/);
});

test("Resend 使用渠道名称配置、纯文本和安全转义的 HTML", async t => {
  const request = t.mock.method(globalThis, "fetch", async (_url: string, _init: RequestInit) => Response.json({ id: "test" }));
  const channel = {
    id: 1, type: "resend", enabled: true, created_by: 1, name: "test", created_at: "", updated_at: "",
    config: JSON.stringify({ apiKey: "test", from: "alerts@example.com", fromName: "月探", to: "test@example.com" }),
  };
  const body = "故障原因：<img src=x> & timeout\n\n主机：东京";
  const result = await sendNotificationByChannel(channel, "告警 · <API>", body, "danger");
  assert.equal(result.success, true);
  const mail = JSON.parse(String(request.mock.calls[0].arguments[1].body));
  assert.equal(mail.from, "月探 <alerts@example.com>");
  assert.equal(mail.text, body);
  assert.match(mail.html, /&lt;API&gt;/);
  assert.match(mail.html, /&lt;img src=x&gt; &amp; timeout/);
  assert.doesNotMatch(mail.html, /<img|&amp;amp;/);
});
