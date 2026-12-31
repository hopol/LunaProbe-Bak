import type { AgentTiming } from "@/types/agents";

function formatUptime(seconds: number, language: string, compact: boolean) {
  const [day, hour, minute, second] = language.startsWith("zh")
    ? ["天", "小时", "分钟", "秒"]
    : ["d", "h", "m", "s"];
  if (seconds < 60) return seconds + second;

  const days = Math.floor(seconds / 86400);
  const hours = Math.floor(seconds / 3600) % 24;
  const minutes = Math.floor(seconds / 60) % 60;
  const parts = [];
  if (days) parts.push(days + day);
  if (hours || days) parts.push(hours + hour);
  if (!days || !compact) parts.push(minutes + minute);
  return parts.join(" ");
}

export function agentTimes(agent: AgentTiming, language: string, compact = false) {
  const { boot_time, uptime, updated_at } = agent;
  const boot = boot_time && boot_time > 0 ? new Date(boot_time * 1000) : null;
  const report = new Date(updated_at);
  const validReport = Number.isFinite(report.getTime());
  return {
    bootTime: boot && Number.isFinite(boot.getTime()) ? boot.toLocaleString(language) : null,
    uptime: uptime != null && Number.isSafeInteger(uptime) && uptime >= 0
      ? formatUptime(uptime, language, compact)
      : null,
    lastReport: validReport ? report.toLocaleString(language) : "—",
    shortReport: validReport && report.toDateString() === new Date().toDateString()
      ? report.toTimeString().slice(0, 8)
      : validReport ? report.toLocaleDateString(language) : "—",
  };
}
