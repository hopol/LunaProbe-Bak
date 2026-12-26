import { reminderTemplate } from "./renewal";
import { subscriptionTemplate } from "./subscriptions";

export const defaultTemplates = [
  {
    name: "网站状态通知",
    type: "monitor",
    subject: "${event} · ${name}",
    content: "${diagnosis}\n地址：${address}\n响应时间：${response_time}\n检测时间：${time}",
  },
  {
    name: "主机状态与资源告警",
    type: "agent",
    subject: "${event} · ${name}",
    content: "${diagnosis}\n${host}\n检测时间：${time}",
  },
  reminderTemplate,
  subscriptionTemplate,
];

export type MessageTemplate = typeof defaultTemplates[number] & { isCustom?: boolean };
export type Variables = Record<string, string>;
export type Tone = "danger" | "success" | "warning" | "info";
export interface NotificationMessage {
  subject: string;
  content: string;
  tone: Tone;
}

export function renderText(template: string, values: Variables) {
  // 只替换模板本身的占位符，不再解析名称、错误信息等数据中的占位符。
  return template.replace(/\\n|\r\n?/g, "\n").split("\n").map(line => {
    const result = line.replace(/\$\{(\w+)\}/g, (_, key: string) =>
      Object.prototype.hasOwnProperty.call(values, key) ? values[key] : "—");
    return line && !result.trim() ? null : result;
  }).filter(line => line !== null).join("\n").trim();
}

export function renderSubject(template: string, values: Variables) {
  return renderText(template, values).replace(/[\r\n\t]+/g, " ").slice(0, 160);
}

export function formatExpectedStatus(status: string) {
  return /^[1-5]$/.test(status) ? status + "xx" : status;
}

export function renderAlert(template: MessageTemplate, values: Variables): NotificationMessage {
  const { status, status_code: code, expected_status: expected, error } = values;
  let address = "";
  let tone: Tone = "info";
  let event = status;
  let diagnosis = "";
  let host = "";
  if (template.type === "monitor") {
    try {
      const url = new URL(values.url);
      address = url.origin + url.pathname;
    } catch {
      address = "—";
    }
    const up = status === "up";
    tone = up ? "success" : "danger";
    event = up ? "🟢 网站恢复" : "🔴 网站异常";
    const target = formatExpectedStatus(expected);
    if (code && code !== "无") {
      diagnosis = "HTTP 状态：" + code + (up || !target ? "" : "（预期 " + target + "）");
    } else if (!up) {
      diagnosis = "故障原因：" + (error && error !== "无" ? error : "未收到响应");
    }
  } else if (template.type === "agent") {
    if (status === "online") {
      tone = "success";
      event = "🟢 主机上线";
    } else if (status === "offline") {
      tone = "danger";
      event = "🔴 主机离线";
      diagnosis = "故障原因：心跳超时";
      if (values.last_seen) diagnosis += "\n最后上报：" + values.last_seen;
    } else {
      tone = "warning";
      event = "🟠 " + status.replace("磁盘总", "磁盘").replace("使用率告警", "超限");
      diagnosis = values.details || error;
    }
    const fields = [["主机名", values.hostname], ["IP 地址", values.ip_addresses], ["系统", values.os]];
    host = fields.filter(([, value]) => value && value !== "未知")
      .map(([label, value]) => label + "：" + value).join("\n");
  }
  const data = { ...values, event, diagnosis, host, address };
  return { subject: renderSubject(template.subject, data), content: renderText(template.content, data), tone };
}

export function reminderValues(values: Variables, en: boolean): Variables {
  const context = [values.category || values.region, values.provider].filter(Boolean).join(" · ");
  const billing = [values.price, values.cycle].filter(Boolean).join(" / ");
  return {
    ...values,
    context: context ? (en ? "Details: " : "来源：") + context : "",
    billing: billing ? (values.price ? (en ? "Cost: " : "费用：") : (en ? "Cycle: " : "周期：")) + billing : "",
  };
}

export function reminderBody(template: MessageTemplate, values: Variables, en: boolean) {
  const content = en && !template.isCustom
    ? "${name} · ${remaining}\nDue date: ${due}\n${context}\n${billing}\nRenewal: ${auto}"
    : template.content;
  return renderText(content, values);
}

export function reminderMessage(
  template: MessageTemplate,
  items: { values: Variables; line: string }[],
  en: boolean,
  overdue: boolean,
): NotificationMessage {
  const first = items[0].values;
  const count = items.length;
  const subscription = template.type === "subscription";
  const label = subscription ? (en ? "Subscription" : "订阅") : (en ? "Host" : "主机");
  const event = (subscription ? "📅 " : "⏳ ") + label + (en ? " reminder" : "到期提醒");
  const summary = count === 1 ? first.name + " · " + first.remaining : count + (en ? " items" : " 项");
  const subject = renderSubject(template.subject, { ...first, event, summary, count: String(count) });
  let content = items.map(item => item.line).join("\n\n");
  // 单项的名称和剩余时间已在默认标题中，合并发送时则需要逐项保留。
  if (count === 1 && !template.isCustom &&
      subject.endsWith(summary) && content.startsWith(summary + "\n")) {
    content = content.slice(summary.length + 1);
  }
  return { subject, content, tone: overdue ? "danger" : "warning" };
}
