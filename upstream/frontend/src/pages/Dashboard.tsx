import { locationOf, locationText } from "@/lib/location";
import ServerGlobe from "../components/ServerGlobe";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, Globe, RefreshCw, Server } from "lucide-react";
import { useTranslation } from "react-i18next";
import { getDashboardData } from "../api/dashboard";
import StatusSummaryCard from "../components/StatusSummaryCard";
import LoadingSpinner from "../components/LoadingSpinner";
import { Button, Card, Tabs, TabsList, TabsTrigger } from "../components/ui";

export default function Dashboard() {
  const { t, i18n } = useTranslation();
  const [data, setData] = useState<Awaited<ReturnType<typeof getDashboardData>>>();
  const [updatedAt, setUpdatedAt] = useState<Date>();
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setData(await getDashboardData());
      setUpdatedAt(new Date());
      setError(false);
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

  const websites = (data?.monitors ?? []).map(item => {
    const paused = item.active === 0;
    const good = !paused && item.status === "up";
    const bad = !paused && (item.status === "down" || item.status === "error");
    return {
      path: "/monitors/" + item.id, icon: Globe, name: item.name,
      context: item.url.split(/[?#]/)[0], timestamp: item.last_checked, good, bad,
      label: paused ? "sites.paused" : good ? "monitors.status.up" : bad ? "monitors.status.down" : "monitor.status.pending",
    };
  });
  const servers = (data?.agents ?? []).map(item => {
    const good = ["online", "active"].includes(item.status);
    const bad = ["offline", "inactive"].includes(item.status);
    return {
      path: "/agents/" + item.id, icon: Server, name: item.name,
      context: [item.group_name, locationText(locationOf(item), i18n.language) || item.hostname].filter(Boolean).join(" / "), timestamp: item.updated_at, good, bad,
      label: good ? "agent.status.online" : bad ? "agent.status.offline" : "agent.status.connecting",
    };
  });
  const resources = [...websites, ...servers].sort((a, b) => Number(b.bad) - Number(a.bad));
  const displayed = filter === "issues" ? resources.filter(item => item.bad) : resources;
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
      {!data && loading && <LoadingSpinner />}
      {data && (
        <div className="grid gap-5 lg:grid-cols-[minmax(395px,0.8fr)_1.2fr]">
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
            addLabel={t("agents.create")}
            total={data.agents.length}
            healthyLabel={t("agent.status.online")}
            healthy={servers.filter(item => item.good).length}
            failedLabel={t("agent.status.offline")}
            failed={servers.filter(item => item.bad).length}
          />
          <Card className="py-0 lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
              <h2 className="font-semibold">{t("dashboard.list")}</h2>
              <Tabs value={filter} onValueChange={setFilter}>
                <TabsList>
                  <TabsTrigger value="all">{t("dashboard.all")}</TabsTrigger>
                  <TabsTrigger value="issues">{t("dashboard.problem")} · {resources.filter(item => item.bad).length}</TabsTrigger>
                </TabsList>
              </Tabs>
            </div>
            <div className="divide-y">
              {displayed.map(({ path, icon: Icon, name, context, timestamp, good, bad, label }) => (
                <Link key={path} to={path} className="flex items-center gap-3 px-5 py-3 text-sm hover:bg-muted/60">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground"><Icon size={17} /></span>
                  <div className="grid min-w-0 flex-1 gap-1 md:grid-cols-[2fr_3fr] md:items-center md:gap-5">
                    <span className="truncate font-medium">{name}</span>
                    <span className="truncate text-xs text-muted-foreground md:text-sm" title={context}>{context || "—"}</span>
                  </div>
                  <span className={`flex items-center gap-2 text-xs font-medium sm:w-28 ${good ? "text-primary" : bad ? "text-destructive" : "text-muted-foreground"}`}>
                    <span className="size-2 rounded-full bg-current" />{t(label)}
                  </span>
                  <time className="hidden w-44 text-right text-xs text-muted-foreground lg:block">{timestamp ? new Date(timestamp).toLocaleString() : "—"}</time>
                  <ChevronRight size={16} className="text-muted-foreground" />
                </Link>
              ))}
              {!displayed.length && <p className="py-12 text-center text-sm text-muted-foreground">
                {t(filter === "issues" ? "dashboard.noIssue" : "dashboard.empty")}
              </p>}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
