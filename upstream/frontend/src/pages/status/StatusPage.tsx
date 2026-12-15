import AppTheme from "../../components/AppTheme";
import { useState, useEffect } from "react";
import { Box, Flex, Heading, Text, Grid } from "@radix-ui/themes";
import { getStatusPageData } from "../../api/status";
import AgentCard from "../../components/AgentCard";
import MonitorCard from "../../components/MonitorCard";
import AgentStatusBar from "../../components/AgentStatusBar";
import LoadingSpinner from "../../components/LoadingSpinner";
import { useTranslation } from "react-i18next";
import {
  MonitorWithDailyStatsAndStatusHistory,
  MetricHistory,
  AgentWithLatestMetrics,
} from "../../types";
import { getAgentMetrics } from "../../api/agents";
import { useParams } from "react-router-dom";

const StatusPage = () => {
  const { t } = useTranslation();
  const { userId } = useParams<{ userId: string }>();
  const [data, setData] = useState<{
    monitors: MonitorWithDailyStatsAndStatusHistory[];
    agents: AgentWithLatestMetrics[];
  }>({
    monitors: [],
    agents: [],
  });
  const [loading, setLoading] = useState(false);
  const [pageTitle, setPageTitle] = useState<string>(t("statusPage.title"));
  const [pageDescription, setPageDescription] = useState<string>(
    t("statusPage.allOperational")
  );
  const [error, setError] = useState<string | null>(null);
  const [selectedAgent, setSelectedAgent] =
    useState<AgentWithLatestMetrics | null>(null);
  const [selectedAgentMetrics, setSelectedAgentMetrics] = useState<
    MetricHistory[] | null
  >(null);
  const [cardLoading, setCardLoading] = useState(false);

  useEffect(() => {
    if (!userId) return;
    let disposed = false;
    let pending = false;
    async function fetchData() {
      if (pending) return;
      pending = true;
      try {
        const response = await getStatusPageData(Number(userId));
        if (disposed) return;
        setPageTitle(response.title || t("statusPage.title"));
        setPageDescription(response.description || t("statusPage.allOperational"));
        setData({ monitors: response.monitors || [], agents: response.agents || [] });
        setError(null);
      } catch {
        if (!disposed) setError(t("statusPage.fetchError"));
      } finally {
        pending = false;
        if (!disposed) setLoading(false);
      }
    }
    setLoading(true);
    void fetchData();
    const interval = setInterval(() => {
      if (!document.hidden) void fetchData();
    }, 180000);
    return () => {
      disposed = true;
      clearInterval(interval);
    };
  }, [userId, t]);

  // 点击 agent 卡片时，获取完整指标
  const handleAgentClick = async (agent: AgentWithLatestMetrics) => {
    // 如果点击的是当前展开的 agent，则收起
    if (selectedAgent?.id === agent.id) {
      setSelectedAgent(null);
      setSelectedAgentMetrics(null);
      return;
    }

    setSelectedAgent(agent);
    setCardLoading(true);
    setSelectedAgentMetrics(null);
    const metricsRes = await getAgentMetrics(agent.id);
    setSelectedAgentMetrics(metricsRes.success ? metricsRes.agent || [] : []);
    setCardLoading(false);
  };

  // 错误显示
  if (error) {
    return (
      <AppTheme>
        <Box>
          <div className="page-container">
            <Flex justify="center" align="center">
              <Text size="3">{error}</Text>
            </Flex>
          </div>
        </Box>
      </AppTheme>
    );
  }

  if (loading) {
    return (
      <AppTheme>
        <Box>
          <div className="page-container">
            <Flex justify="center" align="center" direction="column" gap="3" style={{ minHeight: "400px" }}>
              <LoadingSpinner />
              <Text size="3" color="gray">{t("common.loading")}</Text>
            </Flex>
          </div>
        </Box>
      </AppTheme>
    );
  }

  return (
    <AppTheme>
      <Box>
        <div className="mx-auto max-w-7xl px-4 pb-12 sm:px-8">
          {/* 状态页标题区域 */}
          <Flex
            direction="column"
            align="center"
            justify="center"
            py="7"
            gap="5"
          >
            <img src="/logo.svg" alt="LunaProbe" width="56" height="56" />
            <Heading size={{initial:"6",sm:"8"}} align="center">
              {pageTitle}
            </Heading>
            <Text
              size="5"
              align="center"
              className="whitespace-pre-wrap text-muted-foreground"
            >
              {pageDescription}
            </Text>
          </Flex>

          {/* 主机监控状态 */}
          {data.agents.length > 0 && (
            <Box py="6">
              <Heading size="5" mb="4">
                {t("statusPage.agentStatus")}
              </Heading>
              <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
                {data.agents.map((agent) => (
                  <div key={agent.id}>
                    <div
                      className="cursor-pointer transition hover:scale-[1.01]"
                      onClick={() => handleAgentClick(agent)}
                    >
                      <AgentStatusBar
                        latestMetric={agent.metrics}
                        agent={agent as any}
                      />
                    </div>
                    {/* 展开的详情区域 */}
                    {selectedAgent?.id === agent.id && (
                      <div className="mt-4">
                        {cardLoading ? (
                          <div className="flex items-center justify-center h-40">
                            <LoadingSpinner />
                          </div>
                        ) : (
                          <AgentCard
                            agent={{
                              ...selectedAgent,
                              metrics: selectedAgentMetrics || [],
                            }}
                          />
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </Box>
          )}

          {/* API服务状态 */}
          {data.monitors.length > 0 && (
            <Box py="6">
              <Heading size="5" mb="4">
                {t("statusPage.apiServices")}
              </Heading>
              <Grid columns={{ initial: "1" }} gap="4">
                {data.monitors.map((monitor) => (
                  <MonitorCard monitor={monitor} key={monitor.id} />
                ))}
              </Grid>
            </Box>
          )}
        </div>
      </Box>
    </AppTheme>
  );
};

export default StatusPage;
