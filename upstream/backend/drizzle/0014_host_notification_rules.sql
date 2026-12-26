ALTER TABLE notification_settings ADD COLUMN renewal_reminder TEXT;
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
  COALESCE(NULLIF(json_extract(r.config, '$.template'), ''), '${name} · ${due} · ${remaining}' || char(10) || '${region} · ${provider} · ${price} / ${cycle} · ${auto}'),
  1, u.id, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM users u LEFT JOIN renewal_rules r ON r.user_id = u.id
WHERE NOT EXISTS (
  SELECT 1 FROM notification_templates WHERE created_by = u.id AND type = 'renewal'
);
--> statement-breakpoint
UPDATE agents SET renewal = json_remove(renewal, '$.schedule', '$.remind') WHERE renewal IS NOT NULL;
