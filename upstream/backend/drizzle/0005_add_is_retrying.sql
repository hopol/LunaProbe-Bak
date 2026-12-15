-- 添加 is_retrying 字段到 monitors 表
ALTER TABLE monitors ADD COLUMN is_retrying INTEGER DEFAULT 0;
