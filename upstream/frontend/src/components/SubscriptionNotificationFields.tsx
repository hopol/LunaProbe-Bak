import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import type { SubscriptionRules } from "../../../shared/subscriptions";
import type { ChannelSelectorProps } from "@/types/components";
import ChannelSelector from "./ChannelSelector";
import ReminderScheduleFields from "./ReminderScheduleFields";

interface SubscriptionNotificationFieldsProps {
  value: SubscriptionRules;
  channels: ChannelSelectorProps["channels"];
  onChange: (rules: SubscriptionRules) => void;
  onManageChannels?: () => void;
}

export default function SubscriptionNotificationFields({ value, channels, onChange, onManageChannels }: SubscriptionNotificationFieldsProps) {
  const { t, i18n } = useTranslation();
  const visible = channels.filter(channel => channel.enabled || value.channels.includes(channel.id));
  const language = i18n.language.startsWith("en") ? "en" : "zh";
  return (
    <div className="grid min-w-0 gap-4 text-sm">
      <ReminderScheduleFields subscription value={value.reminder}
        onChange={schedule => onChange({ ...value, reminder: { ...schedule, enabled: true, language } })} />
      <div className="grid min-w-0 gap-2 border-t pt-4">
        {t("notifications.channels.title")}
        {visible.length > 0 ? (
          <ChannelSelector channels={visible} selectedChannelIds={value.channels}
            onChange={channels => onChange({ ...value, channels })} />
        ) : onManageChannels ? (
          <button className="text-left text-xs text-primary" type="button" onClick={onManageChannels}>
            {t("renewal.addChannel")}
          </button>
        ) : (
          <Link className="text-xs text-primary" to="/settings/notifications" target="_blank" rel="noopener">
            {t("renewal.addChannel")} ↗
          </Link>
        )}
      </div>
    </div>
  );
}
