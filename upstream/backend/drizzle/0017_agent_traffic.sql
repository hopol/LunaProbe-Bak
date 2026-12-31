ALTER TABLE agents ADD COLUMN traffic text;
--> statement-breakpoint
ALTER TABLE notification_settings ADD COLUMN on_traffic_threshold integer DEFAULT 1 NOT NULL;
