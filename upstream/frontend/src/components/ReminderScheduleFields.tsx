import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Plus } from "lucide-react";
import { Button, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Switch } from "./ui";
import type { ReminderSchedule } from "@/lib/renewal";

interface ReminderScheduleFieldsProps {
  subscription?: boolean;
  value: ReminderSchedule;
  onChange: (value: ReminderSchedule) => void;
}

export default function ReminderScheduleFields({ value, onChange, subscription }: ReminderScheduleFieldsProps) {
  const { t } = useTranslation();
  const [custom, setCustom] = useState("");
  const choices = [...new Set([30, 14, 7, 3, 1, 0, ...value.days])].sort((a, b) => b - a);
  const parts = value.time.split(":");
  const canAdd = /^\d{1,3}$/.test(custom) && Number(custom) <= 365 &&
    !value.days.includes(Number(custom)) && value.days.length < 30;

  function toggle(day: number) {
    const days = value.days.includes(day)
      ? value.days.filter(d => d !== day)
      : [...value.days, day].sort((a, b) => b - a);
    onChange({ ...value, days });
  }

  function addDay() {
    if (!canAdd) return;
    toggle(Number(custom));
    setCustom("");
  }

  return (
    <div className="grid min-w-0 gap-4 text-sm">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {t("renewal.time")}
        <div className="flex items-center gap-2 tabular-nums">
          {parts.map((part, index) => (
            <Select key={index} value={part} onValueChange={next => {
              const time = index === 0 ? next + ":" + parts[1] : parts[0] + ":" + next;
              onChange({ ...value, time });
            }}>
              {index === 1 && ":"}
              <SelectTrigger className="h-8 w-18" aria-label={t(index ? "renewal.minute" : "renewal.hour")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Array.from({ length: index ? 12 : 24 }, (_, n) => {
                  const option = String(index ? n * 5 : n).padStart(2, "0");
                  return <SelectItem key={option} value={option}>{option}</SelectItem>;
                })}
              </SelectContent>
            </Select>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="w-full">{t("renewal.days")}</span>
        {choices.map(day => {
          const selected = value.days.includes(day);
          return (
            <button type="button" key={day}
              className="h-8 cursor-pointer rounded-lg border px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/50 aria-pressed:border-primary/30 aria-pressed:bg-primary/10 aria-pressed:text-primary disabled:cursor-default"
              aria-pressed={selected} disabled={selected ? value.days.length === 1 : value.days.length >= 30}
              onClick={() => toggle(day)}>
              {day ? t("renewal.dayCount", { count: day }) : t("renewal.sameDay")}
            </button>
          );
        })}
        <div className="flex items-center gap-1">
          <Input className="h-8 w-20" inputMode="numeric" placeholder="0–365" maxLength={3}
            aria-label={t("renewal.customDay")} value={custom} onChange={e => setCustom(e.target.value)}
            onKeyDown={e => {
              if (e.key === "Enter") {
                e.preventDefault();
                addDay();
              }
            }} />
          <Button type="button" variant="secondary" size="icon" className="size-8"
            aria-label={t("renewal.customDay")} disabled={!canAdd} onClick={addDay}><Plus /></Button>
        </div>
      </div>
      <div className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
        {(["overdue", "includeAuto"] as const).map(field => (
          <label key={field} className="flex items-center justify-between gap-3">
            {t(subscription && field === "includeAuto" ? "subs.includeAuto" : "renewal." + field)}
            <Switch checked={value[field]} onCheckedChange={checked => onChange({ ...value, [field]: checked })} />
          </label>
        ))}
      </div>
    </div>
  );
}
