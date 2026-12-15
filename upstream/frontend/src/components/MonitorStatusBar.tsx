import { useTranslation } from "react-i18next";
import { Badge, Dialog, DialogContent, DialogTitle, DialogTrigger, Tooltip, TooltipContent, TooltipTrigger } from "./ui";
import type { DailyStats } from "../types/monitors";

interface MonitorStatusBarProps {
  dailyStats?: DailyStats[];
}

function responseTime(value: number | null | undefined) {
  return value == null ? "—" : `${Number(value.toFixed(2))} ms`;
}

export default function MonitorStatusBar({ dailyStats = [] }: MonitorStatusBarProps) {
  const { t, i18n } = useTranslation();
  return (
    <div className="flex w-full gap-0.5 sm:gap-1">
      {dailyStats.map(day => {
        const date = new Date(day.date).toLocaleDateString(i18n.language);
        const up = day.up_checks > day.down_checks;
        const status = t(up ? "monitor.status.normal" : "monitor.status.failure");
        const availability = day.availability.toFixed(2) + "%";
        const metrics = [
          [t("monitor.history.totalChecks"), day.total_checks],
          [t("monitor.history.upChecks"), day.up_checks],
          [t("monitor.history.downChecks"), day.down_checks],
          [t("monitor.history.avgResponseTime"), responseTime(day.avg_response_time)],
          [t("monitor.history.minResponseTime"), responseTime(day.min_response_time)],
          [t("monitor.history.maxResponseTime"), responseTime(day.max_response_time)],
        ];

        return (
          <Dialog key={day.date}>
            <Tooltip>
              <TooltipTrigger asChild>
                <DialogTrigger
                  aria-label={`${date} · ${status} · ${availability}`}
                  className={`h-12 min-w-0 flex-1 rounded-sm transition-colors ${
                    up ? "bg-primary/40 hover:bg-primary" : "bg-destructive/55 hover:bg-destructive"
                  }`}
                />
              </TooltipTrigger>
              <TooltipContent sideOffset={6}>
                {date} · {status} · {availability}
              </TooltipContent>
            </Tooltip>
            <DialogContent className="max-w-sm" aria-describedby={undefined}>
              <DialogTitle>
                {date}
                <Badge color={up ? "green" : "red"}>{status}</Badge>
              </DialogTitle>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted px-4 py-3">
                <span>{t("monitor.history.availability")}</span>
                <strong className={`text-xl ${up ? "text-primary" : "text-destructive"}`}>{availability}</strong>
              </div>
              <dl className="divide-y">
                {metrics.map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-3 py-2 last:pb-0">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="shrink-0 font-medium tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
            </DialogContent>
          </Dialog>
        );
      })}
    </div>
  );
}
