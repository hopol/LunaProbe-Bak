import GroupPicker from "@/components/GroupPicker";
import DeleteDialog from "@/components/DeleteDialog";
import { useAuth } from "@/providers/AuthProvider";
import ResourceFilters from "@/components/ResourceFilters";
import { ArrowDownWideNarrow, CalendarDays, CalendarPlus, ChevronDown, Ellipsis, SquareTerminal } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { billingClock, matchesRenewal, renewalSummary } from "@/lib/renewal";
import RenewalLine from "@/components/RenewalLine";
import RenewalOverview from "./RenewalOverview";
import ExtendDialog from "./ExtendDialog";
import { locationOf, locationText } from "../../lib/location";
import CountryFlag from "@/components/CountryFlag";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Box,
  Container,
  Flex,
  Heading,
  IconButton,
  Text,
} from "@radix-ui/themes";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  DragHandleDots2Icon,
  InfoCircledIcon,
  LayersIcon,
  LayoutIcon,
  Pencil1Icon,
  PlusIcon,
  ReloadIcon,
  TrashIcon,
  ViewGridIcon,
} from "@radix-ui/react-icons";
import { useTranslation } from "react-i18next";
import {
  Badge,
  DropdownMenuRadioGroup, DropdownMenuRadioItem,
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem,
  Button,
  Card,
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
  Tabs,
  TabsList,
  TabsTrigger,
} from "@/components/ui";
import { PagePending } from "@/components/PageOutlet";
import AgentStatusBar from "../../components/AgentStatusBar";
import { formatTraffic } from "../../../../shared/traffic";
import {
  deleteAgent,
  getAgentsWithMetrics,
  updateAgentLayout,
} from "../../api/agents";
import { AgentWithLatestMetrics } from "../../types";

function agentState(agent: AgentWithLatestMetrics) {
  if (agent.status === "active" || agent.status === "online") return "online";
  return agent.status === "connecting" ? "connecting" : "offline";
}

const statusColors = { online: "green", offline: "red", connecting: "yellow" } as const;

interface AgentGroup {
  name: string | null;
  agents: AgentWithLatestMetrics[];
}

const normalizeGroupName = (groupName?: string | null) =>
  groupName?.trim() || null;

const sortGroupAgents = (groupAgents: AgentWithLatestMetrics[]) =>
  [...groupAgents].sort(
    (left, right) => (left.sort_order ?? 0) - (right.sort_order ?? 0)
  );

export default function AgentsList() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t, i18n } = useTranslation();
  const [agents, setAgents] = useState<AgentWithLatestMetrics[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [selectedAgentId, setSelectedAgentId] = useState<number | null>(null);
  const [viewMode, setViewMode] = useState<"table" | "card">("card");
  const [sortMode, setSortMode] = useState(false);
  const [savingLayout, setSavingLayout] = useState(false);
  const [groupDialogOpen, setGroupDialogOpen] = useState(false);
  const [groupAgent, setGroupAgent] =
    useState<AgentWithLatestMetrics | null>(null);
  const [groupName, setGroupName] = useState("");

  const groupedAgents = useMemo<AgentGroup[]>(() => {
    const groups = new Map<string | null, AgentWithLatestMetrics[]>();

    agents.forEach((agent) => {
      const name = normalizeGroupName(agent.group_name);
      const current = groups.get(name) || [];
      current.push(agent);
      groups.set(name, current);
    });

    return Array.from(groups.entries())
      .map(([name, groupItems]) => ({
        name,
        agents: sortGroupAgents(groupItems),
      }))
      .sort((left, right) => {
        if (left.name === null) return 1;
        if (right.name === null) return -1;
        return left.name.localeCompare(right.name);
      });
  }, [agents]);

  const existingGroupNames = useMemo(
    () =>
      groupedAgents
        .map((group) => group.name)
        .filter((name): name is string => name !== null),
    [groupedAgents]
  );

  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [order, setOrder] = useState("default");
  const [extending, setExtending] = useState<AgentWithLatestMetrics | null>(null);
  const [params, setParams] = useSearchParams();
  const filterOptions = ["all", "soon", "expired", "auto", "unset"];
  const renewalFilter = filterOptions.find(value => params.get("renewal") === value) ?? "all";
  const hasRenewals = agents.some(agent => agent.renewal);
  const { today } = billingClock();
  const summary = useMemo(() => renewalSummary(agents, today), [agents, today]);
  const filtered = renewalFilter !== "all";
  const showRenewalOptions = hasRenewals || filtered;
  const sortLabel = t("filters." + order);
  const [collapsed, setCollapsed] = useState<Set<string | null>>(new Set());
  const [refreshing, setRefreshing] = useState(false);
  const search = query.trim().toLowerCase();

  function changeRenewalFilter(value: string) {
    const next = new URLSearchParams(params);
    if (value === "all") next.delete("renewal");
    else next.set("renewal", value);
    setParams(next, { replace: true });
    setCollapsed(new Set());
  }

  const matches = useMemo(() => {
    if (!search && renewalFilter === "all") return agents;
    return agents.filter(agent => {
      if (!matchesRenewal(agent.renewal, renewalFilter, today)) return false;
      if (!search) return true;
      const geo = locationOf(agent);
      return [
        agent.renewal?.provider,
        agent.name, agent.hostname, agent.group_name, agent.ip_addresses, agent.geo_auto?.ip,
        geo?.country, locationText(geo, i18n.language), agent.os, agent.metrics?.cpu_model,
      ].some(value => value?.toLowerCase().includes(search));
    });
  }, [agents, search, i18n.language, renewalFilter, today]);

  const filters = [
    { value: "all", label: t("dashboard.all") },
    { value: "online", label: t("agent.status.online"), dot: "bg-emerald-500" },
    { value: "offline", label: t("agent.status.offline"), dot: "bg-destructive" },
    { value: "connecting", label: t("agent.status.connecting"), dot: "bg-amber-500" },
  ].map(option => ({
    ...option,
    count: option.value === "all" ? matches.length : matches.filter(agent => agentState(agent) === option.value).length,
  })).filter(option => option.value !== "connecting" || option.count || status === option.value);

  const visibleGroups = useMemo(() => {
    // Manual moves always operate on the complete, saved order.
    if (sortMode) return groupedAgents;
    const included = new Set(matches.filter(agent => status === "all" || agentState(agent) === status));
    return groupedAgents.map(group => {
      const items = group.agents.filter(agent => included.has(agent));
      if (order === "dueAsc" || order === "dueDesc") {
        items.sort((a, b) => {
          const left = a.renewal?.due;
          const right = b.renewal?.due;
          if (!left || !right) return Number(!!right) - Number(!!left);
          return order === "dueAsc" ? left.localeCompare(right) : right.localeCompare(left);
        });
      }
      if (order === "name") items.sort((a, b) => a.name.localeCompare(b.name, i18n.language, { numeric: true }));
      if (order === "cpu" || order === "memory") {
        const metric = order === "cpu" ? "cpu_usage" : "memory_usage_rate";
        items.sort((a, b) => (b.metrics?.[metric] ?? -1) - (a.metrics?.[metric] ?? -1));
      }
      return { ...group, agents: items };
    }).filter(group => group.agents.length > 0);
  }, [matches, groupedAgents, status, order, sortMode, i18n.language]);

  function toggleGroup(name: string | null) {
    setCollapsed(previous => {
      const next = new Set(previous);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }

  const fetchAgents = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true);
    setRefreshing(true);
    setError(null);

    try {
      const response = await getAgentsWithMetrics();
      if (!response.success || !response.agents) {
        setError(response.message || t("agents.loadingList"));
        return;
      }

      setAgents(response.agents);
    } catch (fetchError) {
      console.error("获取客户端列表失败:", fetchError);
      setError(t("agents.loadingList"));
    } finally {
      if (showLoading) setLoading(false);
      setRefreshing(false);
    }
  }, [t]);

  useEffect(() => {
    void fetchAgents();
    const intervalId = window.setInterval(() => {
      if (!document.hidden) void fetchAgents(false);
    }, 60000);
    return () => window.clearInterval(intervalId);
  }, [fetchAgents]);

  const saveLayout = async (nextAgents: AgentWithLatestMetrics[]) => {
    const previousAgents = agents;
    setAgents(nextAgents);
    setSavingLayout(true);
    setActionError(null);

    try {
      const response = await updateAgentLayout(
        nextAgents.map((agent) => ({
          id: agent.id,
          group_name: normalizeGroupName(agent.group_name),
          sort_order: agent.sort_order ?? 0,
        }))
      );

      if (!response.success) throw new Error(response.message);
    } catch (layoutError) {
      console.error("保存服务器布局失败:", layoutError);
      setAgents(previousAgents);
      setActionError(t("agents.layout.saveFailed"));
    } finally {
      setSavingLayout(false);
    }
  };

  const moveAgent = (agent: AgentWithLatestMetrics, direction: -1 | 1) => {
    const currentGroupName = normalizeGroupName(agent.group_name);
    const groupItems = sortGroupAgents(
      agents.filter(
        (item) => normalizeGroupName(item.group_name) === currentGroupName
      )
    );
    const currentIndex = groupItems.findIndex((item) => item.id === agent.id);
    const targetIndex = currentIndex + direction;
    if (currentIndex < 0 || targetIndex < 0 || targetIndex >= groupItems.length) {
      return;
    }

    [groupItems[currentIndex], groupItems[targetIndex]] = [
      groupItems[targetIndex],
      groupItems[currentIndex],
    ];
    const orders = new Map(
      groupItems.map((item, index) => [item.id, index] as const)
    );
    const nextAgents = agents.map((item) =>
      orders.has(item.id) ? { ...item, sort_order: orders.get(item.id)! } : item
    );
    void saveLayout(nextAgents);
  };

  const openGroupDialog = (agent: AgentWithLatestMetrics) => {
    setGroupAgent(agent);
    setGroupName(agent.group_name || "");
    setGroupDialogOpen(true);
  };

  const saveAgentGroup = () => {
    if (!groupAgent) return;
    const nextGroupName = normalizeGroupName(groupName);
    const currentGroupName = normalizeGroupName(groupAgent.group_name);

    if (nextGroupName === currentGroupName) {
      setGroupDialogOpen(false);
      return;
    }

    const targetOrder = agents
      .filter((agent) => normalizeGroupName(agent.group_name) === nextGroupName)
      .reduce((maximum, agent) => Math.max(maximum, agent.sort_order ?? 0), -1);
    const nextAgents = agents.map((agent) =>
      agent.id === groupAgent.id
        ? {
            ...agent,
            group_name: nextGroupName,
            sort_order: targetOrder + 1,
          }
        : agent
    );

    setGroupDialogOpen(false);
    void saveLayout(nextAgents);
  };

  const handleDeleteConfirm = async () => {
    if (selectedAgentId === null) return;
    setLoading(true);

    try {
      const response = await deleteAgent(selectedAgentId);
      if (!response.success) {
        setError(response.message || t("common.error.delete"));
        return;
      }
      await fetchAgents(false);
    } catch (deleteError) {
      console.error("删除客户端错误:", deleteError);
      setError(t("common.error.delete"));
    } finally {
      setDeleteDialogOpen(false);
      setSelectedAgentId(null);
      setLoading(false);
    }
  };

  const renderActions = (
    agent: AgentWithLatestMetrics,
    index: number,
    groupLength: number,
    soft = false
  ) => (
    <Flex gap="1" align="center">
      {sortMode && (
        <>
          <IconButton
            variant={soft ? "soft" : "ghost"}
            size="1"
            disabled={savingLayout || index === 0}
            onClick={() => moveAgent(agent, -1)}
            title={t("agents.sort.moveUp")}
          >
            <ArrowUpIcon />
          </IconButton>
          <IconButton
            variant={soft ? "soft" : "ghost"}
            size="1"
            disabled={savingLayout || index === groupLength - 1}
            onClick={() => moveAgent(agent, 1)}
            title={t("agents.sort.moveDown")}
          >
            <ArrowDownIcon />
          </IconButton>
        </>
      )}
      {!sortMode && user?.role === "admin" && (
        <Button variant="ghost" size="icon" className="size-8 text-primary" title={t("ssh.title")}
          aria-label={t("ssh.title")} onClick={() => navigate("/agents/" + agent.id + "/ssh")}>
          <SquareTerminal />
        </Button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="size-8 text-muted-foreground" aria-label={t("nav.actions")}><Ellipsis /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => navigate(`/agents/${agent.id}`)}><InfoCircledIcon />{t("agent.details")}</DropdownMenuItem>
          {agent.renewal?.due && (
            <DropdownMenuItem onSelect={() => setExtending(agent)}><CalendarPlus />{t("renewal.extend")}</DropdownMenuItem>
          )}
          <DropdownMenuItem disabled={savingLayout} onSelect={() => openGroupDialog(agent)}><LayersIcon />{t("agents.group.assign")}</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => navigate(`/agents/edit/${agent.id}?from=list`)}><Pencil1Icon />{t("agent.edit")}</DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onSelect={() => {
            setSelectedAgentId(agent.id);
            setDeleteDialogOpen(true);
          }}><TrashIcon />{t("agent.delete")}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </Flex>
  );

  const renderCards = (group: AgentGroup) => (
    <div className="grid grid-cols-1 gap-4 min-[840px]:grid-cols-2 min-[1250px]:grid-cols-3">
      {group.agents.map((agent, index) => (
        <AgentStatusBar
          key={agent.id}
          latestMetric={agent.metrics}
          agent={agent}
          actions={renderActions(agent, index, group.agents.length)}
        />
      ))}
    </div>
  );

  const renderTable = (group: AgentGroup) => (
    <div className="surface overflow-hidden"><Table>
      <TableHeader>
        <TableRow>
          <TableCell>{t("agents.table.name")}</TableCell>
          <TableCell>{t("geo.location")}</TableCell>
          <TableCell>{t("agents.table.host")}</TableCell>
          <TableCell>{t("agents.table.ip")}</TableCell>
          <TableCell>{t("agents.table.status")}</TableCell>
          <TableCell>{t("traffic.title")}</TableCell>
          {hasRenewals && <TableCell>{t("renewal.due")}</TableCell>}
          <TableCell>{t("agents.table.os")}</TableCell>
          <TableCell>{t("agents.table.version")}</TableCell>
          <TableCell>{t("agents.table.actions")}</TableCell>
        </TableRow>
      </TableHeader>
      <TableBody>
        {group.agents.map((agent, index) => (
          <TableRow key={agent.id}>
            <TableCell><Link className="font-medium hover:text-primary" to={`/agents/${agent.id}`}>{agent.name}</Link></TableCell>
            <TableCell>
              <CountryFlag code={locationOf(agent)?.country} /> {locationText(locationOf(agent), i18n.language) || "—"}
            </TableCell>
            <TableCell>{agent.hostname || t("common.notFound")}</TableCell>
            <TableCell>{formatIpAddresses(agent.ip_addresses, t("common.notFound"))}</TableCell>
            <TableCell>
              <Badge color={statusColors[agentState(agent)]}>
                {t("agent.status." + agentState(agent))}
              </Badge>
            </TableCell>
            <TableCell className="whitespace-nowrap tabular-nums">
              {agent.traffic ? formatTraffic(agent.traffic.current.used) : "—"}
              {agent.traffic?.current.quota && " / " + formatTraffic(agent.traffic.current.quota)}
            </TableCell>
            {hasRenewals && <TableCell>{agent.renewal ? <RenewalLine info={agent.renewal} /> : "—"}</TableCell>}
            <TableCell>{agent.os || t("common.notFound")}</TableCell>
            <TableCell>{agent.version || t("common.notFound")}</TableCell>
            <TableCell>
              {renderActions(agent, index, group.agents.length, true)}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table></div>
  );

  if (loading) return <PagePending />;

  if (error) {
    return (
      <Box className="page-container detail-page">
        <Card><Flex p="4"><Text>{error}</Text></Flex></Card>
        <Button variant="secondary" onClick={() => void fetchAgents()}>
          {t("common.retry")}
        </Button>
      </Box>
    );
  }

  const sortMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="flex min-h-9 min-w-0 items-center gap-1.5 rounded-md px-1.5 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:text-primary aria-pressed:text-primary"
          aria-pressed={order !== "default"} aria-label={t("filters.order") + ": " + sortLabel} title={t("filters.order")}>
          <ArrowDownWideNarrow size={15} className="shrink-0" />
          <span className="hidden min-[360px]:inline min-[520px]:hidden">{t("filters.sortShort")}</span>
          <span className="hidden truncate min-[520px]:inline">{sortLabel}</span>
          <ChevronDown size={12} className="hidden shrink-0 min-[520px]:inline" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup value={order} onValueChange={setOrder} aria-label={t("filters.order")}>
          {["default", "name", "cpu", "memory", ...(hasRenewals ? ["dueAsc", "dueDesc"] : [])].map(value => (
            <DropdownMenuRadioItem key={value} value={value}>{t("filters." + value)}</DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const renewalToolbar = showRenewalOptions && (
    <div className="ml-auto flex w-full items-center justify-between gap-1.5 text-xs text-muted-foreground sm:w-auto sm:gap-2">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" aria-label={t("renewal.filter") + ": " + t("renewal." + renewalFilter)}
            aria-pressed={filtered}
            className="flex min-h-9 min-w-0 items-center gap-1.5 rounded-md px-1.5 transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:text-primary aria-pressed:text-primary">
            <CalendarDays size={15} className="shrink-0" />
            <span className="truncate">{t(filtered ? "renewal." + renewalFilter : "renewal.filter")}</span>
            <ChevronDown size={12} className="shrink-0" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuRadioGroup value={renewalFilter} onValueChange={changeRenewalFilter} aria-label={t("renewal.filter")}>
            {filterOptions.map(value => (
              <DropdownMenuRadioItem key={value} value={value}>{t("renewal." + value)}</DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      {summary.costs.size > 0 && <>
        <span className="h-3.5 w-px shrink-0 bg-border" />
        <RenewalOverview summary={summary} />
      </>}
      <span className="h-3.5 w-px shrink-0 bg-border" />
      {sortMenu}
    </div>
  );

  return (
    <Container size="4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 sm:mb-4">
        <Heading size={{ initial: "4", sm: "6" }}>{t("agents.pageTitle")}</Heading>
        <div className="ml-auto flex max-w-full flex-wrap items-center gap-0.5 sm:gap-2">
          <Tabs value={viewMode} onValueChange={value => setViewMode(value === "card" ? "card" : "table")}>
            <TabsList className="max-sm:gap-0 max-sm:p-0.5 max-sm:[&>button]:size-8 max-sm:[&>button]:px-0">
              <TabsTrigger value="card" title={t("agents.cardView")} aria-label={t("agents.cardView")}>
                <ViewGridIcon />
              </TabsTrigger>
              <TabsTrigger value="table" title={t("agents.tableView")} aria-label={t("agents.tableView")}>
                <LayoutIcon />
              </TabsTrigger>
            </TabsList>
          </Tabs>
          <Button variant={sortMode ? "default" : "ghost"} size={sortMode ? "sm" : "icon"} aria-pressed={sortMode}
            className={sortMode ? "max-sm:px-2" : "max-sm:size-8"}
            aria-label={t(sortMode ? "agents.sort.finish" : "agents.sort.enable")}
            title={t(sortMode ? "agents.sort.finish" : "agents.sort.enable")}
            onClick={() => setSortMode(!sortMode)} disabled={savingLayout || agents.length < 2}>
            <DragHandleDots2Icon />{sortMode && t("agents.sort.finish")}
          </Button>
          <Button className="max-sm:size-8" variant="ghost" size="icon" title={t("common.refresh")} aria-label={t("common.refresh")}
            onClick={() => void fetchAgents(false)} disabled={savingLayout || refreshing}>
            <ReloadIcon className={refreshing ? "animate-spin" : ""} />
          </Button>
          <Button className="ml-1 max-sm:size-8 max-sm:px-0" onClick={() => navigate("/agents/create")}
            aria-label={t("agents.create")} title={t("agents.create")}>
            <PlusIcon /><span className="hidden sm:inline">{t("agents.create")}</span>
          </Button>
        </div>
      </div>
      {!sortMode && agents.length > 0 && (
        <ResourceFilters options={filters} status={status} onStatusChange={value => {
          setStatus(value);
          setCollapsed(new Set());
        }} query={query} onQueryChange={value => {
          setQuery(value);
          setCollapsed(new Set());
        }} placeholder={t("filters.hosts")} toolbar={renewalToolbar}>
          {!showRenewalOptions && sortMenu}
        </ResourceFilters>
      )}

      {savingLayout && <Text size="2" color="gray" mt="3">{t("agents.layout.saving")}</Text>}
      {actionError && <Text size="2" color="red" mt="3">{actionError}</Text>}

      <Box my="3">
        {agents.length === 0 ? (
          <Card>
            <Flex direction="column" align="center" justify="center" p="6" gap="3">
              <Text>{t("agents.noAgents")}</Text>
              <Button onClick={() => navigate("/agents/create")}>
                <PlusIcon />
                {t("agents.create")}
              </Button>
            </Flex>
          </Card>
        ) : visibleGroups.length === 0 ? (
          <Card className="items-center gap-3 py-12 text-sm text-muted-foreground">
            {t("nav.none")}
            <Button variant="outline" size="sm" onClick={() => { setStatus("all"); setQuery(""); changeRenewalFilter("all"); }}>
              {t("filters.reset")}
            </Button>
          </Card>
        ) : (
          <div className="space-y-3">
            {visibleGroups.map(group => {
              const expanded = !collapsed.has(group.name);
              return (
                <section key={JSON.stringify(group.name)}>
                  <button type="button" aria-expanded={expanded} onClick={() => toggleGroup(group.name)}
                    className="flex w-full items-center gap-2 py-2.5 text-left font-semibold hover:text-primary">
                    <ChevronDown size={16} className={expanded ? "" : "-rotate-90"} />
                    <span className="truncate">{group.name || t("agents.group.ungrouped")}</span>
                    <Badge variant="secondary">{group.agents.length}</Badge>
                    <span className="h-px flex-1 bg-border" />
                  </button>
                  {expanded && (viewMode === "table" ? renderTable(group) : renderCards(group))}
                </section>
              );
            })}
          </div>
        )}
      </Box>

      {extending?.renewal?.due && (
        <ExtendDialog id={extending.id} name={extending.name} previous={extending.renewal.due}
          months={extending.renewal.months} onClose={refresh => {
            setExtending(null);
            if (refresh) void fetchAgents(false);
          }} />
      )}
      <Dialog open={groupDialogOpen} onOpenChange={setGroupDialogOpen}>
        <DialogContent className="grid-cols-1" aria-describedby={undefined}>
          <DialogTitle>{t("agents.group.dialogTitle")}</DialogTitle>
          <GroupPicker groups={existingGroupNames} value={groupName} onChange={setGroupName} />
          <div className="mt-2 flex flex-wrap justify-end gap-2">
            <DialogClose asChild>
              <Button variant="secondary">{t("common.cancel")}</Button>
            </DialogClose>
            <Button onClick={saveAgentGroup}>{t("agents.group.save")}</Button>
          </div>
        </DialogContent>
      </Dialog>

      <DeleteDialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        name={agents.find(agent => agent.id === selectedAgentId)?.name}
        description={t("agent.deleteConfirm")}
        onConfirm={handleDeleteConfirm}
      />
    </Container>
  );
}

function formatIpAddresses(ipAddresses: string | undefined, fallback: string) {
  if (!ipAddresses) return fallback;
  try {
    const parsed = JSON.parse(ipAddresses);
    return Array.isArray(parsed) && parsed.length > 0
      ? parsed.join(", ")
      : ipAddresses;
  } catch {
    return ipAddresses;
  }
}
