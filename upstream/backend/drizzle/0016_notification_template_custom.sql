-- 先保护所有已有文案，再由迁移器和旧备份恢复流程共用的回填逻辑识别内置模板。
ALTER TABLE notification_templates ADD COLUMN is_custom INTEGER NOT NULL DEFAULT 1 CHECK (is_custom IN (0, 1));
