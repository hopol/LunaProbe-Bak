import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Line } from "react-chartjs-2";
import {
  Chart as ChartJS, Filler, LinearScale, PointElement, LineElement, Tooltip, TimeScale,
  type ChartOptions, type ChartData,
} from "chart.js";
import "chartjs-adapter-moment";
import { useTheme } from "@/providers/ThemeProvider";
import type { MonitorStatusHistory } from "../types/monitors";

ChartJS.register(LinearScale, PointElement, LineElement, Filler, Tooltip, TimeScale);

interface ResponseTimeChartProps {
  history?: MonitorStatusHistory[];
  height?: number;
  showTimeLabels?: boolean;
}

interface Sample {
  x: number;
  y: number;
  failed: boolean;
  missing: boolean;
}

export default function ResponseTimeChart({
  history = [], height = 200, showTimeLabels = true,
}: ResponseTimeChartProps) {
  const { t, i18n } = useTranslation();
  const { appearance } = useTheme();
  const [hours, setHours] = useState(24);
  const dark = appearance === "dark";
  const accent = dark ? "#4cf4ce" : "#007970";
  const error = dark ? "#ff8090" : "#c8384b";
  const muted = dark ? "#9bafc7" : "#627389";

  const samples = useMemo(() => {
    const now = Date.now();
    const start = now - hours * 3600000;
    const points: Sample[] = [];
    for (const item of history) {
      const x = Date.parse(item.timestamp ?? "");
      if (!Number.isFinite(x) || x < start || x > now) continue;
      const failed = item.status === "down";
      const duration = item.response_time;
      const missing = duration == null || duration < 0 || !Number.isFinite(duration);
      if (missing && !failed) continue;
      // A timeout without a duration is a failure marker, not a fast response.
      points.push({ x, y: missing ? 0 : duration, failed, missing });
    }
    return points.sort((a, b) => a.x - b.x);
  }, [history, hours]);

  const stats = useMemo(() => {
    const times = samples.filter(point => !point.failed).map(point => point.y).sort((a, b) => a - b);
    if (!times.length) return null;
    return {
      average: Math.round(times.reduce((sum, value) => sum + value, 0) / times.length),
      p95: times[Math.ceil(times.length * 0.95) - 1],
      peak: times[times.length - 1],
    };
  }, [samples]);

  const data = useMemo<ChartData<"line", Sample[]>>(() => ({
    datasets: [{
      data: samples,
      borderColor: accent,
      borderWidth: 1.8,
      cubicInterpolationMode: "monotone",
      fill: "origin",
      backgroundColor: ({ chart }) => {
        const gradient = chart.ctx.createLinearGradient(0, 0, 0, chart.height);
        gradient.addColorStop(0, accent + "40");
        gradient.addColorStop(1, accent + "00");
        return gradient;
      },
      pointRadius: samples.map(point => point.failed || samples.length === 1 ? 3 : 0),
      pointBackgroundColor: samples.map(point => point.failed ? error : accent),
      pointBorderWidth: 0,
      pointHoverRadius: 4,
      pointHoverBorderColor: dark ? "#fff" : "#0b1723",
      pointHoverBorderWidth: 1.5,
    }],
  }), [samples, accent, error, dark]);

  const options = useMemo<ChartOptions<"line">>(() => ({
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    interaction: { mode: "nearest", intersect: false, axis: "x" },
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: "#0b1723f5",
        borderWidth: 1,
        borderColor: "#384d65",
        padding: 12,
        cornerRadius: 10,
        displayColors: false,
        callbacks: {
          title: items => new Date(items[0].parsed.x).toLocaleString(i18n.language),
          label: context => {
            const point = context.raw as Sample;
            const status = t(point.failed ? "monitor.status.failure" : "monitor.status.normal");
            return point.missing ? status : status + " · " + point.y + " ms";
          },
        },
      },
    },
    scales: {
      x: {
        type: "time",
        display: showTimeLabels,
        time: { displayFormats: { minute: "HH:mm", hour: "HH:mm" } },
        border: { display: false },
        grid: { display: false },
        ticks: { color: muted, maxRotation: 0, maxTicksLimit: 8, autoSkipPadding: 16, font: { size: 10 } },
      },
      y: {
        beginAtZero: true,
        border: { display: false, dash: [3, 5] },
        grid: { color: dark ? "#21394b" : "#dfe6ee" },
        ticks: { color: muted, maxTicksLimit: 5, font: { size: 10 }, callback: value => value + " ms" },
      },
    },
  }), [showTimeLabels, dark, muted, i18n.language, t]);

  return (
    <div className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{t("monitor.history.responseTime")}</h3>
        <div className="flex gap-1 rounded-lg bg-muted p-1">
          {[1, 6, 24].map(range => (
            <button key={range} type="button" aria-pressed={hours === range} onClick={() => setHours(range)}
              className="rounded-md px-2 py-1 text-xs text-muted-foreground hover:text-foreground aria-pressed:bg-card aria-pressed:text-primary aria-pressed:shadow-sm">
              {range}h
            </button>
          ))}
        </div>
      </div>
      <div className="relative" style={{ height }}>
        {samples.length ? (
          <Line data={data} options={options} aria-label={t("monitor.history.responseTime")} />
        ) : (
          <p className="grid h-full place-items-center rounded-xl bg-muted/40 text-sm text-muted-foreground">
            {t("monitor.noResponseTimeData")}
          </p>
        )}
      </div>
      {stats && (
        <dl className="grid grid-cols-3 gap-2 border-t pt-3">
          {[[t("sites.mean"), stats.average], ["P95", stats.p95], [t("sites.peak"), stats.peak]].map(([label, value]) => (
            <div key={label} className="flex flex-wrap items-baseline gap-x-2">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="text-sm font-semibold tabular-nums">{value} <span className="text-xs font-normal text-muted-foreground">ms</span></dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
