import { migrateNotificationTemplates } from "./migrateNotificationTemplates";
import { MIGRATIONS } from "./generated-migrations";
import { Bindings } from "../models";

const tableExists = async (
  d1: Bindings["DB"],
  tableName: string
): Promise<boolean | undefined> => {
  const result = await d1
    .prepare("SELECT * FROM sqlite_master WHERE type='table' AND name=?")
    .bind(tableName)
    .run();
  return result.success && result.results && result.results.length > 0;
}

// 执行所有迁移脚本
export async function runMigrations(d1: Bindings["DB"]): Promise<void> {
  try {
    console.log("开始执行数据库迁移...");
    // 检查迁移记录表是否存在
    const migrationsTableExists = await tableExists(d1, "migrations");
    if (!migrationsTableExists) {
      // 创建迁移记录表
      await d1
        .prepare(
          "CREATE TABLE IF NOT EXISTS migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, timestamp TEXT)"
        )
        .run();
      console.log("迁移记录表创建成功");
    }

    const records = await d1.prepare("SELECT name FROM migrations").all<{ name: string }>();
    const applied = new Set(records.results?.map(record => record.name));
    for (const migration of MIGRATIONS) {
      if (applied.has(migration.name)) continue;

      const statements = migration.sql
        .split("--> statement-breakpoint")
        .map((statement) => statement.trim())
        .filter(Boolean);

      for (const statement of statements) {
        try {
          const result = await d1.prepare(statement).run();
          if (!result.success) {
            throw new Error(result.error || "未知数据库错误");
          }
        } catch (error) {
          // 早期版本的首个建表脚本已经包含过个别后续字段，
          // 新数据库执行补充迁移时允许跳过同名字段。
          const message =
            error instanceof Error ? error.message : String(error);
          if (!message.toLowerCase().includes("duplicate column name")) {
            throw error;
          }
          console.log(`迁移 ${migration.name} 中的字段已存在，跳过`);
        }
      }

      const record = d1.prepare("INSERT INTO migrations (name, timestamp) VALUES (?, ?)")
        .bind(migration.name, new Date().toISOString());
      if (migration.name === "0016_notification_template_custom.sql") {
        // 回填和迁移记录一并提交，避免部分失败时再次处理已升级的模板。
        await d1.batch([...migrateNotificationTemplates(d1), record]);
      } else {
        await record.run();
      }
      console.log(`迁移 ${migration.name} 成功`);
    }

    console.log("所有迁移已完成");
  } catch (error) {
    console.error("执行迁移脚本时出错:", error);
    throw error;
  }
}
