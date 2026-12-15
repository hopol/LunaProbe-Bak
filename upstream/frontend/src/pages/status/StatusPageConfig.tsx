import { useState, useEffect } from "react";
import {
  Box,
  Flex,
  Heading,
  Text,
  TextField,
  Container,
} from "@radix-ui/themes";
import {
  Card,
  Button,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  Checkbox,
} from "@/components/ui";
import LoadingSpinner from "../../components/LoadingSpinner";
import { EyeOpenIcon, CopyIcon, CheckIcon } from "@radix-ui/react-icons";
import { toast } from "sonner";
import { getStatusPageConfig, saveStatusPageConfig } from "../../api/status";
import { StatusPageConfig as StatusConfig } from "../../types/status";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../providers/AuthProvider";

// 监控项带选择状态
interface MonitorWithSelection {
  id: number;
  name: string;
  selected: boolean;
}

// 客户端带选择状态
interface AgentWithSelection {
  id: number;
  name: string;
  selected: boolean;
}

// 状态页配置带详细信息
interface StatusConfigWithDetails {
  title: string;
  description: string;
  logoUrl: string;
  customCss: string;
  publicUrl: string;
  monitors: MonitorWithSelection[];
  agents: AgentWithSelection[];
}

const StatusPageConfig = () => {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const { t } = useTranslation();

  // 初始化配置对象
  const [config, setConfig] = useState<StatusConfigWithDetails>({
    title: t("statusPage.title"),
    description: t("statusPage.allOperational"),
    logoUrl: "",
    customCss: "",
    publicUrl: "",
    monitors: [],
    agents: [],
  });

  useEffect(() => {
    if (user) {
      setConfig(prev => ({
        ...prev,
        publicUrl: `${window.location.origin}/status/public/${user.id}`
      }));
    }
  }, [user]);

  // 从API获取数据
  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    // 获取状态页配置
    setLoading(true);
    console.log(t("statusPageConfig.fetchingConfig"));
    const configResponse = await getStatusPageConfig();
    console.log(
      "==== 状态页配置API响应 ====",
      JSON.stringify(configResponse, null, 2)
    );

    // 如果获取到有效的配置数据，直接使用
    if (configResponse) {
      setConfig((prev) => ({
        ...prev,
        title: configResponse?.title || t("statusPage.title"),
        description:
          configResponse?.description || t("statusPage.allOperational"),
        logoUrl: configResponse?.logoUrl || "",
        customCss: configResponse?.customCss || "",
        monitors: configResponse.monitors || [],
        agents: configResponse.agents || [],
      }));
    }
    setLoading(false);
  };

  // 处理表单字段变化
  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    const { name, value } = e.target;
    setConfig((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  // 处理监控选择变化
  const handleMonitorChange = (id: number, checked: boolean) => {
    setConfig((prev) => ({
      ...prev,
      monitors: prev.monitors.map((monitor) =>
        monitor.id === id ? { ...monitor, selected: checked } : monitor
      ),
    }));
  };

  // 处理主机监控选择变化
  const handleAgentChange = (id: number, checked: boolean) => {
    // 确保id是有效的数字
    if (isNaN(id) || id <= 0) {
      console.error(t("statusPageConfig.invalidAgentId"), id);
      return;
    }

    setConfig((prev) => ({
      ...prev,
      agents: prev.agents.map((agent) =>
        agent.id === id ? { ...agent, selected: checked } : agent
      ),
    }));
  };

  // 复制公共URL
  const handleCopyUrl = () => {
    navigator.clipboard.writeText(config.publicUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // 保存配置
  const handleSave = async () => {
    setSaving(true);
    // 构建要保存的配置对象
    const configToSave: StatusConfig = {
      title: config.title,
      description: config.description,
      logoUrl: config.logoUrl,
      customCss: config.customCss,
      monitors: config.monitors
        .filter((m: MonitorWithSelection) => m.selected)
        .map((m: MonitorWithSelection) => m.id),
      agents: config.agents
        .filter((a: AgentWithSelection) => a.selected)
        .map((a: AgentWithSelection) => a.id),
    };

    const response = await saveStatusPageConfig(configToSave);

    if (response) {
      toast.success(t("statusPageConfig.configSaved"));
    } else {
      toast.error(t("statusPageConfig.saveError"));
    }
    setSaving(false);
  };

  // 预览状态页
  const handlePreview = () => {
    // 在新标签页中打开状态页
    if (user) {
      window.open(`/status/public/${user.id}`, "_blank");
    }
  };

  if (loading) {
    return (
      <Box>
        <div className="page-container detail-page">
          <Flex justify="center" align="center" style={{ minHeight: "50vh" }} direction="column" gap="3">
            <LoadingSpinner />
            <Text size="3" color="gray">{t("common.loading")}</Text>
          </Flex>
        </div>
      </Box>
    );
  }

  return (
    <Container>
      <Box>
        <Flex justify="between" align="center" wrap="wrap" gap="3">
          <Flex align="center">
            <Heading size="6">
              {t("statusPageConfig.title")}
            </Heading>
          </Flex>
          <Flex align="center" wrap="wrap" gap="2">
            <Button
              variant="outline"
              onClick={handlePreview}
            >
              <EyeOpenIcon width="8" height="8" />
              <Text size="2">{t("statusPageConfig.preview")}</Text>
            </Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving ? (
                <>
                  <LoadingSpinner size={18} />
                  <Text size="2">{t("common.savingChanges")}</Text>
                </>
              ) : (
                <>
                  <CheckIcon width="8" height="8" />
                  <Text size="2">{t("statusPageConfig.save")}</Text>
                </>
              )}
            </Button>
          </Flex>
        </Flex>
      </Box>
      <Card className="mt-4">
        <Tabs defaultValue="general">
          <TabsList className="overflow-auto">
            <TabsTrigger value="general">
              {t("statusPageConfig.general")}
            </TabsTrigger>
            <TabsTrigger value="services">
              {t("statusPageConfig.services")}
            </TabsTrigger>
            <TabsTrigger value="agents">
              {t("statusPageConfig.agents")}
            </TabsTrigger>
          </TabsList>

          <Box pt="2" px="2">
            <TabsContent value="general">
              <Flex direction="column" gap="4">
                <Box>
                  <Text as="label" className="mb-1.5 block text-sm font-medium">
                    {t("statusPageConfig.pageTitle")}
                  </Text>
                  <TextField.Input
                    name="title"
                    value={config.title}
                    onChange={handleChange}
                    placeholder={t("statusPageConfig.pageTitlePlaceholder")}
                  />
                </Box>

                <Box>
                  <Text as="label" className="mb-1.5 block text-sm font-medium">
                    {t("statusPageConfig.pageDescription")}
                  </Text>
                  <Textarea
                    name="description"
                    value={config.description}
                    onChange={handleChange}
                    placeholder={t(
                      "statusPageConfig.pageDescriptionPlaceholder"
                    )}
                  />
                </Box>

                <Box>
                  <Text as="label" className="mb-1.5 block text-sm font-medium">
                    {t("statusPageConfig.publicUrl")}
                  </Text>
                  <Flex gap="2">
                    <Box className="min-w-0 flex-1 relative">
                      <TextField.Input
                        value={config.publicUrl}
                        readOnly
                        className="w-full overflow-hidden text-ellipsis whitespace-nowrap pr-4"
                      />
                    </Box>
                    <Button variant="secondary" onClick={handleCopyUrl}>
                      {copied ? (
                        <>
                          <CheckIcon width="16" height="16" />
                          <Text>{t("common.copied")}</Text>
                        </>
                      ) : (
                        <>
                          <CopyIcon width="16" height="16" />
                          <Text>{t("common.copy")}</Text>
                        </>
                      )}
                    </Button>
                  </Flex>
                  <Text className="text-xs text-muted-foreground">
                    {t("statusPageConfig.publicUrlHelp")}
                  </Text>
                </Box>

                <Box className="mt-1">
                  <Text size="2" color="gray">
                    {t("statusPageConfig.selectionNote")}
                  </Text>
                </Box>
              </Flex>
            </TabsContent>

            <TabsContent value="services">
              <Flex direction="column">
                <Text>{t("statusPageConfig.selectServicesPrompt")}</Text>

                {config.monitors.length === 0 ? (
                  <Text>{t("monitors.noMonitors")}</Text>
                ) : (
                  <Box>
                    {config.monitors.map((monitor) => {
                      console.log(
                        `【${t("statusPageConfig.serviceRendering")}】${monitor.name
                        }(${monitor.id}), ${t(
                          "statusPageConfig.selectedStatus"
                        )}: ${monitor.selected}`
                      );
                      return (
                        <Flex
                          key={monitor.id}
                          className="items-center justify-between p-2 hover:bg-gray-50 rounded-md"
                        >
                          <Text>{monitor.name}</Text>
                          <Checkbox
                            id={`monitor-${monitor.id}`}
                            className="ml-auto"
                            checked={monitor.selected}
                            onCheckedChange={(checked) => {
                              const newCheckedState = !!checked;
                              console.log(
                                `${t(
                                  "statusPageConfig.monitorStatusChange"
                                )}: ${monitor.name}(${monitor.id}), ${t(
                                  "statusPageConfig.from"
                                )} ${monitor.selected} ${t(
                                  "statusPageConfig.to"
                                )} ${newCheckedState}`
                              );
                              handleMonitorChange(monitor.id, newCheckedState);
                            }}
                          />
                        </Flex>
                      );
                    })}
                  </Box>
                )}
              </Flex>
            </TabsContent>

            <TabsContent value="agents">
              <Flex direction="column">
                <Text>{t("statusPageConfig.selectAgentsPrompt")}</Text>

                {config.agents.length === 0 ? (
                  <Text color="gray">{t("agents.noAgents")}</Text>
                ) : (
                  <Box>
                    {config.agents.map((agent) => {
                      console.log(
                        `【${t("statusPageConfig.agentRendering")}】${agent.name
                        }(${agent.id}), ${t(
                          "statusPageConfig.selectedStatus"
                        )}: ${agent.selected}`
                      );
                      return (
                        <Flex
                          key={agent.id}
                          className="items-center justify-between p-2 hover:bg-gray-50 rounded-md"
                        >
                          <Text size="3">{agent.name}</Text>
                          <Checkbox
                            id={`agent-${agent.id}`}
                            checked={agent.selected}
                            className="ml-auto"
                            onCheckedChange={(checked) => {
                              const newCheckedState = !!checked;
                              console.log(
                                `${t("statusPageConfig.agentStatusChange")}: ${agent.name
                                }(${agent.id}), ${t("statusPageConfig.from")} ${agent.selected
                                } ${t(
                                  "statusPageConfig.to"
                                )} ${newCheckedState}`
                              );
                              handleAgentChange(agent.id, newCheckedState);
                            }}
                          />
                        </Flex>
                      );
                    })}
                  </Box>
                )}
              </Flex>
            </TabsContent>
          </Box>
        </Tabs>
      </Card>
    </Container>
  );
};

export default StatusPageConfig;
