CREATE TABLE restore_chunks (
  restore_id TEXT NOT NULL,
  table_name TEXT NOT NULL,
  part INTEGER NOT NULL,
  rows_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (restore_id, table_name, part)
);
