import { ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { MonitorWithDailyStatsAndStatusHistory as Site } from "@/types/monitors";
import { cn } from "@/lib/utils";

import { siteState, splitMonitorName } from "@/lib/monitorGroups";

const colors = {
  up: "bg-primary/10 text-primary",
  down: "bg-destructive/10 text-destructive",
  pending: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  paused: "bg-muted text-muted-foreground",
};

interface SiteHealthRowProps {
  site: Site;
  dates: string[];
  onSelect: () => void;
}

export default function SiteHealthRow({ site, dates, onSelect }: SiteHealthRowProps) {
  const { t } = useTranslation();
  const state = siteState(site);
  const byDate = new Map(site.dailyStats.map(day => [day.date, day]));
  const days = dates.map(date => byDate.get(date));
  const checks = days.reduce((sum, day) => sum + (day?.total_checks ?? 0), 0);
  const up = days.reduce((sum, day) => sum + (day?.up_checks ?? 0), 0);
  const uptime = checks ? (up / checks * 100).toFixed(2) + "%" : "—";

  return (
    <button type="button" onClick={onSelect}
      className="group grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2.5 px-4 py-3.5 text-left text-sm transition-colors hover:bg-muted/60 sm:grid-cols-[minmax(0,1fr)_minmax(12rem,1.2fr)_6rem_1rem] sm:gap-x-5 sm:px-5">
      <span className="min-w-0">
        <span className="block truncate font-medium group-hover:text-primary" title={site.name}>{splitMonitorName(site.name).label}</span>
        <span className="mt-1 block truncate text-xs text-muted-foreground">
          {site.url.split(/[?#]/)[0].replace(/^https?:\/\//i, "")}
        </span>
      </span>
      <span className="col-span-2 row-start-2 flex min-w-0 items-center gap-3 sm:col-span-1 sm:col-start-2 sm:row-start-1"
        aria-label={t("sites.uptime") + ": " + uptime}>
        <span className="flex min-w-0 flex-1 gap-0.5">
          {days.map((day, index) => (
            <span key={dates[index]}
              title={dates[index] + " · " + (day?.total_checks ? day.availability.toFixed(2) + "%" : t("dashboard.noData"))}
              className={cn("h-4 flex-1 rounded-[2px] transition-transform hover:scale-y-125 sm:h-6",
                !day?.total_checks ? "bg-border" : day.down_checks === 0 ? "bg-primary/65"
                  : day.up_checks === 0 ? "bg-destructive" : "bg-amber-500")} />
          ))}
        </span>
        <span className="w-14 text-right text-xs font-medium tabular-nums" title={t("sites.uptime")}>{uptime}</span>
      </span>
      <span className="flex flex-col items-end gap-1">
        <span className={cn("rounded-md px-2 py-0.5 text-xs font-medium", colors[state])}>
          {t("monitorCard.status." + state)}
        </span>
        <span className="text-xs text-muted-foreground tabular-nums">
          {site.active && site.last_checked && site.response_time != null ? site.response_time + " ms" : "—"}
        </span>
      </span>
      <ChevronRight size={16} className="hidden text-muted-foreground group-hover:text-primary sm:block" />
    </button>
  );
}
