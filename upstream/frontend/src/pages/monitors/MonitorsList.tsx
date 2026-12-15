import { isAxiosError } from "axios";
import ResourceFilters from "@/components/ResourceFilters";
import SiteHealthRow from "@/components/SiteHealthRow";
import { groupSites, siteOrders, siteState, type SiteOrder, type SiteGroup } from "@/lib/monitorGroups";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem,
  DropdownMenuTrigger, DropdownMenuSeparator, DropdownMenuItem } from "@/components/ui";
import { ArrowDown, ArrowUp, ArrowDownWideNarrow, GripVertical } from "lucide-react";
import DeleteDialog from "@/components/DeleteDialog";
import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeft, ListTree, Pause, Pencil, Play, Plus, RotateCw, Trash2 } from "lucide-react";
import { Button, Card } from "@/components/ui";
import LoadingSpinner from "@/components/LoadingSpinner";
import {
  getAllMonitors, deleteMonitor, updateMonitor, getAllDailyStats, getMonitorChanges,
  getMonitorStatusHistoryById, saveMonitorOrder, type MonitorChange,
} from "@/api/monitors";
import type { MonitorWithDailyStatsAndStatusHistory as Site } from "@/types/monitors";
import MonitorCard from "@/components/MonitorCard";
import MonitorTree from "@/components/MonitorTree";

export default function MonitorsList() {
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const [monitors, setMonitors] = useState<Site[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [params, setParams] = useSearchParams();
  const selectedId = Number(params.get("site")) || 0;
  const [order, setOrder] = useState<SiteOrder>("default");
  const [sorting, setSorting] = useState(false);
  const [changes, setChanges] = useState<MonitorChange[]>([]);
  const request = useRef<symbol | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const selected = monitors.find(site => site.id === selectedId);

  const fetchData = useCallback(async () => {
    const current = Symbol();
    request.current = current;
    setRefreshing(true);
    try {
      const [sites, stats, events, history] = await Promise.all([
        getAllMonitors(), getAllDailyStats(),
        selectedId ? [] : getMonitorChanges(),
        selectedId ? getMonitorStatusHistoryById(selectedId) : null,
      ]);
      if (request.current !== current) return;
      if (!sites.success || !stats.success || history?.success === false) throw new Error();
      const byId = new Map<number, Site>();
      for (const site of sites.monitors || []) {
        byId.set(site.id, {
          ...site, dailyStats: [], history: site.id === selectedId ? history?.history || [] : [],
        });
      }
      for (const stat of stats.dailyStats || []) byId.get(stat.monitor_id)?.dailyStats.push(stat);
      setMonitors([...byId.values()]);
      setChanges(events);
      setError("");
    } catch (error) {
      if (request.current !== current) return;
      if (selectedId && isAxiosError(error) && error.response?.status === 404) {
        setParams({}, { replace: true });
      } else {
        setError(t("monitors.loadingError"));
      }
    } finally {
      if (request.current === current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [t, selectedId, setParams]);

  useEffect(() => {
    void fetchData();
    const interval = setInterval(() => {
      if (!document.hidden && !busy.current) void fetchData();
    }, 60000);
    return () => {
      request.current = null;
      clearInterval(interval);
    };
  }, [fetchData]);

  function select(id: number) {
    setSorting(false);
    setParams(id ? { site: String(id) } : {});
    setSidebarOpen(false);
  }

  async function changeSite(action: "delete" | "toggle") {
    if (!selected || busy.current) return;
    const selectionRequest = request.current;
    busy.current = true;
    setSaving(true);
    try {
      const response = action === "delete"
        ? await deleteMonitor(selected.id)
        : await updateMonitor(selected.id, { active: !selected.active });
      if (!response.success) {
        setError(response.message || t("dashboard.failed"));
        return;
      }
      if (action === "delete" && request.current === selectionRequest) setParams({}, { replace: true });
      else if (request.current === selectionRequest) await fetchData();
    } catch {
      setError(action === "delete" ? t("monitors.delete.failed") : t("dashboard.failed"));
    } finally {
      setDeleteOpen(false);
      busy.current = false;
      setSaving(false);
    }
  }

  const groups = useMemo(() => groupSites(monitors, sorting ? "default" : order, i18n.language),
    [monitors, sorting, order, i18n.language]);

  async function moveSite(group: SiteGroup, index: number, direction: -1 | 1) {
    const ids = groups.flatMap(item => item.sites.map(site => site.id));
    const from = ids.indexOf(group.sites[index].id);
    const to = from + direction;
    if (saving || !group.sites[index + direction]) return;
    [ids[from], ids[to]] = [ids[to], ids[from]];
    busy.current = true;
    setSaving(true);
    try {
      if (!await saveMonitorOrder(ids)) throw new Error();
      const positions = new Map(ids.map((id, position) => [id, position + 1]));
      setMonitors(previous => previous.map(site => ({ ...site, sort_order: positions.get(site.id) })));
      setError("");
    } catch {
      setError(t("agents.layout.saveFailed"));
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  if (loading) return <LoadingSpinner />;

  const search = query.trim().toLowerCase();
  const matches = monitors.filter(site =>
    site.name.toLowerCase().includes(search) || site.url.split(/[?#]/)[0].toLowerCase().includes(search)
  );
  const filters = [
    { value: "all", label: t("dashboard.all") },
    { value: "up", label: t("monitors.status.up"), dot: "bg-emerald-500" },
    { value: "down", label: t("monitors.status.down"), dot: "bg-destructive" },
    { value: "paused", label: t("sites.paused"), dot: "bg-slate-400" },
  ].map(option => ({
    ...option,
    count: option.value === "all" ? matches.length : matches.filter(site => siteState(site) === option.value).length,
  }));
  const visible = new Map(matches.filter(site => status === "all" || siteState(site) === status)
    .map(site => [site.id, site]));
  const visibleGroups = sorting ? groups : groups.map(group => ({
    ...group, sites: group.sites.filter(site => visible.has(site.id)),
  })).filter(group => group.sites.length);
  const activities = changes.filter(change => visible.has(change.monitor_id)).slice(0, 10);

  // Daily aggregates are written for the previous UTC day. Leave missing days blank.
  const now = Date.now();
  const dates = Array.from({ length: 30 }, (_, i) =>
    new Date(now - (30 - i) * 86400000).toISOString().slice(0, 10)
  );

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-2xl font-semibold">{t("monitors.pageTitle")}</h1>
        <Button variant="secondary" className="size-9 lg:hidden" aria-expanded={sidebarOpen}
          aria-label={t("sites.directory")} onClick={() => setSidebarOpen(!sidebarOpen)}>
          <ListTree />
        </Button>
        <Button variant="secondary" className="max-sm:size-9" aria-label={t("monitors.refresh")} onClick={fetchData} disabled={refreshing || saving}>
          <RotateCw className={refreshing ? "animate-spin" : ""} />
          <span className="hidden sm:inline">{t("monitors.refresh")}</span>
        </Button>
        <Button onClick={() => navigate("/monitors/create")} title={t("monitors.create")} aria-label={t("monitors.create")}>
          <Plus /><span className="hidden min-[390px]:inline">{t("monitors.create")}</span>
        </Button>
      </header>
      {error && <p role="alert" className="text-rose-500">{error}</p>}
      {!monitors.length ? (
        !error && <Card className="items-center py-16 text-muted-foreground">{t("monitors.notFound")}</Card>
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
          <Card className={`max-h-[55vh] overflow-auto p-3 lg:sticky lg:top-20 lg:block lg:max-h-[calc(100dvh-7rem)] ${sidebarOpen ? "" : "hidden"}`}>
            <MonitorTree groups={groups} selectedId={selected?.id || 0} onSelect={select} />
          </Card>
          {selected ? (
            <section className="min-w-0 space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="outline" size="icon" aria-label={t("sites.summary")} title={t("sites.summary")} onClick={() => select(0)}>
                  <ArrowLeft />
                </Button>
                <Button onClick={() => navigate("/monitors/" + selected.id)}>{t("monitors.viewDetails")}</Button>
                <Button variant="secondary" onClick={() => changeSite("toggle")} disabled={saving}>
                  {selected.active ? <Pause /> : <Play />}
                  {t(selected.active ? "monitors.pause" : "monitors.resume")}
                </Button>
                <Button variant="secondary" aria-label={t("monitors.edit")} title={t("monitors.edit")}
                  onClick={() => navigate("/monitors/edit/" + selected.id + "?from=list")}><Pencil /></Button>
                <Button variant="ghost" className="text-rose-500" aria-label={t("monitors.delete")}
                  title={t("monitors.delete")} onClick={() => setDeleteOpen(true)}><Trash2 /></Button>
              </div>
              <MonitorCard key={selected.id} monitor={selected} />
              <Card className="gap-3 px-5 text-sm">
                <a className="break-all text-primary hover:underline" href={/^https?:\/\//i.test(selected.url) ? selected.url : undefined}
                  target="_blank" rel="noreferrer">{selected.url}</a>
                <div className="flex flex-wrap gap-x-6 gap-y-2 text-muted-foreground">
                  <span>{t("monitors.table.responseTime")} · {selected.response_time ?? "—"} ms</span>
                  {selected.last_checked && <span>{t("sites.last")} · {new Date(selected.last_checked).toLocaleString(i18n.language)}</span>}
                </div>
              </Card>
            </section>
          ) : (
            <section className="min-w-0 space-y-5">
              {sorting ? (
                <div className="flex justify-end">
                  <Button onClick={() => setSorting(false)} disabled={saving}>
                    <GripVertical />{t("agents.sort.finish")}
                  </Button>
                </div>
              ) : (
                <ResourceFilters options={filters} status={status} onStatusChange={setStatus}
                  query={query} onQueryChange={setQuery} placeholder={t("filters.sites")}>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant={order === "default" ? "secondary" : "default"}
                        aria-label={t("filters.order") + ": " + t("filters." + order)} title={t("filters.order")}>
                        <ArrowDownWideNarrow />
                        <span className="hidden xl:inline">{t("filters." + order)}</span>
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuRadioGroup value={order} onValueChange={value => setOrder(value as SiteOrder)}>
                        {siteOrders.map(value => (
                          <DropdownMenuRadioItem key={value} value={value}>{t("filters." + value)}</DropdownMenuRadioItem>
                        ))}
                      </DropdownMenuRadioGroup>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem disabled={monitors.length < 2} onSelect={() => {
                        setOrder("default");
                        setSorting(true);
                      }}>
                        <GripVertical />{t("agents.sort.enable")}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </ResourceFilters>
              )}
              <Card className="divide-y overflow-hidden py-0">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-muted/40 px-4 py-3 text-xs text-muted-foreground sm:px-5">
                  <span>{t("sites.uptime")}</span>
                  <span className="tabular-nums">{dates[0]} — {dates[29]}</span>
                </div>
                {visibleGroups.map(group => (
                  <div key={group.path} className="divide-y">
                    {(group.path || groups.length > 1) && (
                      <h2 className="flex items-center gap-2 bg-muted/25 px-4 py-2 text-sm font-semibold sm:px-5">
                        <span className="truncate" title={group.path}>{group.path || t("agents.group.ungrouped")}</span>
                        <span className="text-xs font-normal text-muted-foreground">{group.sites.length}</span>
                      </h2>
                    )}
                    {group.sites.map((site, index) => (
                      <div key={site.id} className="flex items-center">
                        <SiteHealthRow site={site} dates={dates} onSelect={() => select(site.id)} />
                        {sorting && (
                          <div className="flex shrink-0 flex-col pr-2 xl:flex-row">
                            <Button size="icon" variant="ghost" disabled={saving || refreshing || index === 0}
                              aria-label={t("agents.sort.moveUp") + ": " + site.name} onClick={() => moveSite(group, index, -1)}>
                              <ArrowUp />
                            </Button>
                            <Button size="icon" variant="ghost" disabled={saving || refreshing || index === group.sites.length - 1}
                              aria-label={t("agents.sort.moveDown") + ": " + site.name} onClick={() => moveSite(group, index, 1)}>
                              <ArrowDown />
                            </Button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ))}
                {!visibleGroups.length && (
                  <div className="grid justify-items-center gap-3 py-10 text-sm text-muted-foreground">
                    {t("nav.none")}
                    <Button size="sm" variant="outline" onClick={() => { setQuery(""); setStatus("all"); }}>
                      {t("filters.reset")}
                    </Button>
                  </div>
                )}
              </Card>
              {!sorting && visible.size > 0 && <Card className="gap-3 px-5">
                <h2 className="font-semibold">{t("sites.activity")}</h2>
                {activities.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">{t("sites.stable")}</p>}
                {activities.map(item => (
                  <button key={item.monitor_id} onClick={() => select(item.monitor_id)}
                    className="flex flex-wrap items-center gap-3 text-sm hover:text-primary">
                    <span className="mr-auto truncate">{visible.get(item.monitor_id)?.name}</span>
                    <span>{t("monitors.status." + item.previous)} → {t("monitors.status." + item.status)}</span>
                    <time className="text-xs text-muted-foreground">{new Date(item.timestamp).toLocaleString(i18n.language)}</time>
                  </button>
                ))}
              </Card>}
            </section>
          )}
        </div>
      )}
      <DeleteDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        name={selected?.name}
        description={t("monitors.delete.confirm")}
        busy={saving}
        onConfirm={() => changeSite("delete")}
      />
    </div>
  );
}
