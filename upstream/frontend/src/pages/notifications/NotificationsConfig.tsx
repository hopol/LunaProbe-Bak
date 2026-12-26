import DeleteDialog from "@/components/DeleteDialog";
import { useState, useEffect, useRef, useCallback } from "react";
import {
  Box,
  Flex,
  Heading,
  Text,
  TextField,
  Container,
  TextArea,
} from "@radix-ui/themes";
import { PagePending } from "@/components/PageOutlet";

import {
  Button,
  Card,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  Select,
  SelectItem,
  SelectTrigger,
  SelectContent,
  SelectValue,
  Switch,
} from "@/components/ui";

import { PlusIcon } from "@radix-ui/react-icons";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";
import { CalendarSync, CircleAlert, CircleCheck, Globe, LoaderCircle, RotateCcw, Send, Server } from "lucide-react";
import {
  getNotificationConfig,
  saveNotificationSettings,
  testNotificationChannel,
  type ChannelTestResult,
  createNotificationChannel,
  updateNotificationChannel,
  deleteNotificationChannel,
  createNotificationTemplate,
  updateNotificationTemplate,
  deleteNotificationTemplate,
  NotificationSettings as ApiNotificationSettings,
} from "../../api/notifications";
import type {
  NotificationChannel as ApiNotificationChannel,
  NotificationTemplate as ApiNotificationTemplate,
} from "../../types/notification";
import SubscriptionNotificationFields from "@/components/SubscriptionNotificationFields";
import { parseSender } from "../../../../shared/mailSender";
import NotificationFields from "@/components/NotificationFields";
import { defaultTemplates } from "../../../../shared/notificationTemplates";
import TemplatePreview from "./TemplatePreview";

const emptyChannel = {
  botToken: "", chatId: "", apiKey: "", from: "", fromName: "", to: "", webhookUrl: "",
};
const emptyChannelErrors = { ...emptyChannel, name: "" };

// 切换渠道时，不把隐藏字段中的其他渠道密钥一起发送或保存。
function channelConfig(type: string, fields: typeof emptyChannel): Record<string, string> {
  if (type === "telegram") {
    return { botToken: fields.botToken.trim(), chatId: fields.chatId.trim() };
  }
  if (type === "resend") {
    return {
      apiKey: fields.apiKey.trim(), from: fields.from.trim(),
      fromName: fields.fromName.trim(), to: fields.to.trim(),
    };
  }
  return { webhookUrl: fields.webhookUrl.trim() };
}

const NotificationsConfig = () => {
  // 状态管理
  const [channels, setChannels] = useState<ApiNotificationChannel[]>([]);
  const [templates, setTemplates] = useState<ApiNotificationTemplate[]>([]);
  const [settings, setSettings] = useState<ApiNotificationSettings | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState("global");
  const activeChannels = channels.filter(channel => channel.enabled);

  // 渠道管理状态
  const [isAddChannelOpen, setIsAddChannelOpen] = useState(false);
  const [isEditChannelOpen, setIsEditChannelOpen] = useState(false);
  const [isDeleteChannelOpen, setIsDeleteChannelOpen] = useState(false);
  const [selectedChannelId, setSelectedChannelId] = useState<number | null>(
    null
  );
  const [channelForm, setChannelForm] = useState({
    name: "",
    type: "telegram",
    config: emptyChannel,
    enabled: true,
  });
  const [channelFormErrors, setChannelFormErrors] = useState(emptyChannelErrors);
  const [channelTest, setChannelTest] = useState<{
    form: typeof channelForm;
    status: "sending" | ChannelTestResult;
  } | null>(null);
  const testStatus = channelTest?.form === channelForm ? channelTest.status : null;
  const testing = testStatus === "sending";

  // 模板管理状态
  const [isTemplateDialogOpen, setIsTemplateDialogOpen] = useState(false);
  const [isDeleteTemplateOpen, setIsDeleteTemplateOpen] = useState(false);
  const [selectedTemplate, setSelectedTemplate] =
    useState<ApiNotificationTemplate | null>(null);
  const [templateForm, setTemplateForm] = useState({
    name: "",
    type: "monitor",
    isCustom: true,
    subject: "",
    content: "",
  });

  const contentTextAreaRef = useRef<HTMLTextAreaElement>(null);

  const { t, i18n } = useTranslation();

  const subjectRef = useRef<HTMLInputElement>(null);
  const [targetField, setTargetField] = useState<"subject" | "content">("content");
  const [previewEmail, setPreviewEmail] = useState(false);
  const englishReminder = (type: string) =>
    (type === "subscription" ? settings?.subscriptions : settings?.agents)?.reminder.language === "en";

  // 加载所有配置数据
  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const configResponse = await getNotificationConfig();

      if (configResponse.success && configResponse.data) {
        setChannels(configResponse.data.channels);
        setTemplates(configResponse.data.templates);
        const loaded = configResponse.data;
        setSettings(previous => previous ?? loaded.settings);
      } else {
        console.error("获取通知配置失败:", configResponse.message);
        toast.error(t("notifications.fetch.error"));
      }
    } catch (error) {
      console.error("加载通知设置失败", error);
      toast.error(t("notifications.fetch.error"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSave = async () => {
    if (!settings || saving) return;
    const activeIds = new Set(activeChannels.map(channel => channel.id));
    if ([settings.monitors, settings.agents, settings.subscriptions].some(rules =>
      rules.enabled && !rules.channels.some(id => activeIds.has(id)))) {
      toast.error(t("notifications.channels.selectChannels"));
      return;
    }
    setSaving(true);
    try {
      await saveNotificationSettings(settings);
      toast.success(t("notifications.save.success"));
    } catch {
      toast.error(t("notifications.save.error"));
    } finally {
      setSaving(false);
    }
  };

  // 打开新增渠道对话框
  const handleAddChannelClick = () => {
    setChannelForm({
      name: "",
      type: "telegram",
      config: emptyChannel,
      enabled: true,
    });
    setChannelFormErrors(emptyChannelErrors);
    setIsAddChannelOpen(true);
  };

  // 打开编辑渠道对话框
  const handleEditChannelClick = (channel: ApiNotificationChannel) => {
    if (channel.id === undefined || channel.id === null) {
      console.error("无效的渠道ID:", channel.id);
      toast.error(t("notifications.channels.invalidId"));
      return;
    }

    setSelectedChannelId(channel.id);

    let rawConfig: unknown = channel.config;
    if (typeof rawConfig === "string") {
      try {
        rawConfig = JSON.parse(rawConfig);
      } catch (e) {
        console.error(`解析渠道类型${channel.type}的配置失败:`, e);
        rawConfig = {};
      }
    }

    const normalizedConfig =
      rawConfig && typeof rawConfig === "object" && !Array.isArray(rawConfig)
        ? (rawConfig as Record<string, unknown>)
        : {};

    const readString = (value: unknown) =>
      typeof value === "string" ? value : "";

    setChannelForm({
      name: channel.name,
      type: channel.type,
      config: {
        botToken: readString(normalizedConfig.botToken),
        chatId: readString(normalizedConfig.chatId),
        apiKey: readString(normalizedConfig.apiKey),
        from: readString(normalizedConfig.from),
        fromName: readString(normalizedConfig.fromName),
        to: readString(normalizedConfig.to),
        webhookUrl: readString(normalizedConfig.webhookUrl),
      },
      enabled: channel.enabled,
    });
    setChannelFormErrors(emptyChannelErrors);
    setIsEditChannelOpen(true);
  };

  // 打开删除渠道对话框
  const handleDeleteChannelClick = (channelId: number) => {
    if (channelId === undefined || channelId === null) {
      console.error("无效的渠道ID:", channelId);
      toast.error(t("notifications.channels.invalidId"));
      return;
    }

    setSelectedChannelId(channelId);
    setIsDeleteChannelOpen(true);
  };

  // 验证渠道表单
  const validateChannelForm = (requireName = true): boolean => {
    const errors = { ...emptyChannelErrors };

    let isValid = true;

    if (requireName && !channelForm.name.trim()) {
      errors.name = t("notifications.channels.errors.nameRequired");
      isValid = false;
    }

    if (channelForm.type === "telegram") {
      if (!channelForm.config.botToken.trim()) {
        errors.botToken = t("notifications.channels.errors.botTokenRequired");
        isValid = false;
      }
      if (!channelForm.config.chatId.trim()) {
        errors.chatId = t("notifications.channels.errors.chatIdRequired");
        isValid = false;
      }
    }

    if (channelForm.type === "resend") {
      if (!channelForm.config.apiKey.trim()) {
        errors.apiKey = t("notifications.channels.errors.apiKeyRequired");
        isValid = false;
      }
      const sender = parseSender(channelForm.config);
      if (!sender.validName) {
        errors.fromName = t("notifications.channels.errors.invalidFromName");
        isValid = false;
      }
      if (!channelForm.config.from.trim()) {
        errors.from = t("notifications.channels.errors.fromRequired");
        isValid = false;
      } else if (!sender.validAddress) {
        errors.from = t("notifications.channels.errors.invalidFromEmail");
        isValid = false;
      }
      if (!channelForm.config.to.trim()) {
        errors.to = t("notifications.channels.errors.toRequired");
        isValid = false;
      }
    }

    if (channelForm.type === "feishu" || channelForm.type === "wecom") {
      if (!channelForm.config.webhookUrl.trim()) {
        errors.webhookUrl = t(
          "notifications.channels.errors.webhookUrlRequired"
        );
        isValid = false;
      }
    }

    setChannelFormErrors(errors);
    return isValid;
  };

  const handleTestChannel = async () => {
    if (testing || saving || !validateChannelForm(false)) return;
    setChannelTest({ form: channelForm, status: "sending" });
    const status = await testNotificationChannel({
      type: channelForm.type,
      config: channelConfig(channelForm.type, channelForm.config),
    }, i18n.language);
    // 弹窗可能已关闭，或用户已在测试另一个渠道。
    setChannelTest(current => current?.form === channelForm ? { form: channelForm, status } : current);
  };

  // 保存渠道
  const handleSaveChannel = async () => {
    if (testing || saving || !validateChannelForm()) return;

    setSaving(true);
    try {
      const channelData = {
        name: channelForm.name,
        type: channelForm.type,
        enabled: channelForm.enabled,
        config: channelConfig(channelForm.type, channelForm.config),
      };

      if (isEditChannelOpen && selectedChannelId !== null) {
        const response = await updateNotificationChannel(
          selectedChannelId,
          channelData
        );
        if (response.success) {
          toast.success(t("notifications.channels.updateSuccess"));
          await loadData();
          setIsEditChannelOpen(false);
        } else {
          toast.error(t("notifications.channels.saveError"));
        }
      } else {
        const response = await createNotificationChannel(channelData);
        if (response.success) {
          toast.success(t("notifications.channels.createSuccess"));
          await loadData();
          setIsAddChannelOpen(false);
        } else {
          toast.error(t("notifications.channels.saveError"));
        }
      }
    } catch (error) {
      toast.error(t("notifications.channels.saveError"));
    } finally {
      setSaving(false);
    }
  };

  // 确认删除渠道
  const handleConfirmDeleteChannel = async () => {
    if (selectedChannelId === null) return;
    setSaving(true);
    try {
      const response = await deleteNotificationChannel(selectedChannelId);
      if (response.success) {
        toast.success(t("notifications.channels.deleteSuccess"));
        setSettings(previous => {
          if (!previous) return null;
          const keep = (id: number) => id !== selectedChannelId;
          const remaining = previous.subscriptions.channels.filter(keep);
          return {
            monitors: { ...previous.monitors, channels: previous.monitors.channels.filter(keep) },
            subscriptions: {
              ...previous.subscriptions, channels: remaining,
              enabled: previous.subscriptions.enabled && remaining.length > 0,
            },
            agents: { ...previous.agents, channels: previous.agents.channels.filter(keep) },
          };
        });
        await loadData();
      } else {
        toast.error(t("notifications.channels.deleteError"));
      }
      setIsDeleteChannelOpen(false);
    } catch (error) {
      toast.error(t("notifications.channels.deleteError"));
    } finally {
      setSaving(false);
    }
  };

  // 模板操作
  const handleAddTemplateClick = () => {
    setSelectedTemplate(null);
    setTemplateForm({
      name: "",
      type: "monitor",
      isCustom: true,
      subject: "",
      content: "",
    });
    setTargetField("content");
    setPreviewEmail(false);
    setIsTemplateDialogOpen(true);
  };

  const handleEditTemplateClick = (template: ApiNotificationTemplate) => {
    setSelectedTemplate(template);
    setTemplateForm({
      name: template.name,
      type: template.type,
      isCustom: template.isCustom,
      subject: template.subject,
      content: template.content,
    });
    setTargetField("content");
    setPreviewEmail(false);
    setIsTemplateDialogOpen(true);
  };

  const handleDeleteTemplateClick = (template: ApiNotificationTemplate) => {
    setSelectedTemplate(template);
    setIsDeleteTemplateOpen(true);
  };

  // 保存模板
  const handleSaveTemplate = async () => {
    setSaving(true);
    try {
      if (selectedTemplate) {
        // 更新模板
        const response = await updateNotificationTemplate(
          selectedTemplate.id,
          templateForm
        );
        if (response.success) {
          toast.success(t("notifications.templates.updateSuccess"));
          await loadData();
        } else {
          toast.error(t("notifications.templates.updateError"));
        }
      } else {
        // 创建新模板
        const response = await createNotificationTemplate({
          ...templateForm,
          isDefault: false,
        });
        if (response.success) {
          toast.success(t("notifications.templates.createSuccess"));
          await loadData();
        } else {
          toast.error(t("notifications.templates.createError"));
        }
      }
      setIsTemplateDialogOpen(false);
    } catch (error) {
      toast.error(t("notifications.save.error"));
    } finally {
      setSaving(false);
    }
  };

  // 确认删除模板
  const handleConfirmDeleteTemplate = async () => {
    if (!selectedTemplate) return;
    setSaving(true);
    try {
      const response = await deleteNotificationTemplate(selectedTemplate.id);
      if (response.success) {
        toast.success(t("notifications.templates.deleteSuccess"));
        await loadData();
      } else {
        toast.error(t("notifications.templates.deleteError"));
      }
      setIsDeleteTemplateOpen(false);
    } catch (error) {
      toast.error(t("notifications.templates.deleteError"));
    } finally {
      setSaving(false);
    }
  };

  // 插入模板变量
  const insertVariable = (variable: string) => {
    const field = targetField === "subject" ? subjectRef.current : contentTextAreaRef.current;
    if (!field) return;
    const start = field.selectionStart ?? field.value.length;
    const end = field.selectionEnd ?? start;
    const next = field.value.slice(0, start) + variable + field.value.slice(end);
    if (field.maxLength > 0 && next.length > field.maxLength) return;
    setTemplateForm({ ...templateForm, isCustom: true, [targetField]: next });
    field.focus();
    requestAnimationFrame(() => field.setSelectionRange(start + variable.length, start + variable.length));
  };

  // 渲染渠道Tab
  const renderChannelsTab = () => {
    if (!settings) return <p>{t("notifications.fetch.error")}</p>;

    return (
      <Flex direction="column" gap="2">
        <Box p="2">
          <Flex justify="between" align="center" wrap="wrap" gap="2" mb="2">
            <Text className="text-lg">{t("notifications.channels.title")}</Text>
            <Button
              className="ml-auto"
              variant="secondary"
              onClick={handleAddChannelClick}
            >
              <PlusIcon width="16" height="16" />
              {t("notifications.channels.add")}
            </Button>
          </Flex>

          <Box>
            <Flex py="2" direction="column" gap="2">
              <Text className="text-muted-foreground mb-3">
                {t("notifications.channels.description")}
              </Text>

              {channels.length === 0 ? (
                <Text color="gray">
                  {t("notifications.channels.noChannels")}
                </Text>
              ) : (
                <Flex direction="column" gap="2">
                  {channels.map((channel) => (
                    <Card key={channel.id} className="px-2">
                      <Flex justify="between" align="center" wrap="wrap" gap="2">
                        <Flex direction="column" gap="1" className="grow">
                          <Flex gap="2" align="center" className="break-all">
                            <Text className="text-lg">{channel.name}</Text>
                          </Flex>
                          <Text className="text-xs text-muted-foreground">
                            {t(`notifications.channels.type.${channel.type}`)}
                          </Text>
                        </Flex>
                        <Flex gap="2">
                          <Button
                            variant="secondary"
                            className="ml-auto"
                            onClick={() => handleEditChannelClick(channel)}
                          >
                            {t("common.edit")}
                          </Button>
                          <Button
                            className="ml-auto"
                            variant="secondary"
                            onClick={() => handleDeleteChannelClick(channel.id)}
                          >
                            {t("common.delete")}
                          </Button>
                        </Flex>
                      </Flex>
                    </Card>
                  ))}
                </Flex>
              )}
            </Flex>
          </Box>
        </Box>
      </Flex>
    );
  };

  // 渲染模板Tab
  const renderTemplatesTab = () => {
    if (!settings) return <p>{t("notifications.fetch.error")}</p>;

    return (
      <Flex direction="column" gap="2">
        <Box>
          <Flex justify="between" align="center" wrap="wrap" gap="2" mb="3">
            <Heading size="3">{t("notifications.templates.title")}</Heading>
            <Button variant="secondary" onClick={handleAddTemplateClick}>
              <PlusIcon width="16" height="16" />
              {t("notifications.templates.add")}
            </Button>
          </Flex>

          <Box>
            {templates.length === 0 ? (
              <Text color="gray">
                {t("notifications.templates.noTemplates")}
              </Text>
            ) : (
              <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
                {templates.map((template) => (
                  <Card key={template.id} className="min-w-0 px-4">
                    <div className="grid min-w-0 gap-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <strong className="min-w-0 font-semibold [overflow-wrap:anywhere]">
                          {template.type === "subscription" ? t("subs.template")
                            : template.type === "renewal" ? t("renewal.template") : template.name}
                        </strong>
                        <div className="flex items-center gap-2">
                          <Button size="sm" variant="secondary" onClick={() => handleEditTemplateClick(template)}>
                            {t("common.edit")}
                          </Button>
                          {!template.isDefault && (
                            <Button size="sm" variant="ghost" onClick={() => handleDeleteTemplateClick(template)}>
                              {t("common.delete")}
                            </Button>
                          )}
                        </div>
                      </div>
                      <TemplatePreview template={template} english={englishReminder(template.type)} />
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </Box>
        </Box>
      </Flex>
    );
  };

  const renderGlobalSettingsTab = () => {
    if (!settings) return <p>{t("notifications.fetch.error")}</p>;
    return (
      <form id="global-notifications" className="grid min-w-0 gap-4 py-3"
        onSubmit={event => { event.preventDefault(); handleSave(); }}>
        {(["monitors", "agents", "subscriptions"] as const).map(key => {
          const value = settings[key];
          const Icon = key === "subscriptions" ? CalendarSync : key === "agents" ? Server : Globe;
          const title = t("notifications.settings." + key);
          return (
            <fieldset key={key} disabled={saving}
              className="grid min-w-0 gap-4 rounded-2xl border bg-background/35 p-4 sm:p-5">
              <label className="flex items-center justify-between gap-3 text-sm font-semibold">
                <span className="flex items-center gap-2"><Icon size={17} className="text-primary" />{title}</span>
                <Switch checked={value.enabled}
                  onCheckedChange={enabled => setSettings({ ...settings, [key]: { ...value, enabled } })} />
              </label>
              {value.enabled && (key === "subscriptions" ? (
                <SubscriptionNotificationFields value={settings.subscriptions} channels={channels}
                  onManageChannels={() => setTab("channels")}
                  onChange={subscriptions => setSettings({ ...settings, subscriptions })} />
              ) : (
                <NotificationFields value={settings[key]} channels={channels}
                  onChange={rules => setSettings({ ...settings, [key]: rules })} />
              ))}
            </fieldset>
          );
        })}
      </form>
    );
  };

  const renderChannelDialog = () => {
    const isOpen = isAddChannelOpen || isEditChannelOpen;
    const resultKey = testStatus === "invalid" || testStatus === "failed"
      ? testStatus + "." + channelForm.type
      : testStatus;
    const title = isEditChannelOpen
      ? t("notifications.channels.edit")
      : t("notifications.channels.add");

    return (
      <Dialog
        open={isOpen}
        onOpenChange={(open) => {
          if (!open) {
            setChannelTest(null);
            setIsAddChannelOpen(false);
            setIsEditChannelOpen(false);
          }
        }}
      >
        <DialogContent className="dialog-form">
          <DialogTitle>{title}</DialogTitle>
          <fieldset className="dialog-fields" disabled={testing || saving}>
            <DialogDescription>
              {t("notifications.channels.dialogDescription")}
            </DialogDescription>
            <TextField.Input
              placeholder={t("notifications.channels.name")}
              value={channelForm.name}
              onChange={(e) =>
                setChannelForm({ ...channelForm, name: e.target.value })
              }
            />
            {channelFormErrors.name && (
              <Text role="alert" className="text-xs text-destructive">
                {channelFormErrors.name}
              </Text>
            )}
            <Select
              disabled={testing || saving}
              value={channelForm.type}
              onValueChange={value => {
                setChannelFormErrors(emptyChannelErrors);
                setChannelForm({ ...channelForm, type: value });
              }}
            >
              <SelectTrigger aria-label={t("notifications.channels.type")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="telegram">
                  {t("notifications.channels.type.telegram")}
                </SelectItem>
                <SelectItem value="resend">
                  {t("notifications.channels.type.resend")}
                </SelectItem>
                <SelectItem value="feishu">
                  {t("notifications.channels.type.feishu")}
                </SelectItem>
                <SelectItem value="wecom">
                  {t("notifications.channels.type.wecom")}
                </SelectItem>
                <SelectItem value="webhook" disabled>
                  {t("notifications.channels.type.webhook")} (Coming Soon)
                </SelectItem>
                <SelectItem value="slack" disabled>
                  {t("notifications.channels.type.slack")} (Coming Soon)
                </SelectItem>
                <SelectItem value="dingtalk" disabled>
                  {t("notifications.channels.type.dingtalk")} (Coming Soon)
                </SelectItem>
              </SelectContent>
            </Select>
            {channelForm.type === "telegram" && (
              <>
                <TextField.Input
                  placeholder="Bot Token"
                  value={channelForm.config.botToken}
                  onChange={(e) =>
                    setChannelForm({
                      ...channelForm,
                      config: {
                        ...channelForm.config,
                        botToken: e.target.value,
                      },
                    })
                  }
                />
                {channelFormErrors.botToken && (
                  <Text role="alert" className="text-xs text-destructive">
                    {channelFormErrors.botToken}
                  </Text>
                )}
                <TextField.Input
                  placeholder="Chat ID"
                  value={channelForm.config.chatId}
                  onChange={(e) =>
                    setChannelForm({
                      ...channelForm,
                      config: { ...channelForm.config, chatId: e.target.value },
                    })
                  }
                />
                {channelFormErrors.chatId && (
                  <Text role="alert" className="text-xs text-destructive">
                    {channelFormErrors.chatId}
                  </Text>
                )}
              </>
            )}
            {channelForm.type === "resend" && (
              <>
                {(["apiKey", "fromName", "from", "to"] as const).map(key => (
                  <label key={key} className="grid min-w-0 gap-1.5 text-sm">
                    {t("notifications.channels." + key)}
                    <TextField.Input
                      type={key === "apiKey" ? "password" : key === "from" ? "email" : "text"}
                      autoComplete="off"
                      maxLength={key === "fromName" ? 64 : undefined}
                      placeholder={{
                        apiKey: "re_…", fromName: "LunaProbe",
                        from: "alerts@example.com", to: "admin@example.com, ops@example.com",
                      }[key]}
                      value={channelForm.config[key]}
                      onChange={event => setChannelForm({
                        ...channelForm,
                        config: { ...channelForm.config, [key]: event.target.value },
                      })}
                    />
                    {channelFormErrors[key] && (
                      <Text role="alert" className="text-xs text-destructive">{channelFormErrors[key]}</Text>
                    )}
                  </label>
                ))}
              </>
            )}
            {(channelForm.type === "feishu" ||
              channelForm.type === "wecom") && (
                <>
                  <TextField.Input
                    placeholder={t("notifications.channels.webhookUrl")}
                    value={channelForm.config.webhookUrl}
                    onChange={(e) =>
                      setChannelForm({
                        ...channelForm,
                        config: {
                          ...channelForm.config,
                          webhookUrl: e.target.value,
                        },
                      })
                    }
                  />
                  {channelFormErrors.webhookUrl && (
                    <Text role="alert" className="text-xs text-destructive">
                      {channelFormErrors.webhookUrl}
                    </Text>
                  )}
                </>
              )}
          </fieldset>
          <DialogFooter className="items-center">
            {testStatus && !testing && (
              <div role="status" className={`flex w-full items-start gap-2 text-sm ${testStatus === "sent" ? "text-primary" : "text-destructive"}`}>
                {testStatus === "sent"
                  ? <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  : <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />}
                {t("notifications.channels.test." + resultKey)}
              </div>
            )}
            <Button type="button" variant="outline" size="sm" className="mr-auto text-primary"
              disabled={testing || saving} aria-busy={testing} onClick={handleTestChannel}>
              {testing ? <LoaderCircle aria-hidden="true" className="motion-safe:animate-spin" /> : <Send aria-hidden="true" />}
              {t(testing ? "notifications.channels.test.sending" : "notifications.channels.test.action")}
            </Button>
            <div className="flex items-center gap-1 sm:gap-2">
              <DialogClose asChild>
                <Button variant="ghost" className="px-3 sm:px-4">{t("common.cancel")}</Button>
              </DialogClose>
              <Button onClick={handleSaveChannel} disabled={saving || testing}>
                {saving ? t("common.savingChanges") : t("common.save")}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  };

  // 渲染模板对话框
  const renderTemplateDialog = () => {
    const isSubscription = templateForm.type === "subscription";
    const isRenewal = templateForm.type === "renewal" || isSubscription;
    const defaults = defaultTemplates.find(template => template.type === templateForm.type);
    const details = templateForm.type === "agent"
      ? ["host", "hostname", "ip_addresses", "os", "last_seen"]
      : ["address", "url", "response_time", "status_code", "expected_status"];
    const variables = isRenewal
      ? [
          ...(targetField === "subject" ? ["event", "summary", "count"] : []),
          "name", "remaining", "due", "context", "billing", "auto",
          isSubscription ? "category" : "region", "provider", "price", "cycle",
        ]
      : ["event", "name", "diagnosis", "time", ...details, "status", "previous_status", "error", "details"];
    return (
      <Dialog
        open={isTemplateDialogOpen}
        onOpenChange={setIsTemplateDialogOpen}
      >
        <DialogContent className="dialog-form max-w-xl" aria-describedby={undefined}>
          <DialogTitle>
            {isRenewal ? t(isSubscription ? "subs.template" : "renewal.template") : selectedTemplate
              ? t("notifications.templates.edit")
              : t("notifications.templates.add")}
          </DialogTitle>
          <div className="dialog-fields">
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant={previewEmail ? "secondary" : "default"}
                aria-pressed={!previewEmail} onClick={() => setPreviewEmail(false)}>
                {t("common.edit")}
              </Button>
              <Button size="sm" variant={previewEmail ? "default" : "secondary"}
                aria-pressed={previewEmail} onClick={() => setPreviewEmail(true)}>
                {t("notifications.templates.emailPreview")}
              </Button>
            </div>
            {previewEmail ? (
              <TemplatePreview template={templateForm} english={englishReminder(templateForm.type)} email />
            ) : (
              <>
                {!isRenewal && <>
                  <TextField.Input
                    placeholder={t("notifications.templates.name")}
                    value={templateForm.name}
                    onChange={(e) =>
                      setTemplateForm({ ...templateForm, name: e.target.value })
                    }
                  />
                  <Select
                    disabled={selectedTemplate?.isDefault}
                    value={templateForm.type}
                    onValueChange={(value) =>
                      setTemplateForm({ ...templateForm, type: value, isCustom: true })
                    }
                  >
                    <SelectTrigger aria-label={t("notifications.templates.title")}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="monitor">
                        {t("notifications.settings.monitors")}
                      </SelectItem>
                      <SelectItem value="agent">
                        {t("notifications.settings.agents")}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </>}
                <TextField.Input
                  ref={subjectRef}
                  onFocus={() => setTargetField("subject")}
                  aria-label={t("notifications.templates.subject")}
                  placeholder={t("notifications.templates.subject")}
                  value={templateForm.subject}
                  onChange={(e) =>
                    setTemplateForm({ ...templateForm, isCustom: true, subject: e.target.value })
                  }
                />
                <TextArea
                  ref={contentTextAreaRef}
                  onFocus={() => setTargetField("content")}
                  aria-label={t("notifications.templates.content")}
                  placeholder={t("notifications.templates.content")}
                  maxLength={isRenewal ? 500 : undefined}
                  value={templateForm.content}
                  onChange={(e) =>
                    setTemplateForm({ ...templateForm, isCustom: true, content: e.target.value })
                  }
                  rows={5}
                />
                <Box>
                  <Text size="2" weight="medium" mb="2">
                    {t("notifications.templates.variables")} · {t("notifications.templates." + targetField)}
                  </Text>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {variables.map((variable) => (
                      <Button
                        key={variable}
                        title={"${" + variable + "}"}
                        size="sm"
                        className="h-8 px-2.5 text-xs sm:h-7"
                        variant="secondary"
                        onClick={() => insertVariable("${" + variable + "}")}
                      >
                        {t("notifications.variables." + variable)}
                      </Button>
                    ))}
                  </div>
                </Box>
              </>
            )}
          </div>
          <DialogFooter className="items-center">
            {defaults && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="group mr-auto gap-1.5 border border-primary/15 bg-primary/5 text-xs font-medium text-primary hover:bg-primary/10 hover:text-primary disabled:border-transparent disabled:bg-transparent disabled:text-muted-foreground sm:text-sm"
                disabled={saving || !templateForm.isCustom}
                onClick={() => setTemplateForm({
                  ...templateForm,
                  isCustom: false,
                  subject: defaults.subject,
                  content: defaults.content,
                })}
              >
                <RotateCcw aria-hidden="true" className="size-3.5 motion-safe:transition-transform motion-safe:group-hover:-rotate-45" />
                {t("renewal.resetTemplate")}
              </Button>
            )}
            <div className="flex items-center gap-1 sm:gap-2">
              <DialogClose asChild>
                <Button variant="ghost" className="px-3 sm:px-4">{t("common.cancel")}</Button>
              </DialogClose>
              <Button onClick={handleSaveTemplate} disabled={saving}>
                {saving ? t("common.savingChanges") : t("common.save")}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  };

  if (loading && !settings) return <PagePending />;

  return (
    <Box>
      <Container>
        <Box mb="4">
          <Flex justify="between" align="center" wrap="wrap" gap="2">
            <Flex align="center" gap="2">
              <Heading size="6">
                {t("notifications.title")}
              </Heading>
            </Flex>
            {tab !== "templates" && tab !== "channels" && (
              <Button className="ml-auto" type="submit" form="global-notifications" disabled={saving || loading}>
                {saving ? t("common.savingChanges") : t("common.save")}
              </Button>
            )}
          </Flex>
        </Box>

        <Card className="mb-4">
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList className="overflow-auto">
              <TabsTrigger value="global">
                {t("notifications.tabs.global")}
              </TabsTrigger>
              <TabsTrigger value="channels">
                {t("notifications.tabs.channels")}
              </TabsTrigger>
              <TabsTrigger value="templates">
                {t("notifications.tabs.templates")}
              </TabsTrigger>
            </TabsList>
            <Box pt="2" px="2">
              <TabsContent value="global">
                {renderGlobalSettingsTab()}
              </TabsContent>
              <TabsContent value="channels">
                {renderChannelsTab()}
              </TabsContent>
              <TabsContent value="templates">
                {renderTemplatesTab()}
              </TabsContent>
            </Box>
          </Tabs>
        </Card>
      </Container>

      {renderChannelDialog()}
      <DeleteDialog
        open={isDeleteChannelOpen}
        onOpenChange={setIsDeleteChannelOpen}
        title={t("notifications.channels.deleteConfirmTitle")}
        name={channels.find(channel => channel.id === selectedChannelId)?.name}
        description={t("notifications.channels.deleteConfirmMessage")}
        busy={saving}
        onConfirm={handleConfirmDeleteChannel}
      />
      {renderTemplateDialog()}
      <DeleteDialog
        open={isDeleteTemplateOpen}
        onOpenChange={setIsDeleteTemplateOpen}
        title={t("notifications.templates.deleteConfirmTitle")}
        name={selectedTemplate?.name}
        description={t("notifications.templates.deleteConfirmMessage")}
        busy={saving}
        onConfirm={handleConfirmDeleteTemplate}
      />
    </Box>
  );
};

export default NotificationsConfig;
