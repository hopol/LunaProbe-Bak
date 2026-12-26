import DeleteDialog from "@/components/DeleteDialog";
import { useAuth } from "@/providers/AuthProvider";
import { SquareTerminal } from "lucide-react";
import { useState, useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Box, Flex, Heading, Text, Grid, Container } from "@radix-ui/themes";

import { Button, Card, Badge } from "@/components/ui";
import { PagePending } from "@/components/PageOutlet";

import {
  ArrowLeftIcon,
  Pencil1Icon,
  TrashIcon,
  ReloadIcon,
} from "@radix-ui/react-icons";
import { getAgent, deleteAgent, getAgentMetrics } from "../../api/agents";
import { locationOf, locationText } from "@/lib/location";
import { Agent } from "../../types/agents";
import { useTranslation } from "react-i18next";
import AgentCard from "../../components/AgentCard";
import RenewalLine from "@/components/RenewalLine";
import { toast } from "sonner"; // Added

// 定义客户端状态颜色映射
const statusColors: Record<string, "red" | "green" | "yellow" | "gray"> = {
  active: "green",
  inactive: "red",
  connecting: "yellow",
  unknown: "gray",
};

const AgentDetail = () => {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const [agent, setAgent] = useState<Agent | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const { user } = useAuth();
  const { t, i18n } = useTranslation();

  const fetchAgentData = async (showLoading = true) => {
    if (showLoading) {
      setLoading(true);
    }
    setError(null);

    try {
      const [details, metrics] = await Promise.all([getAgent(Number(id)), getAgentMetrics(Number(id))]);
      if (details.agent) setAgent({ ...details.agent, metrics: metrics.agent || [] });
      else setError(t("agents.notFound"));
    } catch {
      setError(t("common.loadingError"));
    } finally {
      if (showLoading) setLoading(false);
    }
  };

  useEffect(() => {
    // 确保id是有效的数字
    if (id && !isNaN(Number(id))) {
      fetchAgentData();

      // 设置定时器，每分钟刷新一次数据
      const intervalId = setInterval(() => {
        fetchAgentData(false);
      }, 60000); // 60000ms = 1分钟

      // 组件卸载时清除定时器
      return () => clearInterval(intervalId);
    } else if (id) {
      // 如果id存在但不是有效数字
      console.error(`无效的客户端ID: ${id}`);
      setError(t("agents.notFoundId", { id }));
      setLoading(false);
    }
  }, [id, t]);

  const handleRefresh = () => {
    fetchAgentData();
  };

  const formatUptime = (agent: Agent) => {
    // 如果有最后活动时间，计算从创建到最后活动的时间差
    if (agent.updated_at) {
      const lastSeenDate = new Date(agent.updated_at);
      const createdDate = new Date(agent.created_at);
      const diffMs = lastSeenDate.getTime() - createdDate.getTime();

      // 转换为天、小时、分钟
      const diffSec = Math.floor(diffMs / 1000);
      const days = Math.floor(diffSec / 86400);
      const hours = Math.floor((diffSec % 86400) / 3600);
      const minutes = Math.floor((diffSec % 3600) / 60);

      let result = "";
      if (days > 0) result += `${days}天 `;
      if (hours > 0 || days > 0) result += `${hours}小时 `;
      result += `${minutes}分钟`;

      return result;
    }

    // 如果没有活动时间记录，显示0小时
    return "0小时";
  };

  // 使用agent.updated_at代替last_seen作为上次活动时间
  const formatDateTime = (dateTimeStr: string) => {
    if (!dateTimeStr) return t("common.notFound");
    const date = new Date(dateTimeStr);
    return date.toLocaleString();
  };

  const handleDelete = async () => {
    try {
      setDeleteLoading(true);

      const response = await deleteAgent(Number(id));

      if (response.success) {
        toast.success(t("agent.deleteSuccess"));
        navigate("/agents");
      } else {
        toast.error(response.message || t("agent.deleteError"));
      }
    } catch (error) {
      console.error("删除客户端失败:", error);
      toast.error(t("agent.deleteError"));
    } finally {
      setDeleteLoading(false);
    }
  };

  if (loading) return <PagePending />;

  if (error) {
    return (
      <Box>
        <Flex>
          <Card>
            <Flex direction="column" align="center" gap="4">
              <Heading size="6">{t("common.loadingError")}</Heading>
              <Text>{error}</Text>
              <Button onClick={() => navigate("/agents")}>
                {t("common.backToList")}
              </Button>
            </Flex>
          </Card>
        </Flex>
      </Box>
    );
  }

  if (!agent) {
    return (
      <Box>
        <Flex justify="center" align="center">
          <Card>
            <Flex direction="column" align="center" gap="4">
              <Heading size="6">{t("agents.notFound")}</Heading>
              <Text>{t("agents.notFoundId", { id })}</Text>
              <Button onClick={() => navigate("/agents")}>
                {t("common.backToList")}
              </Button>
            </Flex>
          </Card>
        </Flex>
      </Box>
    );
  }

  let addresses = String(agent.ip_addresses || "");
  try {
    const parsed = JSON.parse(addresses);
    if (Array.isArray(parsed)) addresses = parsed.join(", ");
  } catch {
    // Older agents may send a single address as plain text.
  }
  const details = [
    [t("geo.location"), locationText(locationOf(agent), i18n.language) || t("geo.unknown")],
    [t("geo.ip"), agent.geo_auto?.ip],
    [t("agent.ipAddress"), addresses],
    [t("agent.os"), agent.os],
    [t("agent.hostname"), agent.hostname],
    [t("agent.version"), agent.version],
    [t("agent.uptime"), formatUptime(agent)],
    [t("agent.lastUpdated"), formatDateTime(agent.updated_at)],
    [t("agent.remark"), agent.remark],
  ];

  return (
    <Container size="4">
      <Flex justify="between" align="start" direction={{ initial: "column", sm: "row" }} gap="4">
        <Flex align="center" gap="2">
          <Button variant="secondary" onClick={() => navigate("/agents")}>
            <ArrowLeftIcon />
          </Button>
          <Heading className="break-all" size="6">{agent.name}</Heading>
          <Badge color={statusColors[agent.status || "inactive"]}>
            {agent.status === "active"
              ? t("agent.status.online")
              : t("agent.status.offline")}
          </Badge>
        </Flex>
        <Flex gap="2" wrap="wrap">
          {user?.role === "admin" && (
            <Button variant="outline" onClick={() => navigate("/agents/" + agent.id + "/ssh")}>
              <SquareTerminal /> SSH
            </Button>
          )}
          <Button
            variant="secondary"
            onClick={handleRefresh}
            disabled={loading}
          >
            <ReloadIcon />
            {t("common.refresh")}
          </Button>
          <Button
            onClick={() => navigate(`/agents/edit/${id}`)}
          >
            <Pencil1Icon />
            {t("agent.edit")}
          </Button>
          <DeleteDialog name={agent.name} description={t("agent.deleteConfirm")} onConfirm={handleDelete}>
            <Button variant="destructive" disabled={deleteLoading}>
              <TrashIcon />
              {deleteLoading ? t("common.deleting") : t("agent.delete")}
            </Button>
          </DeleteDialog>
        </Flex>
      </Flex>
      <Box py="3">
        <Grid columns={{ initial: "1" }} gap="4">
          <Card className="p-5">
            <dl className="grid grid-cols-2 gap-x-5 gap-y-6 text-sm lg:grid-cols-3">
              {details.map(([label, value]) => (
                <div key={label} className="min-w-0">
                  <dt className="mb-1.5 text-xs text-muted-foreground">{label}</dt>
                  <dd className="break-words font-medium">{value || "—"}</dd>
                </div>
              ))}
            </dl>
            {agent.renewal && (
              <div className="mt-5 grid min-w-0 gap-2 border-t pt-4">
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span>{t("renewal.info")}</span>
                  {agent.renewal.provider && <span className="break-all font-medium text-foreground">{agent.renewal.provider}</span>}
                  <span className="ml-auto">{t(agent.renewal.auto ? "renewal.auto" : "renewal.manual")}</span>
                </div>
                <RenewalLine info={agent.renewal} />
              </div>
            )}
          </Card>
          <Card className="p-5">
            <Flex direction="column" gap="2">
              <Heading size="3">{t("agent.metrics")}</Heading>
              <AgentCard
                agent={agent}
                showIpAddress={false}
                showHostname={false}
                showLastUpdated={false}
              ></AgentCard>
            </Flex>
          </Card>
        </Grid>
      </Box>
    </Container>
  );
};

export default AgentDetail;
