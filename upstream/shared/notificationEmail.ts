import { formatExpectedStatus, type NotificationMessage, type Tone } from "./notificationTemplates";

const colors: Record<Tone, string> = {
  danger: "#c33749",
  warning: "#b46310",
  success: "#098361",
  info: "#3064ce",
};

function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function renderRow(line: string) {
  if (!line.trim()) return '<tr><td colspan="2" height="14"></td></tr>';
  const field = line.match(/^([^：:]{1,12})(?:：|:\s+)\s*(.+)$/);
  const cell = "padding:5px 0;vertical-align:top;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word";
  if (!field) {
    return `<tr><td colspan="2" style="${cell};font-weight:600;color:#172742">${escapeHtml(line)}</td></tr>`;
  }
  // 兼容保留旧版双行状态的模板，不改写用户保存的正文。
  const label = field[1].trimEnd().replace(/(实际|期望|预期)状态码$/, "$1状态");
  const value = /(?:期望|预期)状态$/.test(label) ? formatExpectedStatus(field[2]) : field[2];
  return `<tr>
    <td class="label" width="94" style="${cell};color:#60728b">${escapeHtml(label)}</td>
    <td style="${cell};padding-left:12px;color:#20324b">${escapeHtml(value)}</td>
  </tr>`;
}

export function renderNotificationEmail({ subject, content, tone }: NotificationMessage) {
  const accent = colors[tone];
  const lines = content.split("\n");
  return `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
@media only screen and (max-width: 420px) {
  .outer { padding: 12px 6px !important; }
  .inner { padding-left: 12px !important; padding-right: 12px !important; }
  .label { width: 84px !important; }
  h1 { font-size: 16px !important; }
}
</style></head>
<body style="margin:0;background:#f1f5fa;font:14px/1.6 -apple-system,BlinkMacSystemFont,'Segoe UI','Microsoft YaHei',sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td class="outer" align="center" style="padding:24px 12px">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;table-layout:fixed;background:#fff;border:1px solid #dfe6f0;border-top:4px solid ${accent};border-radius:14px">
    <tr><td class="inner" style="padding:20px 22px 16px;text-align:left">
      <div style="font-weight:600;color:#536782;letter-spacing:.5px"><span style="color:#4869ca;font-size:18px">☾</span> LunaProbe</div>
      <h1 style="margin:10px 0 0;font-size:19px;line-height:1.5;color:#132341;overflow-wrap:anywhere;word-break:break-word">${escapeHtml(subject)}</h1>
    </td></tr>
    <tr><td class="inner" style="padding:0 22px 18px;text-align:left">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="table-layout:fixed;border-top:1px solid #e5ebf3;font-size:14px;line-height:1.65">
        <colgroup><col class="label" width="94"><col></colgroup>
        <tr><td colspan="2" height="10"></td></tr>
        ${lines.map(renderRow).join("")}
      </table>
    </td></tr>
  </table>
</td></tr></table></body></html>`;
}
