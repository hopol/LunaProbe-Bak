import DeleteDialog from "@/components/DeleteDialog";
import { useState, useEffect, useCallback, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { Box, Flex, Heading, Text, Grid, Container } from "@radix-ui/themes";
import { Button, Card, Badge } from "@/components/ui";
import LoadingSpinner from "../../components/LoadingSpinner";
import {
  ArrowLeftIcon,
  Pencil1Icon,
  TrashIcon,
  ReloadIcon,
} from "@radix-ui/react-icons";
import { toast } from "sonner";
import {
  getMonitor,
  deleteMonitor,
  checkMonitor,
  getMonitorDailyStats,
} from "../../api/monitors";
import { MonitorWithDailyStatsAndStatusHistory } from "../../types/monitors";
import { useTranslation } from "react-i18next";
import ResponseTimeChart from "../../components/ResponseTimeChart";
import StatusBar from "../../components/MonitorStatusBar";

// 将范围状态码转换为可读形式（2 -> 2xx, 3 -> 3xx 等）
const formatStatusCode = (code: number | undefined): string => {
  if (code === undefined) return "200";

  // 对于1-5这些值，显示为1xx、2xx、3xx等
  if (code >= 1 && code <= 5) {
    return `${code}xx`;
  }
  // 其他正常显示数字
  return code.toString();
};

const MonitorDetail = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [monitor, setMonitor] =
    useState<MonitorWithDailyStatsAndStatusHistory | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { t } = useTranslation();

  const [checking, setChecking] = useState(false);
  const request = useRef<symbol | null>(null);
  const fetchMonitorData = useCallback(async () => {
    if (!id) return;
    const current = Symbol();
    request.current = current;
    try {
      const [result, stats] = await Promise.all([getMonitor(Number(id)), getMonitorDailyStats(Number(id))]);
      if (current !== request.current) return;
      if (!result.success || !result.monitor || !stats.success) throw new Error();
      setMonitor({
        ...result.monitor,
        history: result.monitor.history || [],
        dailyStats: stats.dailyStats || [],
      });
      setError(null);
    } catch {
      if (current === request.current) setError(t("common.error.fetch"));
    } finally {
      if (current === request.current) setLoading(false);
    }
  }, [id, t]);

  useEffect(() => {
    void fetchMonitorData();
    const interval = setInterval(() => {
      if (!document.hidden) void fetchMonitorData();
    }, 60000);
    return () => {
      request.current = null;
      clearInterval(interval);
    };
  }, [fetchMonitorData]);

  const handleCheck = async () => {
    if (!id || checking) return;
    setChecking(true);
    try {
      const response = await checkMonitor(Number(id));
      if (!response.success) throw new Error();
      toast.success(t("monitor.checkCompleted"));
      await fetchMonitorData();
    } catch {
      toast.error(t("monitor.checkFailed"));
    } finally {
      setChecking(false);
    }
  };

  // 删除监控
  const handleDelete = async () => {
    if (!id || deleting) return;
    setDeleting(true);
    try {
      const response = await deleteMonitor(parseInt(id));
      if (response.success) {
        toast.success(t("monitor.deleteSuccess"));
        navigate("/monitors");
      } else {
        toast.error(t("monitor.deleteFailed"));
      }
    } catch {
      toast.error(t("monitor.deleteFailed"));
    } finally {
      setDeleting(false);
    }
  };

  // 状态颜色映射
  const statusColors: { [key: string]: "green" | "red" | "gray" | "amber" | "yellow" | "blue" } = {
    up: "green",
    down: "red",
    pending: "gray",
    paused: "amber",
    retrying: "yellow",
    checking: "blue",
  };

  // 加载中显示
  if (loading) {
    return (
      <Box className="monitor-detail" p="4">
        <Flex justify="center" align="center" direction="column" gap="3" style={{ minHeight: "400px" }}>
          <LoadingSpinner />
          <Text color="gray">{t("common.loading")}</Text>
        </Flex>
      </Box>
    );
  }

  // 错误显示
  if (error || !monitor) {
    return (
      <Box className="monitor-detail" p="4">
        <Text style={{ color: "var(--red-9)" }}>
          {error || t("monitor.notExist")}
        </Text>
        <Button variant="secondary" onClick={() => navigate("/monitors")}>
          {t("monitor.returnToList")}
        </Button>
      </Box>
    );
  }

  return (
    <Container size="4">
      <Flex justify="between" align="start" direction={{ initial: "column", sm: "row" }} gap="4">
        <Flex align="center" gap="2">
          <Button variant="secondary" onClick={() => navigate("/monitors")}>
            <ArrowLeftIcon />
          </Button>
          <Heading className="break-all" size="6">{monitor.name}</Heading>
          <Badge color={statusColors[!monitor.active ? "paused" : monitor.is_retrying ? "retrying" : monitor.is_checking ? "checking" : monitor.status]}>
            {!monitor.active
              ? t("monitorCard.status.paused")
              : monitor.is_retrying
                ? t("monitorCard.status.retrying")
                : monitor.is_checking
                  ? t("monitorCard.status.checking")
                  : monitor.status === "up"
                    ? t("monitorCard.status.up")
                    : monitor.status === "down"
                      ? t("monitorCard.status.down")
                      : t("monitorCard.status.pending")}
          </Badge>
        </Flex>
        <Flex gap="2" wrap="wrap">
          <Button variant="secondary" onClick={handleCheck} disabled={checking || !!monitor.is_checking || !!monitor.is_retrying}>
            <ReloadIcon className={checking ? "animate-spin" : ""} />
            {t("monitor.manualCheck")}
          </Button>
          <Button
            onClick={() => navigate(`/monitors/edit/${id}`)}
          >
            <Pencil1Icon />
            {t("monitor.edit")}
          </Button>
          <DeleteDialog name={monitor.name} description={t("monitors.delete.confirm")} onConfirm={handleDelete}>
            <Button variant="destructive" disabled={deleting}>
              <TrashIcon />
              {deleting ? t("common.deleting") : t("monitor.delete")}
            </Button>
          </DeleteDialog>
        </Flex>
      </Flex>
      <Flex py="4" gap="4" direction="column" >
        <Card className="p-5">
          <Flex direction="column" gap="2">
            <Heading size="4">{t("monitor.detailInfo")}</Heading>
            <Grid columns="minmax(90px, 24%) minmax(0, 1fr)" gap="3" className="mt-3 text-sm break-all [&>*:nth-child(odd)]:text-muted-foreground">
              <Text>URL:</Text>
              <Text>
                <a
                  href={monitor.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:underline"
                >
                  {monitor.url}
                </a>
              </Text>
              <Text>{t("monitor.method")}:</Text>
              <Text>{monitor.method}</Text>
              <Text>{t("monitor.interval")}:</Text>
              <Text>
                {monitor.interval} {t("common.seconds")}
              </Text>
              <Text>{t("monitor.timeout")}:</Text>
              <Text>
                {monitor.timeout} {t("common.seconds")}
              </Text>
              <Text>{t("monitor.expectedStatus")}:</Text>
              <Text>{formatStatusCode(monitor.expected_status)}</Text>
              <Text>{t("monitor.createTime")}:</Text>
              <Text>{monitor.created_at}</Text>
              <Text>{t("monitor.headers")}:</Text>
              <Text style={{ overflowWrap: "break-word" }}>
                {typeof monitor.headers === "string"
                  ? monitor.headers
                  : JSON.stringify(monitor.headers)}
              </Text>
              <Text>{t("monitor.body")}:</Text>
              <Text style={{ overflowWrap: "break-word" }}>
                {monitor.body || "-"}
              </Text>
              <Text>{t("monitor.remark")}:</Text>
              <Text style={{ overflowWrap: "break-word" }}>
                {monitor.remark || "-"}
              </Text>
            </Grid>
          </Flex>
        </Card>
        {/* 添加响应时间图表 */}
        <Card className="p-5">
          <Flex direction="column" gap="2">
            <Heading size="4">{t("monitor.oneDayHistory")}</Heading>
            <Box>
              <ResponseTimeChart history={monitor.history || []} height={220} />
            </Box>
          </Flex>
        </Card>
        <Card className="p-5">
          <Flex direction="column" gap="2">
            <Heading size="4">{t("monitor.MonthsHistory")}</Heading>
            <Box>
              <StatusBar dailyStats={monitor.dailyStats || []} />
            </Box>
          </Flex>
        </Card>
      </Flex>
    </Container>
  );
};

export default MonitorDetail;
