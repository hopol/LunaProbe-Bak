ALTER TABLE agents ADD COLUMN renewal TEXT;
--> statement-breakpoint
CREATE TABLE renewal_rules (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  config TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE renewal_deliveries (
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
CREATE INDEX agents_renewal_owner_idx ON agents(created_by) WHERE renewal IS NOT NULL;
