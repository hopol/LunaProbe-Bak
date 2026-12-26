import { Bell, ChevronDown } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ChannelSelectorProps } from "@/types/components";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger } from "./ui";

export default function ChannelSelector({
  channels, selectedChannelIds, onChange, placeholder,
}: ChannelSelectorProps) {
  const { t } = useTranslation();
  const prompt = placeholder || t("notifications.channels.selectChannels");
  const count = selectedChannelIds.length;
  const selected = count > 1
    ? count + " " + t("notifications.channels.selected")
    : channels.find(channel => channel.id === selectedChannelIds[0])?.name;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger type="button" className="luna-picker w-full"
        aria-label={selected ? prompt + ": " + selected : prompt} data-placeholder={selected ? undefined : ""}>
        <Bell className="size-4 shrink-0 text-muted-foreground" />
        <span className="truncate">{selected || prompt}</span>
        <ChevronDown className="luna-caret" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-(--radix-dropdown-menu-trigger-width)">
        {!channels.length && (
          <p className="p-3 text-sm text-muted-foreground">{t("notifications.channels.noChannels")}</p>
        )}
        {channels.map(channel => (
          <DropdownMenuCheckboxItem key={channel.id} checked={selectedChannelIds.includes(channel.id)}
            disabled={!channel.enabled && !selectedChannelIds.includes(channel.id)}
            onSelect={event => event.preventDefault()}
            onCheckedChange={checked => onChange(checked
              ? [...selectedChannelIds, channel.id]
              : selectedChannelIds.filter(id => id !== channel.id)
            )}>
            <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3">
              <span>{channel.name}{!channel.enabled && " · " + t("notifications.channelOff")}</span>
              <span className="text-xs text-muted-foreground">{t("notifications.channels.type." + channel.type)}</span>
            </span>
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
