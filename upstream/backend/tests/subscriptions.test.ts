import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { getPlatformProxy } from "wrangler";
import { defaultSubscriptionRules, type SubscriptionInput } from "../../shared/subscriptions";
import { checkAndInitializeDatabase } from "../src/db/seed";
import { initDb } from "../src/config";
import type { Bindings } from "../src/models/db";
import { saveGlobalRules } from "../src/repositories/alertRules";
import { exportSnapshot, restoreSnapshot } from "../src/repositories/backup";
import * as repo from "../src/repositories/subscriptions";
import { checkRenewals } from "../src/jobs/renewal-task";

test("订阅隔离、提醒去重、并发续期和月末记账", async t => {
  const proxy = await getPlatformProxy<Bindings>({
    configPath: fileURLToPath(new URL("../../wrangler.toml", import.meta.url)),
    persist: false,
    experimental: { remoteBindings: false },
  });
  t.after(() => proxy.dispose());
  initDb(proxy.env);
  const db = proxy.env.DB;
  assert((await checkAndInitializeDatabase(db)).initialized);
  await db.prepare(`INSERT INTO notification_channels (id, name, type, config, created_by)
    VALUES (1, 'local', 'wecom', ?, 1)`).bind(JSON.stringify({ webhookUrl: "https://example.invalid/mock" })).run();
  const rules = { ...defaultSubscriptionRules, enabled: true, channels: [1] };
  const input: SubscriptionInput = {
    name: "Demo", enabled: true, auto: false, due: "2027-01-31",
    details: {
      category: "Media", provider: "", start: "2024-12-31", notes: "private", amount: 12,
      currency: "CNY", unit: "month", period: 1, mode: "cycle", lunar: false, notification: null,
    },
  };
  const { getNotificationConfig, deleteNotificationChannel } = await import("../src/repositories/notification");
  const { settings } = await getNotificationConfig(1);
  assert(await saveGlobalRules(1, { ...settings, subscriptions: rules }));
  await repo.createSubscription(1, input);
  assert.equal((await repo.listSubscriptions(2)).subscriptions.length, 0);
  assert.equal(await repo.removeSubscription(2, 1), false);
  assert.equal(await repo.editSubscription(2, 1, 1, input), false);
  assert.equal(await repo.renewSubscription(2, 1, 1, "2027-01-25", 12), false);
  assert.equal(await repo.removePayment(2, 1, 1), false);
  const send = t.mock.method(globalThis, "fetch", async () => Response.json({ errcode: 0 }));
  const check = (date: string) => checkRenewals(Date.parse(date + "+08:00"));
  await check("2027-01-24T08:55");
  assert.equal(send.mock.callCount(), 0);
  await Promise.all([check("2027-01-24T09:00"), check("2027-01-24T09:00")]);
  await check("2027-01-24T09:05");
  assert.equal(send.mock.callCount(), 1);
  assert.match(JSON.stringify(send.mock.calls[0].arguments), /Demo/);
  assert.doesNotMatch(JSON.stringify(send.mock.calls[0].arguments), /private/);
  const renew = () => repo.renewSubscription(1, 1, 1, "2027-01-31", 10);
  assert.equal((await Promise.all([renew(), renew()])).filter(Boolean).length, 1);
  const list = () => repo.listSubscriptions(1);
  const result = await list();
  assert.equal(result.subscriptions[0].due, "2027-02-28");
  assert.equal(result.history.length, 2);
  assert.equal(result.history[0].amount, 10);
  const edited = { ...input, auto: true, due: "2027-02-28", details: {
    ...input.details, notification: { ...rules, reminder: { ...rules.reminder, days: [2] } },
  } };
  assert(await repo.editSubscription(1, 1, 2, edited));
  await check("2027-02-25T09:00");
  assert.equal(send.mock.callCount(), 1);
  await check("2027-02-26T09:00");
  assert.equal(send.mock.callCount(), 2);
  await check("2027-03-01T00:00");
  const after = await list();
  assert.equal(after.subscriptions[0].due, "2027-03-31");
  assert.equal(after.history.length, 3);
  assert.equal(after.history[0].automatic, true);
  assert(await repo.editSubscription(1, 1, 4, { ...edited, enabled: false }));
  await check("2027-04-01T00:00");
  assert.equal((await list()).history.length, 3);
  const snapshot = await exportSnapshot(db, "compact");
  assert(await repo.removeSubscription(1, 1));
  assert.equal((await list()).history.length, 0);
  await restoreSnapshot(db, snapshot, "subscriptions", null);
  assert.equal((await list()).history.length, 3);
  assert.equal(await deleteNotificationChannel(1, 2), false);
  assert(await deleteNotificationChannel(1, 1));
  const cleaned = await list();
  assert.equal(cleaned.defaults.enabled, false);
  assert.deepEqual(cleaned.defaults.channels, []);
  const [item] = cleaned.subscriptions;
  assert.equal(item.details.notification?.enabled, false);
  assert.deepEqual(item.details.notification?.channels, []);
  assert(await repo.editSubscription(1, item.id, item.revision, { ...edited, details: item.details }));
  await check("2027-04-02T09:00");
  assert.equal(send.mock.callCount(), 2);

  const legacy = await exportSnapshot(db, "compact");
  for (const table of ["subscriptions", "subscription_payments", "subscription_deliveries"]) {
    delete legacy.columns[table];
    delete legacy.data[table];
  }
  legacy.data.notification_templates = legacy.data.notification_templates.filter(row => row.type !== "subscription");
  legacy.data.notification_settings = legacy.data.notification_settings.filter(row => row.target_type !== "global-subscription");
  const session = await db.prepare("SELECT value FROM settings WHERE key = 'session_version'").first<string>("value");
  await restoreSnapshot(db, legacy, "legacy", session);
  assert.equal((await list()).subscriptions.length, 0);
  const config = await getNotificationConfig(1);
  assert.equal(config.templates.filter(row => row.type === "subscription").length, 1);
});
