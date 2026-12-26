CREATE TABLE subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  due TEXT NOT NULL,
  enabled INTEGER NOT NULL,
  auto INTEGER NOT NULL,
  anchor INTEGER NOT NULL CHECK(anchor BETWEEN 1 AND 31),
  revision INTEGER NOT NULL DEFAULT 1,
  details TEXT NOT NULL CHECK(json_valid(details)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX subscriptions_owner_due_idx ON subscriptions(created_by, due);
--> statement-breakpoint
CREATE INDEX subscriptions_auto_due_idx ON subscriptions(enabled, auto, due);
--> statement-breakpoint
CREATE TABLE subscription_payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  subscription_id INTEGER NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  due TEXT NOT NULL,
  amount REAL NOT NULL,
  currency TEXT NOT NULL,
  automatic INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX subscription_payments_owner_idx ON subscription_payments(subscription_id, date);
--> statement-breakpoint
CREATE TABLE subscription_deliveries (
  subscription_id INTEGER NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
  channel_id INTEGER NOT NULL REFERENCES notification_channels(id) ON DELETE CASCADE,
  due TEXT NOT NULL,
  day TEXT NOT NULL,
  state TEXT NOT NULL,
  attempts INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY(day, subscription_id, channel_id, due)
);
--> statement-breakpoint
INSERT INTO notification_templates (name, type, subject, content, is_default, created_by, created_at, updated_at)
SELECT '订阅到期提醒', 'subscription', '订阅到期提醒',
  '${name} · ${due} · ${remaining}' || char(10) || '${category} · ${price} / ${cycle} · ${auto}',
  1, u.id, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM users u
WHERE NOT EXISTS (SELECT 1 FROM notification_templates WHERE created_by = u.id AND type = 'subscription');
