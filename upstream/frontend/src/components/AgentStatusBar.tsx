import { diskCapacity } from "../../../shared/disk";
import { locationOf, locationText } from "../lib/location";
import { agentTimes } from "../lib/uptime";
import CountryFlag from "./CountryFlag";
import RenewalLine from "./RenewalLine";
import TrafficUsage from "./TrafficUsage";
import { networkTotals } from "../../../shared/traffic";
import { Link } from "react-router-dom";
import type { ReactNode } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faAndroid,
  faApple,
  faLinux,
  faWindows,
} from "@fortawesome/free-brands-svg-icons";
import { faLaptop } from "@fortawesome/free-solid-svg-icons";
import {
  Activity,
  Clock3,
  Cpu,
  HardDrive,
  MemoryStick,
  Server,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { AgentWithLatestMetrics, MetricHistory } from "../types";
import { cn } from "../lib/utils";
import { Badge } from "./ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip";

interface AgentStatusBarProps {
  latestMetric?: MetricHistory;
  agent: AgentWithLatestMetrics;
  actions?: ReactNode;
}

function reportedTotals(metrics?: string, selected?: string[]) {
  if (!metrics) return null;
  try {
    return networkTotals(JSON.parse(metrics), selected);
  } catch {
    return null;
  }
}

interface MetricBlockProps {
  icon: ReactNode;
  label: string;
  value: string;
  detail: string;
  description?: string;
  percent?: number;
  ringClassName: string;
  iconClassName: string;
}

const formatBytes = (bytes?: number): string => {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return "--";
  if (bytes === 0) return "0 B";

  const unitSize = 1024;
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  const unitIndex = Math.min(
    Math.floor(Math.log(bytes) / Math.log(unitSize)),
    units.length - 1
  );
  const value = bytes / Math.pow(unitSize, unitIndex);
  return `${value >= 100 ? value.toFixed(0) : value.toFixed(1)} ${units[unitIndex]}`;
};

function formatCapacity(used?: number, total?: number) {
  if (used == null || !total) return "—";
  const [amount, unit] = formatBytes(used).split(" ");
  const [capacity, totalUnit] = formatBytes(total).split(" ");
  if (!unit || !totalUnit) return "—";
  const usedLabel = unit === totalUnit ? amount : amount + unit;
  return `${usedLabel}/${capacity}${totalUnit}`;
}

const formatPercent = (value?: number) =>
  value == null || !Number.isFinite(value) ? "--" : `${value.toFixed(1)}%`;

const formatLoad = (value?: number) =>
  value == null || !Number.isFinite(value) ? "--" : value.toFixed(2);

const clampPercent = (percent?: number) =>
  Math.min(100, Math.max(0, percent || 0));

const getOsIcon = (os?: string) => {
  if (!os) return faLaptop;
  const normalizedOs = os.toLowerCase();
  if (normalizedOs.includes("windows")) return faWindows;
  if (normalizedOs.includes("mac") || normalizedOs.includes("darwin")) {
    return faApple;
  }
  if (normalizedOs.includes("linux")) return faLinux;
  if (normalizedOs.includes("android")) return faAndroid;
  if (normalizedOs.includes("ios")) return faApple;
  return faLaptop;
};

const getIpAddress = (ipAddresses?: string) => {
  if (!ipAddresses) return "--";

  try {
    const parsed = JSON.parse(ipAddresses);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return `${parsed[0]}${parsed.length > 1 ? ` +${parsed.length - 1}` : ""}`;
    }
  } catch {
    // 状态页可能返回已格式化的 IP 字符串，直接展示即可。
  }

  return ipAddresses;
};

function MetricBlock({
  icon,
  label,
  value,
  detail,
  description,
  percent,
  ringClassName,
  iconClassName,
}: MetricBlockProps) {
  const progress = clampPercent(percent);
  const warning = progress >= 95 ? "text-destructive" : progress >= 85 ? "text-amber-600 dark:text-amber-400" : "";

  return (
    <div className="flex min-w-0 flex-col items-center px-0.5 py-2 text-center">
      <div className="relative size-[60px]">
        <svg
          viewBox="0 0 48 48"
          className="size-[60px] -rotate-90"
          aria-label={`${label}: ${value}`}
          role="img"
        >
          <circle
            cx="24"
            cy="24"
            r="19"
            fill="none"
            stroke="currentColor"
            strokeWidth="4"
            className="text-border/80"
          />
          <circle
            cx="24"
            cy="24"
            r="19"
            fill="none"
            pathLength="100"
            stroke="currentColor"
            strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray="100"
            strokeDashoffset={100 - progress}
            className={cn(
              "transition-[stroke-dashoffset] duration-500",
              warning || ringClassName
            )}
          />
        </svg>
        <span className={cn("absolute inset-0 flex items-center justify-center text-[11px] font-semibold tabular-nums", warning)}>
          {value}
        </span>
      </div>
      <div className="mt-1.5 flex max-w-full items-center gap-1.5 text-xs font-medium">
        <span className={iconClassName}>{icon}</span>
        <span className="truncate">{label}</span>
      </div>
      <div className="mt-1 max-w-full truncate text-[11px] text-muted-foreground" title={description || detail}>
        {detail}
      </div>
    </div>
  );
}

export default function AgentStatusBar({
  latestMetric,
  agent,
  actions,
}: AgentStatusBarProps) {
  const { t, i18n } = useTranslation();
  const geo = locationOf(agent);
  const isOnline = agent.status === "active" || agent.status === "online";
  const isConnecting = agent.status === "connecting";

  const storage = diskCapacity(latestMetric?.disk_metrics);
  const meter = actions ? agent.traffic : null;
  const total = meter?.total ?? reportedTotals(latestMetric?.network_metrics, meter?.plan.interfaces);
  const memoryDetail = formatCapacity(latestMetric?.memory_used, latestMetric?.memory_total);
  const storageDetail = formatCapacity(storage?.used, storage?.total);
  const cpuDetail = latestMetric?.cpu_cores
    ? t("agents.cores", { count: latestMetric.cpu_cores })
    : latestMetric?.cpu_model || "—";
  const systemText = [agent.os, agent.version].filter(Boolean).join(" · ") || "--";
  // Agent 的版本格式为「发行版 版本 (内核)」，完整信息保留在提示中。
  const distribution = agent.version?.replace(/\s+\([^()]*\)$/, "").trim();
  const systemLabel = distribution && /^[a-z]/i.test(distribution)
    ? distribution[0].toUpperCase() + distribution.slice(1)
    : systemText;
  const { bootTime, uptime, lastReport, shortReport } = agentTimes(agent, i18n.language, true);

  return (
    <article className={cn("surface flex min-w-0 flex-col transition-colors hover:border-primary/40", !isOnline && !isConnecting && "border-destructive/35")}>
      <div className="@container flex flex-1 flex-col p-4">
        <div className="flex min-w-0 items-center justify-between gap-1">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground">
              <FontAwesomeIcon icon={getOsIcon(agent.os)} className="size-4" />
            </span>
            <h3 className="truncate text-base font-semibold" title={agent.name}>
              {actions ? <Link to={`/agents/${agent.id}`} className="hover:text-primary">{agent.name}</Link> : agent.name}
            </h3>
            <Badge
              variant="outline"
              className={cn(
                "h-5 shrink-0 gap-1 border-0 px-2 text-[11px]",
                isOnline
                  ? "border-emerald-500/30 bg-emerald-500/10 text-primary"
                  : isConnecting
                    ? "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                    : "bg-destructive/10 text-destructive"
              )}
            >
              <span
                className={cn(
                  "size-1.5 rounded-full",
                  isOnline
                    ? "bg-emerald-500"
                    : isConnecting
                      ? "bg-amber-500"
                      : "bg-destructive"
                )}
              />
              {isOnline
                ? t("agent.status.online")
                : isConnecting
                  ? t("agent.status.connecting")
                  : t("agent.status.offline")}
            </Badge>
          </div>
          {actions}
        </div>
        {(geo || agent.hostname || agent.ip_addresses) && <div className="mt-1.5 flex min-w-0 items-center gap-2 pl-9 text-xs text-muted-foreground">
          {geo && (
            <span className="truncate" title={locationText(geo, i18n.language)}>
              <CountryFlag code={geo.country} /> {locationText(geo, i18n.language)}
            </span>
          )}
          {!geo && <span className="max-w-[48%] truncate" title={agent.hostname || "--"}>
            {agent.hostname || "--"}
          </span>}
          <span className="text-border">/</span>
          <span className="truncate font-mono" title={agent.geo_auto?.ip || getIpAddress(agent.ip_addresses)}>
            {agent.geo_auto?.ip || getIpAddress(agent.ip_addresses)}
          </span>
        </div>}

        <div className={cn("my-3 grid grid-cols-3 gap-1 rounded-xl bg-muted/50 py-1", !isOnline && "opacity-70 grayscale-[55%]")}>
          <MetricBlock
            icon={<Cpu className="size-3.5" />}
            label={t("agent.metrics.cpu.title")}
            value={formatPercent(latestMetric?.cpu_usage)}
            detail={cpuDetail}
            description={latestMetric?.cpu_model}
            percent={latestMetric?.cpu_usage}
            ringClassName="text-primary"
            iconClassName="text-primary"
          />
          <MetricBlock
            icon={<MemoryStick className="size-3.5" />}
            label={t("agent.metrics.memory.title")}
            value={formatPercent(latestMetric?.memory_usage_rate)}
            detail={memoryDetail}
            percent={latestMetric?.memory_usage_rate}
            ringClassName="text-sky-500"
            iconClassName="text-sky-500"
          />
          <MetricBlock
            icon={<HardDrive className="size-3.5" />}
            label={t("agent.metrics.disk.title")}
            value={formatPercent(storage?.percent)}
            detail={storageDetail}
            percent={storage?.percent}
            ringClassName="text-violet-500"
            iconClassName="text-violet-500"
          />
        </div>

        <div className="flex items-center justify-between gap-1 text-xs tabular-nums">
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <Activity className="size-3.5 text-violet-500" />
            {t("agent.metrics.load.title")}
          </span>
          {([1, 5, 15] as const).map(minutes => (
            <span key={minutes} className="inline-flex items-baseline gap-1 font-medium @min-[18rem]:gap-1.5">
              <span className="text-[10px] font-normal text-muted-foreground">{minutes}m</span>
              {formatLoad(latestMetric?.[`load_${minutes}`])}
            </span>
          ))}
        </div>

        <div className="mt-3 border-y border-border/60 py-3">
          <TrafficUsage agentId={agent.id} meter={meter} total={total} />
        </div>
        <footer className="flex min-w-0 items-center justify-between gap-2 pt-3 text-[11px] text-muted-foreground">
          <span className="flex min-w-0 items-center gap-1.5" title={systemText}>
            <Server className={cn("size-3.5 shrink-0", actions && agent.renewal && "@max-[17rem]:hidden")} />
            <span className="truncate">{systemLabel}</span>
          </span>
          {actions && agent.renewal && <RenewalLine info={agent.renewal} compact />}
          <Tooltip>
            <TooltipTrigger asChild>
              <span tabIndex={0} className="flex shrink-0 items-center gap-1.5 tabular-nums">
                <Clock3 className="size-3.5" />
                <span className="sr-only">{t(uptime ? "agent.uptime" : "agent.lastReport")}: </span>
                {uptime ?? shortReport}
              </span>
            </TooltipTrigger>
            <TooltipContent className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 tabular-nums">
              {bootTime && (
                <>
                  <span className="text-muted-foreground">{t("agent.bootTime")}</span>
                  <span>{bootTime}</span>
                </>
              )}
              <span className="text-muted-foreground">{t("agent.lastReport")}</span>
              <span>{lastReport}</span>
            </TooltipContent>
          </Tooltip>
        </footer>
      </div>
    </article>
  );
}
