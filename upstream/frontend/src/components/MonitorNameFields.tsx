import { useEffect, useState, type ChangeEventHandler } from "react";
import { useTranslation } from "react-i18next";
import { getAllMonitors } from "@/api/monitors";
import { splitMonitorName } from "@/lib/monitorGroups";
import GroupPicker from "./GroupPicker";
import { Input } from "./ui";

interface MonitorNameFieldsProps {
  name: string;
  group: string;
  onGroupChange: (group: string) => void;
  onChange: ChangeEventHandler<HTMLInputElement>;
}

export default function MonitorNameFields({ name, group, onChange, onGroupChange }: MonitorNameFieldsProps) {
  const { t } = useTranslation();
  const [groups, setGroups] = useState<string[]>([]);
  useEffect(() => {
    getAllMonitors().then(response => {
      const paths = response.monitors?.map(site => splitMonitorName(site.name).group).filter(Boolean);
      setGroups([...new Set(paths)]);
    }).catch(() => setGroups([]));
  }, []);

  return (
    <div className="grid gap-3 text-sm sm:grid-cols-2">
      <label className="space-y-1">
        <span>{t("monitor.form.name")} *</span>
        <Input name="name" value={name} onChange={onChange} required pattern={String.raw`.*[^\/\s].*`}
          placeholder={t("monitor.form.namePlaceholder")} />
      </label>
      <div className="min-w-0 space-y-1">
        <span>{t("sites.group")}</span>
        <GroupPicker nested groups={groups} value={group} onChange={onGroupChange} />
      </div>
    </div>
  );
}
