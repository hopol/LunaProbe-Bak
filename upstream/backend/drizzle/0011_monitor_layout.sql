ALTER TABLE monitors ADD COLUMN remark TEXT;
--> statement-breakpoint
ALTER TABLE monitors ADD COLUMN last_status_code INTEGER;
--> statement-breakpoint
ALTER TABLE monitors ADD COLUMN last_error TEXT;
--> statement-breakpoint
ALTER TABLE monitors ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;
