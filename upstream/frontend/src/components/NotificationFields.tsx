import ReminderScheduleFields from "./ReminderScheduleFields";
import { trafficLevels } from "../../../shared/traffic";
import { useTranslation } from "react-i18next";
import type { AgentRules, ItemNotifications, MonitorRules } from "../../../shared/notifications";
import ChannelSelector from "./ChannelSelector";
import { Input, Switch } from "./ui";

const thresholds = [
  { flag: "onCpuThreshold", value: "cpuThreshold" },
  { flag: "onMemoryThreshold", value: "memoryThreshold" },
  { flag: "onDiskThreshold", value: "diskThreshold" },
] as const;

interface NotificationFieldsProps {
  value: MonitorRules | AgentRules;
  channels: ItemNotifications["channels"];
  onChange: (rules: MonitorRules | AgentRules) => void;
}

export default function NotificationFields({ value, channels, onChange }: NotificationFieldsProps) {
  const { t, i18n } = useTranslation();
  const language = i18n.language.startsWith("en") ? "en" : "zh";
  const host = "onOffline" in value;
  const visible = channels.filter(channel => channel.enabled || value.channels.includes(channel.id));
  const selected = value.channels.filter(id => visible.some(channel => channel.id === id));
  return (
    <div className="grid min-w-0 gap-4 text-sm">
      <div className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
        <label className="flex items-center justify-between gap-3">
          {t(host ? "notifications.events.onOffline" : "notifications.events.onDownOnly")}
          <Switch checked={host ? value.onOffline : value.onDown}
            onCheckedChange={checked => onChange(host
              ? { ...value, onOffline: checked }
              : { ...value, onDown: checked })} />
        </label>
        <label className="flex items-center justify-between gap-3">
          {t(host ? "notifications.events.onRecoveryAgent" : "notifications.events.onRecovery")}
          <Switch checked={value.onRecovery} onCheckedChange={onRecovery => onChange({ ...value, onRecovery })} />
        </label>
      </div>
      {host && (
        <div className="grid min-w-0 gap-2 border-t pt-3">
          {thresholds.map(({ flag: field, value: threshold }) => {
            const label = t("notifications.events." + field);
            return (
              <div key={field} className="flex min-h-8 items-center justify-between gap-2">
                <span>{label}</span>
                <div className="flex shrink-0 items-center gap-3">
                  {value[field] && (
                    <div className="flex items-center gap-1.5 text-muted-foreground">
                      ≥
                      <Input type="number" min={0} max={100} required aria-label={label + " (%)"}
                        className="h-8 w-16 px-2 text-right text-foreground tabular-nums"
                        value={Number.isNaN(value[threshold]) ? "" : value[threshold]}
                        onChange={e => onChange({ ...value, [threshold]: e.target.valueAsNumber })} />
                      %
                    </div>
                  )}
                  <Switch aria-label={label} checked={value[field]}
                    onCheckedChange={checked => onChange({
                      ...value, [field]: checked,
                      [threshold]: Number.isFinite(value[threshold]) ? value[threshold] : 90,
                    })} />
                </div>
              </div>
            );
          })}
          <label className="flex min-h-8 items-center justify-between gap-3">
            <span>{t("traffic.alert")}</span>
            <span className="flex shrink-0 items-center gap-3">
              {value.onTrafficThreshold && <span className="text-xs tabular-nums text-muted-foreground">
                {trafficLevels.join("% · ")}%
              </span>}
              <Switch checked={value.onTrafficThreshold}
                onCheckedChange={onTrafficThreshold => onChange({ ...value, onTrafficThreshold })} />
            </span>
          </label>
        </div>
      )}
      {host && (
        <div className="grid min-w-0 gap-4 border-t pt-4">
          <label className="flex items-center justify-between gap-3">
            {t("renewal.remind")}
            <Switch checked={value.reminder.enabled} onCheckedChange={enabled =>
              onChange({ ...value, reminder: { ...value.reminder, enabled, language } })} />
          </label>
          {value.reminder.enabled && (
            <ReminderScheduleFields value={value.reminder} onChange={schedule =>
              onChange({ ...value, reminder: { ...value.reminder, ...schedule, language } })} />
          )}
        </div>
      )}
      <div className="grid min-w-0 gap-2 border-t pt-4">
        {t("notifications.channels.title")}
        {visible.length ? (
          <ChannelSelector channels={visible} selectedChannelIds={selected}
            onChange={channels => onChange({ ...value, channels })} />
        ) : <p className="text-xs text-muted-foreground">{t("renewal.addChannel")}</p>}
      </div>
    </div>
  );
}
