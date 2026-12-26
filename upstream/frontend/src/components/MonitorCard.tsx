import { Box, Flex, Text, Tooltip } from "@radix-ui/themes";
import {
  CheckCircledIcon,
  CrossCircledIcon,
  QuestionMarkCircledIcon,
  ExclamationTriangleIcon,
} from "@radix-ui/react-icons";
import { Card, Badge } from "./ui";
import { MonitorWithDailyStatsAndStatusHistory } from "../types/monitors";
import { useTranslation } from "react-i18next";
import LoadingSpinner from "./LoadingSpinner";
import StatusBar from "./MonitorStatusBar";
import { lazy, Suspense } from "react";

const ResponseTimeChart = lazy(() => import("./ResponseTimeChart"));

interface MonitorCardProps {
  monitor: MonitorWithDailyStatsAndStatusHistory;
}

/**
 * 网站监控卡片组件
 * 用于显示单个网站监控服务的状态信息
 */
const MonitorCard = ({ monitor }: MonitorCardProps) => {
  const { t } = useTranslation();

  // 状态图标组件
  const StatusIcon = ({ status }: { status: string }) => {
    switch (status) {
      case "up":
        return (
          <CheckCircledIcon width="16" height="16" color="var(--green-9)" />
        );
      case "pending":
        return (
          <QuestionMarkCircledIcon
            width="16"
            height="16"
            color="var(--amber-9)"
          />
        );
      case "checking":
      case "retrying":
        return <LoadingSpinner size={18} />;
      case "down":
      default:
        return <CrossCircledIcon width="16" height="16" color="var(--red-9)" />;
    }
  };

  // 状态颜色映射
  const statusColors: Record<string, React.ComponentProps<typeof Badge>["color"]> = {
    up: "green",
    down: "red",
    pending: "amber",
    retrying: "yellow",
    checking: "blue",
    paused: "amber",
  };

  // 状态文本映射
  const statusText: { [key: string]: string } = {
    up: t("monitorCard.status.up"),
    down: t("monitorCard.status.down"),
    pending: t("monitorCard.status.pending"),
    retrying: t("monitorCard.status.retrying"),
    checking: t("monitorCard.status.checking") || "检查中",
    paused: t("monitorCard.status.paused") || "已暂停",
  };

  // 获取当前监控的状态（优先级：暂停 > 重试中 > 检查中 > 其他）
  const currentStatus = !monitor.active
    ? "paused"
    : monitor.is_retrying
      ? "retrying"
      : monitor.is_checking
        ? "checking"
        : monitor.status || "pending";

  // HTTP 状态码解释
  const httpStatusMessages: { [key: number]: string } = {
    400: "Bad Request",
    401: "Unauthorized",
    403: "Forbidden",
    404: "Not Found",
    405: "Method Not Allowed",
    408: "Request Timeout",
    429: "Too Many Requests",
    500: "Internal Server Error",
    501: "Not Implemented",
    502: "Bad Gateway",
    503: "Service Unavailable",
    504: "Gateway Timeout",
    520: "Unknown Error",
    521: "Web Server Is Down",
    522: "Connection Timed Out",
    523: "Origin Is Unreachable",
    524: "A Timeout Occurred",
  };

  // 生成简短的错误摘要
  const getErrorSummary = () => {
    if (currentStatus !== "down") return null;

    const parts: string[] = [];

    // 添加状态码和对应的解释
    if (monitor.last_status_code) {
      const statusMsg = httpStatusMessages[monitor.last_status_code];
      if (statusMsg) {
        parts.push(`${monitor.last_status_code} ${statusMsg}`);
      } else {
        parts.push(`${monitor.last_status_code}`);
      }
    }

    // 智能提取错误信息的关键部分
    if (monitor.last_error) {
      let shortError = monitor.last_error;

      // 如果是状态码不符合预期的错误，只提取", 预期: xxx"部分（注意前面有逗号）
      const expectedMatch = shortError.match(/,\s*预期:\s*(\d+|[1-5]xx)/i);
      if (expectedMatch && monitor.last_status_code) {
        shortError = `预期 ${expectedMatch[1]}`;
      } else {
        // 移除开头的"状态码不符合预期: xxx, "部分（如果有状态码显示的话）
        if (monitor.last_status_code) {
          shortError = shortError.replace(/^状态码不符合预期:\s*\d+,?\s*/i, "");
        }
        // 移除末尾的重试信息
        shortError = shortError.replace(/\s*\(重试\d+次后仍然失败\)\s*$/i, "");
        // 截取长度
        if (shortError.length > 40) {
          shortError = shortError.substring(0, 40) + "...";
        }
      }

      if (shortError) {
        parts.push(shortError);
      }
    }

    return parts.length > 0 ? parts.join(" - ") : null;
  };

  const errorSummary = getErrorSummary();

  return (
    <Card>
      <Flex justify="between" align="start" p="4" gap="2" direction="column">
        <Flex justify="between" align="center" style={{ width: "100%" }}>
          <Flex align="center" gap="2">
            <StatusIcon status={currentStatus} />
            <Text weight="medium">{monitor.name}</Text>
          </Flex>
          <Badge color={statusColors[currentStatus]}>
            {statusText[currentStatus]}
          </Badge>
        </Flex>

        {/* 故障信息摘要 */}
        {errorSummary && (
          <Tooltip content={monitor.last_error || ""}>
            <Flex
              align="center"
              gap="1"
              style={{
                width: "100%",
                padding: "6px 8px",
                backgroundColor: "var(--red-a3)",
                borderRadius: "4px",
                cursor: "pointer",
              }}
            >
              <ExclamationTriangleIcon
                width="14"
                height="14"
                color="var(--red-9)"
              />
              <Text size="1" style={{ color: "var(--red-11)" }}>
                {errorSummary}
              </Text>
            </Flex>
          </Tooltip>
        )}

        {/* 状态条显示 */}
        <Box pt="2" style={{ width: "100%" }}>
          <StatusBar dailyStats={monitor.dailyStats} />
        </Box>

        {/* 响应时间图表 */}
        <Box pt="2" style={{ width: "100%" }}>
          <Suspense fallback={<div className="h-[190px] rounded-lg bg-muted/40" />}>
            <ResponseTimeChart history={monitor.history} height={150} showTimeLabels />
          </Suspense>
        </Box>
      </Flex>
    </Card>
  );
};

export default MonitorCard;
