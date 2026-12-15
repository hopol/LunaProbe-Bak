-- 补回已发布但缺失的迁移源文件，确保生成的迁移清单保持一致
ALTER TABLE monitors ADD COLUMN is_checking INTEGER DEFAULT 0;
