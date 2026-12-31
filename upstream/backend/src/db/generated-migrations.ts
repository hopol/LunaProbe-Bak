// 此文件由 generate-migrations.ts 自动生成
// 请不要手动修改

export interface Migration {
  name: string;
  sql: string;
}

export const MIGRATIONS: Migration[] = [
  {
    name: "0000_romantic_next_avengers.sql",
    sql: `CREATE TABLE IF NOT EXISTS \`agent_metrics_24h\` (
	\`id\` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	\`agent_id\` integer NOT NULL,
	\`timestamp\` text DEFAULT 'CURRENT_TIMESTAMP',
	\`cpu_usage\` real,
	\`cpu_cores\` integer,
	\`cpu_model\` text,
	\`memory_total\` integer,
	\`memory_used\` integer,
	\`memory_free\` integer,
	\`memory_usage_rate\` real,
	\`load_1\` real,
	\`load_5\` real,
	\`load_15\` real,
	\`disk_metrics\` text,
	\`network_metrics\` text,
	FOREIGN KEY (\`agent_id\`) REFERENCES \`agents\`(\`id\`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS \`agents\` (
	\`id\` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	\`name\` text NOT NULL,
	\`token\` text NOT NULL,
	\`created_by\` integer NOT NULL,
	\`status\` text DEFAULT 'inactive',
	\`created_at\` text NOT NULL,
	\`updated_at\` text NOT NULL,
	\`hostname\` text,
	\`ip_addresses\` text,
	\`os\` text,
	\`version\` text,
	\`keepalive\` text,
	\`cpu_usage\` real,
	\`memory_total\` integer,
	\`memory_used\` integer,
	\`disk_total\` integer,
	\`disk_used\` integer,
	\`network_rx\` integer,
	\`network_tx\` integer,
	FOREIGN KEY (\`created_by\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS \`agents_token_unique\` ON \`agents\` (\`token\`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS \`monitor_daily_stats\` (
	\`id\` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	\`monitor_id\` integer NOT NULL,
	\`date\` text NOT NULL,
	\`total_checks\` integer DEFAULT 0 NOT NULL,
	\`up_checks\` integer DEFAULT 0 NOT NULL,
	\`down_checks\` integer DEFAULT 0 NOT NULL,
	\`avg_response_time\` integer DEFAULT 0,
	\`min_response_time\` integer DEFAULT 0,
	\`max_response_time\` integer DEFAULT 0,
	\`availability\` real DEFAULT 0,
	\`created_at\` text NOT NULL,
	FOREIGN KEY (\`monitor_id\`) REFERENCES \`monitors\`(\`id\`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS \`monitor_status_history_24h\` (
	\`id\` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	\`monitor_id\` integer NOT NULL,
	\`status\` text NOT NULL,
	\`timestamp\` text DEFAULT 'CURRENT_TIMESTAMP',
	\`response_time\` integer,
	\`status_code\` integer,
	\`error\` text,
	FOREIGN KEY (\`monitor_id\`) REFERENCES \`monitors\`(\`id\`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS \`monitors\` (
	\`id\` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	\`name\` text NOT NULL,
	\`url\` text NOT NULL,
	\`method\` text NOT NULL,
	\`interval\` integer NOT NULL,
	\`timeout\` integer NOT NULL,
	\`expected_status\` integer NOT NULL,
	\`headers\` text NOT NULL,
	\`body\` text,
	\`created_by\` integer NOT NULL,
	\`active\` integer NOT NULL,
	\`is_retrying\` INTEGER DEFAULT 0,
	\`status\` text DEFAULT 'pending',
	\`response_time\` integer DEFAULT 0,
	\`last_checked\` text,
	\`created_at\` text NOT NULL,
	\`updated_at\` text NOT NULL,
	FOREIGN KEY (\`created_by\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS \`notification_channels\` (
	\`id\` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	\`name\` text NOT NULL,
	\`type\` text NOT NULL,
	\`config\` text NOT NULL,
	\`enabled\` integer DEFAULT 1 NOT NULL,
	\`created_by\` integer NOT NULL,
	\`created_at\` text DEFAULT 'CURRENT_TIMESTAMP',
	\`updated_at\` text DEFAULT 'CURRENT_TIMESTAMP',
	FOREIGN KEY (\`created_by\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS \`notification_history\` (
	\`id\` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	\`type\` text NOT NULL,
	\`target_id\` integer,
	\`channel_id\` integer NOT NULL,
	\`template_id\` integer NOT NULL,
	\`status\` text NOT NULL,
	\`content\` text NOT NULL,
	\`error\` text,
	\`sent_at\` text DEFAULT 'CURRENT_TIMESTAMP',
	FOREIGN KEY (\`channel_id\`) REFERENCES \`notification_channels\`(\`id\`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (\`template_id\`) REFERENCES \`notification_templates\`(\`id\`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS \`notification_settings\` (
	\`id\` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	\`user_id\` integer NOT NULL,
	\`target_type\` text DEFAULT 'global' NOT NULL,
	\`target_id\` integer,
	\`enabled\` integer DEFAULT 1 NOT NULL,
	\`on_down\` integer DEFAULT 1 NOT NULL,
	\`on_recovery\` integer DEFAULT 1 NOT NULL,
	\`on_offline\` integer DEFAULT 1 NOT NULL,
	\`on_cpu_threshold\` integer DEFAULT 0 NOT NULL,
	\`cpu_threshold\` integer DEFAULT 90 NOT NULL,
	\`on_memory_threshold\` integer DEFAULT 0 NOT NULL,
	\`memory_threshold\` integer DEFAULT 85 NOT NULL,
	\`on_disk_threshold\` integer DEFAULT 0 NOT NULL,
	\`disk_threshold\` integer DEFAULT 90 NOT NULL,
	\`channels\` text DEFAULT '[]',
	\`created_at\` text DEFAULT 'CURRENT_TIMESTAMP',
	\`updated_at\` text DEFAULT 'CURRENT_TIMESTAMP',
	FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS \`notification_templates\` (
	\`id\` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	\`name\` text NOT NULL,
	\`type\` text NOT NULL,
	\`subject\` text NOT NULL,
	\`content\` text NOT NULL,
	\`is_default\` integer DEFAULT 0 NOT NULL,
	\`created_by\` integer NOT NULL,
	\`created_at\` text DEFAULT 'CURRENT_TIMESTAMP',
	\`updated_at\` text DEFAULT 'CURRENT_TIMESTAMP',
	FOREIGN KEY (\`created_by\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS \`status_page_agents\` (
	\`config_id\` integer NOT NULL,
	\`agent_id\` integer NOT NULL,
	PRIMARY KEY(\`config_id\`, \`agent_id\`),
	FOREIGN KEY (\`config_id\`) REFERENCES \`status_page_config\`(\`id\`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (\`agent_id\`) REFERENCES \`agents\`(\`id\`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS \`status_page_config\` (
	\`id\` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	\`user_id\` integer NOT NULL,
	\`title\` text DEFAULT '系统状态' NOT NULL,
	\`description\` text DEFAULT '系统当前运行状态',
	\`logo_url\` text DEFAULT '',
	\`custom_css\` text DEFAULT '',
	\`created_at\` text DEFAULT 'CURRENT_TIMESTAMP',
	\`updated_at\` text DEFAULT 'CURRENT_TIMESTAMP',
	FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS \`status_page_monitors\` (
	\`config_id\` integer NOT NULL,
	\`monitor_id\` integer NOT NULL,
	PRIMARY KEY(\`config_id\`, \`monitor_id\`),
	FOREIGN KEY (\`config_id\`) REFERENCES \`status_page_config\`(\`id\`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (\`monitor_id\`) REFERENCES \`monitors\`(\`id\`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS \`users\` (
	\`id\` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	\`username\` text NOT NULL,
	\`password\` text NOT NULL,
	\`email\` text,
	\`role\` text NOT NULL,
	\`created_at\` text NOT NULL,
	\`updated_at\` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS \`users_username_unique\` ON \`users\` (\`username\`);`
  },
  {
    name: "0001_fluffy_pestilence.sql",
    sql: `ALTER TABLE \`agents\` DROP COLUMN \`cpu_usage\`;
--> statement-breakpoint
ALTER TABLE \`agents\` DROP COLUMN \`memory_total\`;
--> statement-breakpoint
ALTER TABLE \`agents\` DROP COLUMN \`memory_used\`;
--> statement-breakpoint
ALTER TABLE \`agents\` DROP COLUMN \`disk_total\`;
--> statement-breakpoint
ALTER TABLE \`agents\` DROP COLUMN \`disk_used\`;
--> statement-breakpoint
ALTER TABLE \`agents\` DROP COLUMN \`network_rx\`;
--> statement-breakpoint
ALTER TABLE \`agents\` DROP COLUMN \`network_tx\`;`
  },
  {
    name: "0002_public_domino.sql",
    sql: `CREATE INDEX IF NOT EXISTS \`agent_metrics_24h_agent_timestamp_idx\` ON \`agent_metrics_24h\` (\`agent_id\`,\`timestamp\`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS \`monitor_daily_stats_monitor_id_date_idx\` ON \`monitor_daily_stats\` (\`monitor_id\`,\`date\`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS \`monitor_status_history_24h_monitor_timestamp_idx\` ON \`monitor_status_history_24h\` (\`monitor_id\`,\`timestamp\`);`
  },
  {
    name: "0003_reflective_random.sql",
    sql: `CREATE INDEX IF NOT EXISTS \`monitor_status_history_24h_timestamp_idx\` ON \`monitor_status_history_24h\` (\`timestamp\`);`
  },
  {
    name: "0004_many_avengers.sql",
    sql: `CREATE TABLE IF NOT EXISTS \`settings\` (
	\`key\` text PRIMARY KEY NOT NULL,
	\`value\` text
);`
  },
  {
    name: "0005_add_is_retrying.sql",
    sql: `-- 添加 is_retrying 字段到 monitors 表
ALTER TABLE monitors ADD COLUMN is_retrying INTEGER DEFAULT 0;`
  },
  {
    name: "0006_add_is_checking.sql",
    sql: `-- 补回已发布但缺失的迁移源文件，确保生成的迁移清单保持一致
ALTER TABLE monitors ADD COLUMN is_checking INTEGER DEFAULT 0;`
  },
  {
    name: "0007_add_agent_group.sql",
    sql: `ALTER TABLE agents ADD COLUMN group_name TEXT;`
  },
  {
    name: "0008_add_agent_sort_order.sql",
    sql: `ALTER TABLE agents ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;`
  },
  {
    name: "0009_restore_chunks.sql",
    sql: `CREATE TABLE IF NOT EXISTS restore_chunks (
  restore_id TEXT NOT NULL,
  table_name TEXT NOT NULL,
  part INTEGER NOT NULL,
  rows_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (restore_id, table_name, part)
);`
  },
  {
    name: "0010_agent_location.sql",
    sql: `ALTER TABLE agents ADD COLUMN geo_auto TEXT;
--> statement-breakpoint
ALTER TABLE agents ADD COLUMN geo_override TEXT;
--> statement-breakpoint
ALTER TABLE agents ADD COLUMN remark TEXT;`
  },
  {
    name: "0011_monitor_layout.sql",
    sql: `ALTER TABLE monitors ADD COLUMN remark TEXT;
--> statement-breakpoint
ALTER TABLE monitors ADD COLUMN last_status_code INTEGER;
--> statement-breakpoint
ALTER TABLE monitors ADD COLUMN last_error TEXT;
--> statement-breakpoint
ALTER TABLE monitors ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;`
  },
  {
    name: "0012_agent_status_change.sql",
    sql: `ALTER TABLE agents ADD COLUMN status_changed_at TEXT;`
  },
  {
    name: "0013_agent_renewals.sql",
    sql: `ALTER TABLE agents ADD COLUMN renewal TEXT;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS renewal_rules (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  config TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS renewal_deliveries (
  agent_id INTEGER NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  channel_id INTEGER NOT NULL REFERENCES notification_channels(id) ON DELETE CASCADE,
  due TEXT NOT NULL,
  day TEXT NOT NULL,
  state TEXT NOT NULL,
  attempts INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (day, agent_id, channel_id, due)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS agents_renewal_owner_idx ON agents(created_by) WHERE renewal IS NOT NULL;`
  },
  {
    name: "0014_host_notification_rules.sql",
    sql: `ALTER TABLE notification_settings ADD COLUMN renewal_reminder TEXT;
--> statement-breakpoint
UPDATE notification_settings
SET renewal_reminder = (
  SELECT json_remove(config, '$.template', '$.channels', '$.inheritChannels')
  FROM renewal_rules WHERE user_id = notification_settings.user_id
)
WHERE target_type = 'global-agent' AND renewal_reminder IS NULL;
--> statement-breakpoint
INSERT INTO notification_templates (name, type, subject, content, is_default, created_by, created_at, updated_at)
SELECT '主机到期提醒', 'renewal', '主机到期提醒',
  COALESCE(NULLIF(json_extract(r.config, '$.template'), ''), '\${name} · \${due} · \${remaining}' || char(10) || '\${region} · \${provider} · \${price} / \${cycle} · \${auto}'),
  1, u.id, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM users u LEFT JOIN renewal_rules r ON r.user_id = u.id
WHERE NOT EXISTS (
  SELECT 1 FROM notification_templates WHERE created_by = u.id AND type = 'renewal'
);
--> statement-breakpoint
UPDATE agents SET renewal = json_remove(renewal, '$.schedule', '$.remind') WHERE renewal IS NOT NULL;`
  },
  {
    name: "0015_subscriptions.sql",
    sql: `CREATE TABLE IF NOT EXISTS subscriptions (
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
CREATE INDEX IF NOT EXISTS subscriptions_owner_due_idx ON subscriptions(created_by, due);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS subscriptions_auto_due_idx ON subscriptions(enabled, auto, due);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS subscription_payments (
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
CREATE INDEX IF NOT EXISTS subscription_payments_owner_idx ON subscription_payments(subscription_id, date);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS subscription_deliveries (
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
  '\${name} · \${due} · \${remaining}' || char(10) || '\${category} · \${price} / \${cycle} · \${auto}',
  1, u.id, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM users u
WHERE NOT EXISTS (SELECT 1 FROM notification_templates WHERE created_by = u.id AND type = 'subscription');`
  },
  {
    name: "0016_notification_template_custom.sql",
    sql: `-- 先保护所有已有文案，再由迁移器和旧备份恢复流程共用的回填逻辑识别内置模板。
ALTER TABLE notification_templates ADD COLUMN is_custom INTEGER NOT NULL DEFAULT 1 CHECK (is_custom IN (0, 1));`
  },
  {
    name: "0017_agent_traffic.sql",
    sql: `ALTER TABLE agents ADD COLUMN traffic text;
--> statement-breakpoint
ALTER TABLE notification_settings ADD COLUMN on_traffic_threshold integer DEFAULT 1 NOT NULL;`
  },
  {
    name: "0018_agent_uptime.sql",
    sql: `ALTER TABLE agents ADD COLUMN boot_time integer;
--> statement-breakpoint
ALTER TABLE agents ADD COLUMN uptime integer;`
  }
];
