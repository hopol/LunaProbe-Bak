import { defaultTemplates } from "../../../shared/notificationTemplates";
import type { D1Database } from "../models/db";

// 仅用于 0016 迁移和更早的备份，后续模板更新无需在此追加历史版本。
const legacyTemplates = [
  {
    name: "Monitor监控模板",
    type: "monitor",
    subject: "【${status}】${name} 监控状态变更",
    content:
      "🔔 网站监控状态变更通知\n\n📊 服务: ${name}\n🔄 状态: ${status} (之前: ${previous_status})\n🕒 时间: ${time}\n\n🔗 地址: ${url}\n⏱️ 响应时间: ${response_time}\n📝 实际状态码: ${status_code}\n🎯 期望状态码: ${expected_status}\n\n❗ 错误信息: ${error}",
  },
  {
    name: "Agent监控模板",
    type: "agent",
    subject: "【${status}】${name} 客户端状态变更",
    content:
      "🔔 客户端状态变更通知\n\n📊 主机: ${name}\n🔄 状态: ${status} (之前: ${previous_status})\n🕒 时间: ${time}\n\n🖥️ 主机信息:\n  主机名: ${hostname}\n  IP地址: ${ip_addresses}\n  操作系统: ${os}\n\n❗ 错误信息: ${error}",
  },
  {
    name: "主机到期提醒",
    type: "renewal",
    subject: "主机到期提醒",
    content: "${name} · ${due} · ${remaining}\n${region} · ${provider} · ${price} / ${cycle} · ${auto}",
  },
  {
    name: "订阅到期提醒",
    type: "subscription",
    subject: "订阅到期提醒",
    content: "${name} · ${due} · ${remaining}\n${category} · ${price} / ${cycle} · ${auto}",
  },
];

export function migrateNotificationTemplates(db: D1Database) {
  return legacyTemplates.flatMap(legacy => {
    const current = defaultTemplates.find(item => item.type === legacy.type);
    if (!current) return [];
    // SQLite 的 SET 表达式均读取更新前的值。单独改过的字段保留，另一项升级一次。
    return db.prepare(`UPDATE notification_templates SET
      is_custom = CASE WHEN subject = ? AND content = ? THEN 0 ELSE 1 END,
      name = CASE WHEN name = ? THEN ? ELSE name END,
      subject = CASE WHEN subject = ? THEN ? ELSE subject END,
      content = CASE WHEN content = ? THEN ? ELSE content END
      WHERE type = ? AND is_default = 1 AND is_custom = 1`).bind(
        legacy.subject, legacy.content, legacy.name, current.name,
        legacy.subject, current.subject, legacy.content, current.content, legacy.type,
      );
  });
}
