import StatusHeatmap from "../components/StatusHeatmap";
import { billingClock, matchesRenewal } from "@/lib/renewal";
import ServerGlobe from "../components/ServerGlobe";
import { useCallback, useEffect, useState } from "react";
import { Globe, RefreshCw, Server } from "lucide-react";
import { useTranslation } from "react-i18next";
import { getDashboardData } from "../api/dashboard";
import { getMonitorChanges, type MonitorChange } from "../api/monitors";
import StatusSummaryCard from "../components/StatusSummaryCard";
import { PagePending } from "@/components/PageOutlet";
import { Button } from "../components/ui";

export default function Dashboard() {
  const { t } = useTranslation();
  const [data, setData] = useState<Awaited<ReturnType<typeof getDashboardData>>>();
  const [updatedAt, setUpdatedAt] = useState<Date>();
  const [changes, setChanges] = useState<MonitorChange[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [snapshot, events] = await Promise.all([
        getDashboardData(true),
        getMonitorChanges().catch(() => null),
      ]);
      setData(snapshot);
      if (events) setChanges(events);
      setUpdatedAt(new Date());
      setError(!events || !snapshot.history);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let pending = false;
    const resume = () => {
      if (!document.hidden && pending) {
        pending = false;
        void refresh();
      }
    };
    void refresh();
    const interval = setInterval(() => {
      pending = true;
      resume();
    }, 180000);
    document.addEventListener("visibilitychange", resume);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [refresh]);

  if (!data && loading) return <PagePending />;

  const siteChanges = new Map(changes.map(change => [change.monitor_id, change]));
  const websites = (data?.monitors ?? []).map(item => {
    const paused = item.active === 0;
    const good = !paused && item.status === "up";
    const bad = !paused && (item.status === "down" || item.status === "error");
    const event = siteChanges.get(item.id);
    return {
      id: item.id, name: item.name, good, bad, paused,
      change: event && { time: event.timestamp, recovered: event.status === "up" },
      label: paused ? "sites.paused" : good ? "monitors.status.up" : bad ? "monitors.status.down" : "monitor.status.pending",
    };
  });
  const { today } = billingClock();
  const dueSoon = data?.agents.filter(host => matchesRenewal(host.renewal, "soon", today)).length;
  const servers = (data?.agents ?? []).map(item => {
    const good = ["online", "active"].includes(item.status);
    const bad = ["offline", "inactive"].includes(item.status);
    const time = item.status_changed_at;
    return {
      id: item.id, name: item.name, good, bad,
      change: time && Date.parse(time) >= (data?.history?.start ?? Date.now() - 86400000)
        ? { time, recovered: good } : undefined,
      label: good ? "agent.status.online" : bad ? "agent.status.offline" : "agent.status.connecting",
    };
  });
  return (
    <div className="mx-auto max-w-[1320px]">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{t("dashboard.summary")}</h1>
        <div className="flex items-center gap-3">
          {updatedAt && (
            <span className="text-sm text-muted-foreground">
              {t("dashboard.updated")} {updatedAt.toLocaleTimeString()}
            </span>
          )}
          <Button variant="outline" size="sm" disabled={loading} onClick={refresh}>
            <RefreshCw className={loading ? "animate-spin" : ""} />{t("dashboard.refresh")}
          </Button>
        </div>
      </div>
      {error && <p role="alert" className="mb-4 text-sm text-destructive">{t("dashboard.failed")}</p>}
      {data && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(395px,0.8fr)_1.2fr]">
          <StatusSummaryCard
            icon={Globe}
            title={t("navbar.apiMonitors")}
            path="/monitors"
            addLabel={t("monitors.addOne")}
            total={data.monitors.length}
            healthyLabel={t("monitors.status.up")}
            healthy={websites.filter(item => item.good).length}
            failedLabel={t("monitors.status.down")}
            failed={websites.filter(item => item.bad).length}
          />
          <ServerGlobe agents={data.agents} />
          <StatusSummaryCard
            icon={Server}
            title={t("navbar.agentMonitors")}
            path="/agents"
            dueSoon={dueSoon}
            addLabel={t("agents.create")}
            total={data.agents.length}
            healthyLabel={t("agent.status.online")}
            healthy={servers.filter(item => item.good).length}
            failedLabel={t("agent.status.offline")}
            failed={servers.filter(item => item.bad).length}
          />
          <div className="grid min-w-0 gap-5 min-[990px]:grid-cols-2 lg:col-span-2">
            <StatusHeatmap path="/monitors" items={websites} start={data.history?.start} history={data.history?.sites} />
            <StatusHeatmap path="/agents" items={servers} start={data.history?.start} history={data.history?.hosts} />
          </div>
        </div>
      )}
    </div>
  );
}
