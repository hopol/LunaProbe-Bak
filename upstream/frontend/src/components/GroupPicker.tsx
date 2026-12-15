import { useMemo } from "react";
import { Folder, FolderOpen, Minus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { monitorName } from "@/lib/monitorGroups";
import SearchPicker from "./SearchPicker";

interface GroupPickerProps {
  groups: string[];
  value: string;
  onChange: (value: string) => void;
  nested?: boolean;
}

export default function GroupPicker({ groups, value, onChange, nested }: GroupPickerProps) {
  const { t, i18n } = useTranslation();
  const options = useMemo(() => {
    const paths = new Set<string>();
    for (const group of [...groups, value]) {
      if (!group) continue;
      const parts = nested ? group.split(" / ") : [group];
      parts.forEach((_, index) => paths.add(parts.slice(0, index + 1).join(" / ")));
    }

    const sorted = [...paths].sort(new Intl.Collator(i18n.language, { numeric: true }).compare);
    return [
      { value: "", label: t("agents.group.ungrouped"), prefix: <Minus /> },
      ...sorted.map(path => ({
        value: path,
        label: path,
        prefix: nested && path.includes(" / ") ? <Folder className="ml-4" /> : <Folder />,
      })),
    ];
  }, [groups, value, nested, i18n.language, t]);

  return (
    <SearchPicker label={t(nested ? "sites.group" : "agents.group.assign")}
      value={value} onChange={onChange} options={options} icon={<FolderOpen className="size-4 shrink-0 text-primary" />}
      create={{
        label: t(nested ? "picker.directory" : "picker.group"),
        normalize: input => nested ? monitorName(input, "") : input.trim(),
        maxLength: nested ? undefined : 50,
      }} />
  );
}
