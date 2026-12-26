import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  reminderBody, reminderMessage, reminderValues, renderAlert, type MessageTemplate, type NotificationMessage,
} from "../../../../shared/notificationTemplates";
import { renderNotificationEmail } from "../../../../shared/notificationEmail";

interface TemplatePreviewProps {
  template: MessageTemplate;
  english: boolean;
  email?: boolean;
}

const time = "2026/12/24 09:15:00";

function sample(template: MessageTemplate, scenario: number, en: boolean): NotificationMessage {
  if (template.type === "monitor") {
    const up = scenario === 1;
    const code = up ? "200" : "503";
    const url = "https://api.example.com/health";
    const response = up ? "86ms" : "320ms";
    const error = up ? "无" : "状态码不符合预期: 503, 预期: 2xx";
    return renderAlert(template, {
      name: "支付 API", url, time, response_time: response, status: up ? "up" : "down",
      previous_status: up ? "down" : "up", status_code: code, expected_status: "2", error,
      details: `URL: ${url}\n响应时间: ${response}\n状态码: ${code}\n错误信息: ${error}`,
    });
  }
  if (template.type === "agent") {
    const metrics = "CPU使用率：96.2%（阈值 90%）\n内存使用率：88.1%（阈值 85%）";
    const lastSeen = "2026/12/24 09:10:00";
    return renderAlert(template, {
      name: "东京节点", time, hostname: "tokyo-01", ip_addresses: "192.0.2.18", os: "Debian 12",
      status: ["offline", "online", "CPU、内存使用率告警"][scenario],
      previous_status: ["online", "offline", "normal"][scenario],
      error: ["客户端连接超时", "无", metrics][scenario],
      last_seen: scenario === 2 ? "" : lastSeen,
      details: scenario === 2 ? metrics : "主机名: tokyo-01\nIP地址: 192.0.2.18\n操作系统: Debian 12\n最后连接时间: " + lastSeen,
    });
  }

  const subscription = template.type === "subscription";
  const values = reminderValues({
    name: subscription ? "GitHub Pro" : (en ? "Tokyo" : "东京节点"),
    remaining: (en ? ["3d left", "Due today", "1d overdue"] : ["剩余 3 天", "今天到期", "已过期 1 天"])[scenario],
    due: ["2026-12-27", "2026-12-24", "2026-12-23"][scenario],
    region: subscription ? "" : (en ? "Japan · Tokyo" : "日本 · 东京"),
    provider: subscription ? "GitHub" : "Vultr", category: subscription ? (en ? "Development" : "开发工具") : "",
    price: subscription ? "4 USD" : "6 USD", cycle: en ? "1 mo" : "1 个月", auto: en ? "Manual" : "手动续费",
  }, en);
  const line = reminderBody(template, values, en);
  return reminderMessage(template, [{ values, line }], en, scenario === 2);
}

export default function TemplatePreview({ template, english, email }: TemplatePreviewProps) {
  const { t } = useTranslation();
  const [scenario, setScenario] = useState(0);
  const options = template.type === "monitor"
    ? ["notifications.events.onDownOnly", "notifications.events.onRecovery"]
    : template.type === "agent"
      ? ["notifications.events.onOffline", "notifications.events.onRecoveryAgent", "notifications.templates.threshold"]
      : ["notifications.templates.soon", "renewal.today", "renewal.expired"];
  const message = sample(template, scenario, english);
  return (
    <div className="grid min-w-0 gap-3">
      <div className="flex flex-wrap items-center gap-1 text-xs">
        {!email && <span className="mr-1 text-muted-foreground">{t("notifications.templates.preview")}</span>}
        {options.map((option, index) => (
          <button key={option} type="button" aria-pressed={scenario === index}
            className="rounded-md px-2 py-1.5 text-muted-foreground hover:bg-muted aria-pressed:bg-primary/10 aria-pressed:text-primary"
            onClick={() => setScenario(index)}>
            {t(option)}
          </button>
        ))}
      </div>
      {email ? (
        <iframe sandbox="" title={t("notifications.templates.emailPreview")}
          className="h-[min(25rem,52dvh)] w-full rounded-xl border" srcDoc={renderNotificationEmail(message)} />
      ) : (
        <div className="grid min-w-0 gap-2 rounded-xl border bg-background/50 p-3 text-sm [overflow-wrap:anywhere]">
          <strong className="font-semibold">{message.subject}</strong>
          <div className="max-h-48 overflow-y-auto leading-6 whitespace-pre-wrap text-muted-foreground">{message.content}</div>
        </div>
      )}
    </div>
  );
}
