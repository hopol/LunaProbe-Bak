import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ChevronDown, CircleAlert, Globe, Info, Pause, Server } from "lucide-react";
import type { HourlySeries } from "@/api/dashboard";
import { cn } from "@/lib/utils";
import { Card, Tooltip, TooltipContent, TooltipTrigger } from "./ui";

interface HeatmapItem {
  id: number;
  name: string;
  good: boolean;
  bad: boolean;
  paused?: boolean;
  label: string;
  change?: { time: string; recovered: boolean };
}

interface StatusHeatmapProps {
  path: "/monitors" | "/agents";
  items: HeatmapItem[];
  start?: number;
  history?: Record<number, HourlySeries>;
}

const emptyColor = "bg-[#ebeff4] dark:bg-[#182533]";
const scale = [
  "bg-[#d9e6f3] dark:bg-[#193756]",
  "bg-[#b4cde8] dark:bg-[#204a73]",
  "bg-[#88add5] dark:bg-[#285e92]",
  "bg-[#5c8cbe] dark:bg-[#3272ab]",
  "bg-[#376ca5] dark:bg-[#4085c2]",
];
const emptyHours = Array<null>(24).fill(null);
const limit = 8;

function cellColor(value: number | null) {
  if (value == null) return emptyColor;
  if (value < 0.5) return scale[0];
  if (value < 0.9) return scale[1];
  if (value < 0.99) return scale[2];
  return value < 1 ? scale[3] : scale[4];
}

function percent(value?: number | null) {
  if (value == null) return "—";
  if (value > 0.999 && value < 1) return ">99.9%";
  return Number((value * 100).toFixed(1)) + "%";
}

export default function StatusHeatmap({ path, items, start, history }: StatusHeatmapProps) {
  const { t, i18n } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const websites = path === "/monitors";
  const Icon = websites ? Globe : Server;
  const title = t(websites ? "dashboard.availability" : "dashboard.coverage");
  const time = new Intl.DateTimeFormat(i18n.language, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const hours = start ? Array.from({ length: 25 }, (_, i) => time.format(start + i * 3600000)) : [];
  const ordered = [...items].sort((a, b) => Number(b.bad) - Number(a.bad));
  const visible = expanded ? ordered : ordered.slice(0, limit);
  const changes = items.flatMap(item => item.change ? [{ ...item.change, id: item.id, name: item.name }] : [])
    .sort((a, b) => Date.parse(b.time) - Date.parse(a.time)).slice(0, 10);
  const columns = "grid grid-cols-[minmax(0,1fr)_3.5rem] items-center gap-x-2 gap-y-1 @sm:grid-cols-[minmax(0,1fr)_min(53%,261px)_3.5rem] @lg:gap-x-3";

  return (
    <Card className="@container min-w-0 gap-3 px-4 sm:px-5">
      <header className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold sm:text-base">
          <Icon size={17} className="shrink-0 text-primary" />{title}
          <Tooltip>
            <TooltipTrigger aria-label={title} className="text-muted-foreground hover:text-foreground">
              <Info size={14} />
            </TooltipTrigger>
            <TooltipContent>{t(websites ? "dashboard.checkHint" : "dashboard.reportHint")}</TooltipContent>
          </Tooltip>
        </h2>
        <span className="shrink-0 text-xs text-muted-foreground">{t("dashboard.day")}</span>
      </header>
      {items.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">{t(websites ? "monitors.noMonitors" : "agents.noAgents")}</p>
      ) : (
        <div>
          <div className={cn(columns, "mb-1 text-[10px] tabular-nums text-muted-foreground")}>
            <span className="flex max-w-[261px] justify-between @sm:col-start-2">
              {[0, 6, 12, 18, 24].map(index => <span key={index}>{hours[index]}</span>)}
            </span>
          </div>
          {visible.map(item => {
            const series = history?.[item.id];
            const status = t(item.label);
            return (
              <Link key={item.id} to={path + "/" + item.id}
                aria-label={[item.name, status, title, percent(series?.rate)].join(" · ")}
                className={cn(columns, "group -mx-1 rounded-md px-1 py-1.5 hover:bg-muted/60 @sm:py-0.5")}>
                <span title={item.name + " · " + status}
                  className={cn("flex min-w-0 items-center gap-2 text-xs", item.bad && "font-semibold text-destructive")}>
                  {item.bad ? <CircleAlert size={13} className="shrink-0" /> :
                    item.paused ? <Pause size={12} className="shrink-0 text-muted-foreground" /> :
                    <span className={cn("mx-[3px] size-1.5 shrink-0 rounded-full", item.good ? "bg-emerald-600 dark:bg-emerald-400/75" : "bg-amber-500")} />}
                  <span className="truncate group-hover:underline">{item.name}</span>
                </span>
                <span className="row-start-2 grid max-w-[261px] grid-cols-[repeat(24,minmax(0,8px))] justify-between gap-0.5 @sm:col-start-2 @sm:row-start-1">
                  {(series?.hours ?? emptyHours).map((value, index) => (
                    <span key={index} title={hours.length ? `${hours[index]} – ${hours[index + 1]} · ${value == null ? t("dashboard.noData") : percent(value)}` : undefined}
                      className={cn("aspect-square rounded-[1.5px] hover:ring-1 hover:ring-foreground/70", cellColor(value))} />
                  ))}
                </span>
                <span className="col-start-2 row-span-2 row-start-1 text-right text-xs tabular-nums text-muted-foreground @sm:col-start-3 @sm:row-span-1">
                  {percent(series?.rate)}
                </span>
              </Link>
            );
          })}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
            <div className="flex items-center gap-1">
              <span className={cn("size-2 rounded-[1.5px]", emptyColor)} />{t("dashboard.noData")}
              <span className="ml-2">0%</span>
              {scale.map(color => <span key={color} className={cn("size-2 rounded-[1.5px]", color)} />)}
              100%
            </div>
            {items.length > limit && (
              <button className="flex items-center gap-1 hover:text-primary" aria-expanded={expanded}
                onClick={() => setExpanded(!expanded)}>
                {expanded ? t("dashboard.fold") : t("dashboard.viewAll") + " · " + items.length}
                <ChevronDown size={14} className={expanded ? "rotate-180" : ""} />
              </button>
            )}
          </div>
        </div>
      )}
      <section className="mt-auto border-t pt-3 text-xs">
        <h3 className="mb-2 font-medium text-muted-foreground">{t("sites.activity")}</h3>
        {changes.length ? (
          <div className="max-h-32 overflow-y-auto">
            {changes.map(change => (
              <Link key={change.id} to={path + "/" + change.id}
                className="flex items-center gap-3 py-1.5 hover:text-primary">
                <span className="min-w-0 flex-1 truncate" title={change.name}>{change.name}</span>
                <span className={change.recovered ? "text-primary" : "text-destructive"}>
                  {change.recovered ? t("dashboard.recovered") : t(websites ? "monitors.status.down" : "agent.status.offline")}
                </span>
                <time dateTime={change.time} title={new Date(change.time).toLocaleString(i18n.language)}
                  className="tabular-nums text-muted-foreground">{time.format(new Date(change.time))}</time>
              </Link>
            ))}
          </div>
        ) : <span className="text-muted-foreground">{t("sites.stable")}</span>}
      </section>
    </Card>
  );
}
