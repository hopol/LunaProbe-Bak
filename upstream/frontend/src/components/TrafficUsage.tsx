import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowDown, ArrowLeftRight, ArrowUp, ChevronDown } from "lucide-react";
import { formatTraffic, type TrafficSummary, type TrafficTotals } from "../../../shared/traffic";
import { cn } from "@/lib/utils";

interface TrafficUsageProps {
  agentId: number;
  meter?: TrafficSummary | null;
  total: TrafficTotals | null;
  detail?: boolean;
}

function usagePercent(percent: number) {
  if (percent > 0 && percent < 0.01) return "<0.01%";
  if (percent < 1) return Number(percent.toFixed(2)) + "%";
  return Math.floor(percent * 10) / 10 + "%";
}

export default function TrafficUsage({ agentId, meter, total, detail }: TrafficUsageProps) {
  const { t } = useTranslation();
  const storageKey = "luna:traffic-view:" + agentId;
  const [preferTotal, setPreferTotal] = useState(() => {
    try {
      return localStorage.getItem(storageKey) === "total";
    } catch {
      return false;
    }
  });

  const canSwitch = !!meter && !!total;
  const monthly = meter && (!preferTotal || !total) ? meter.current : null;
  const amounts = monthly ?? total;
  const combined = amounts ? amounts.upload + amounts.download : 0;
  const uploadShare = amounts && combined > 0 ? amounts.upload / combined * 100 : 0;
  const used = monthly?.used ?? combined;
  const quota = monthly?.quota;
  const percent = quota ? used / quota * 100 : 0;
  const percentLabel = usagePercent(percent);
  const alertColor = percent >= 100 ? "text-destructive" : percent >= 80 ? "text-amber-700 dark:text-amber-400" : null;
  const remaining = quota ? t(used > quota ? "traffic.over" : "traffic.left", { amount: formatTraffic(Math.abs(quota - used)) }) : "";
  const label = t(monthly ? "traffic.title" : "traffic.total");
  const shortLabel = t(monthly ? "traffic.monthShort" : "traffic.totalShort");
  const switchLabel = t("traffic.switch", { mode: t(monthly ? "traffic.total" : "traffic.title") });
  const history = meter?.history;

  function toggle() {
    setPreferTotal(!preferTotal);
    try {
      localStorage.setItem(storageKey, preferTotal ? "monthly" : "total");
    } catch {
      // 禁用站点存储时仍可在当前页面切换。
    }
  }

  return (
    <div className="@container grid min-w-0 gap-2 text-xs tabular-nums">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 @max-[18rem]:gap-x-1.5 @max-[18rem]:text-[11px]">
        {canSwitch ? (
          <button type="button" onClick={toggle} title={switchLabel} aria-label={label + " · " + switchLabel}
            className="-my-1.5 inline-flex cursor-pointer items-center gap-1 rounded-sm py-1.5 text-muted-foreground hover:text-primary focus-visible:text-primary">
            <span className="@max-[18rem]:hidden">{label}</span>
            <span className="@min-[18rem]:hidden">{shortLabel}</span>
            <ArrowLeftRight className="size-3" />
          </button>
        ) : <span className="text-muted-foreground">{label}</span>}
        <span className="whitespace-nowrap">
          <strong className="text-[13px] font-semibold @max-[18rem]:text-xs">{amounts ? formatTraffic(used) : "—"}</strong>
          {quota != null && <span className="text-muted-foreground"> / {formatTraffic(quota)}</span>}
        </span>
        {quota != null && <span title={remaining} className={cn("ml-auto font-semibold", alertColor ?? "text-primary")}>{percentLabel}</span>}
      </div>
      {quota != null ? (
        <progress title={remaining} aria-label={label} aria-valuetext={percentLabel + " · " + remaining}
          max={quota} value={Math.min(used, quota)}
          className={cn(
            "h-[3px] w-full appearance-none overflow-hidden rounded-full bg-border/80 [&::-webkit-progress-bar]:bg-transparent",
            "[&::-webkit-progress-value]:bg-current [&::-moz-progress-bar]:bg-current",
            used > 0 && "[&::-webkit-progress-value]:min-w-0.5 [&::-moz-progress-bar]:min-w-0.5",
            alertColor ?? "text-primary/55",
          )} />
      ) : (
        <div title={t("traffic.split")} className="h-[3px] overflow-hidden rounded-full bg-border/80">
          {amounts && combined > 0 && (
            <svg className="block h-full w-full opacity-45" viewBox="0 0 100 1" preserveAspectRatio="none" aria-hidden="true">
              <rect width={uploadShare} height="1" className="fill-sky-500" />
              <rect x={uploadShare} width={100 - uploadShare} height="1" className="fill-emerald-500" />
            </svg>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] @max-[18rem]:gap-x-1.5 @max-[18rem]:text-[10px] @min-[18rem]:gap-x-4">
        <span className="inline-flex items-center gap-1">
          <ArrowUp className="size-3.5 text-sky-600 dark:text-sky-400" />
          <span className={detail ? "" : "sr-only"}>{t("agent.metrics.network.sent")}</span>
          {amounts ? formatTraffic(amounts.upload) : "—"}
        </span>
        <span className="inline-flex items-center gap-1">
          <ArrowDown className="size-3.5 text-emerald-600 dark:text-emerald-400" />
          <span className={detail ? "" : "sr-only"}>{t("agent.metrics.network.received")}</span>
          {amounts ? formatTraffic(amounts.download) : "—"}
        </span>
        {monthly ? (
          <time className="ml-auto text-muted-foreground" dateTime={monthly.end} title={t("traffic.reset", { date: monthly.end })}>
            {t("traffic.reset", { date: detail ? monthly.end : monthly.end.slice(5).replace("-", "/") })}
          </time>
        ) : (
          <span className="ml-auto text-muted-foreground" title={t("traffic.totalHint")}>{t("traffic.counters")}</span>
        )}
      </div>
      {detail && meter && <>
        <div className="flex flex-wrap justify-between gap-2 break-all text-muted-foreground">
          <span>{monthly ? [monthly.start, t("traffic." + monthly.mode), remaining || t("traffic.unlimited")].join(" · ") : t("traffic.totalHint")}</span>
          <span>{meter.plan.interfaces.join(", ") || t("traffic.all")}</span>
        </div>
        {!!history?.length && <details className="group/history mt-2">
          <summary className="flex w-fit cursor-pointer list-none items-center gap-1 text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
            {t("traffic.history")}<ChevronDown className="size-3.5 group-open/history:rotate-180" />
          </summary>
          <div className="mt-2 divide-y">
            {history.map(period => (
              <div key={period.start} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
                <span>{period.start} → {period.end}</span>
                <span className="text-muted-foreground">↑ {formatTraffic(period.upload)}　↓ {formatTraffic(period.download)}</span>
                <span>{t("traffic." + period.mode)} · {formatTraffic(period.used)}
                  {period.quota && " / " + formatTraffic(period.quota)}</span>
              </div>
            ))}
          </div>
        </details>}
      </>}
    </div>
  );
}
