import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { useTranslation } from "react-i18next";
import { getItemNotifications } from "@/api/notifications";
import type { ItemNotifications, NotificationOverride } from "../../../shared/notifications";
import NotificationFields from "./NotificationFields";

interface ItemNotificationFieldsProps {
  id: number;
  type: "agent" | "monitor";
  onChange: (notification: NotificationOverride) => void;
}

export default function ItemNotificationFields({ type, id, onChange }: ItemNotificationFieldsProps) {
  const { t } = useTranslation();
  const [data, setData] = useState<ItemNotifications>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    getItemNotifications(type, id).then(result => {
      if (active) setData(result);
    }).catch(() => {
      if (active) setFailed(true);
    });
    return () => { active = false; };
  }, [type, id]);

  function change(mode: ItemNotifications["mode"], rules: ItemNotifications["rules"]) {
    if (!data) return;
    setData({ ...data, mode, rules });
    onChange(mode === "custom" ? { mode, rules } : { mode });
  }

  return (
    <fieldset className="grid min-w-0 gap-4 border-t pt-5 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-semibold"><Bell size={16} />{t("notifications.settings.title")}</h2>
        {data && (
          <div className="inline-flex max-w-full rounded-xl bg-muted p-1" role="group" aria-label={t("notifications.settings.title")}>
            {(["inherit", "custom", "off"] as const).map(mode => (
              <button key={mode} type="button" aria-pressed={mode === data.mode}
                className="min-w-0 cursor-pointer rounded-lg px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground aria-pressed:bg-background aria-pressed:text-primary aria-pressed:shadow-sm"
                onClick={() => {
                  if (mode !== data.mode) change(mode, data.rules);
                }}>
                {t("notifications.mode." + mode)}
              </button>
            ))}
          </div>
        )}
      </div>
      {!data && <p className="text-muted-foreground">{t(failed ? "notifications.fetch.error" : "common.loading")}</p>}
      {data?.mode === "inherit" && !data.globalEnabled &&
        <p className="text-xs text-muted-foreground">{t("notifications.globalOff")}</p>}
      {data?.mode === "custom" && (
        <NotificationFields value={data.rules} channels={data.channels} onChange={rules => change("custom", rules)} />
      )}
    </fieldset>
  );
}
