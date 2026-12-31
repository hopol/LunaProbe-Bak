import { useTranslation } from "react-i18next";
import { ArrowLeftRight, ChevronDown } from "lucide-react";
import { Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui";
import {
  defaultPlan, formatTraffic, GB, trafficModes, type TrafficPlan, type TrafficSummary,
} from "../../../../shared/traffic";

interface TrafficDraft {
  plan: TrafficPlan;
  used?: number;
}

interface TrafficFieldsProps {
  meter: TrafficSummary | null;
  value?: TrafficDraft;
  onChange: (value: TrafficDraft) => void;
}

export default function TrafficFields({ meter, value, onChange }: TrafficFieldsProps) {
  const { t } = useTranslation();
  const plan = value?.plan ?? meter?.plan ?? defaultPlan;
  const patch = (changes: Partial<TrafficPlan>) => onChange({ ...value, plan: { ...plan, ...changes } });
  const interfaces = Array.from(new Set([...(meter?.interfaces ?? []), ...(meter?.plan.interfaces ?? [])]));
  const summary = meter ? formatTraffic(meter.current.used) : "—";

  return (
    <details className="group/traffic my-3 min-w-0 border-t pt-5 text-sm">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 [&::-webkit-details-marker]:hidden">
        <ArrowLeftRight size={16} />
        <span className="font-semibold">{t("traffic.title")}</span>
        <span className="ml-auto text-xs tabular-nums text-muted-foreground">
          {summary}{plan.quota ? " / " + formatTraffic(plan.quota) : ""}
        </span>
        <ChevronDown className="size-4 text-muted-foreground group-open/traffic:rotate-180" />
      </summary>
      <div className="mt-4 grid min-w-0 gap-4 sm:grid-cols-2">
        <label className="grid min-w-0 gap-2">
          {t("traffic.quota")}
          <Input type="number" min="0.001" max="9000000" step="0.001" placeholder={t("traffic.unlimited")}
            value={plan.quota === null ? "" : plan.quota / GB}
            onChange={e => patch({ quota: e.target.value ? Math.round(e.target.valueAsNumber * GB) : null })} />
        </label>
        <div className="grid min-w-0 gap-2">
          <span className="font-medium">{t("traffic.mode")}</span>
          <Select value={plan.mode} onValueChange={mode => patch({ mode: mode as TrafficPlan["mode"] })}>
            <SelectTrigger className="w-full" aria-label={t("traffic.mode")}><SelectValue /></SelectTrigger>
            <SelectContent>
              {trafficModes.map(mode => <SelectItem key={mode} value={mode}>{t("traffic." + mode)}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <label className="grid min-w-0 gap-2">
          {t("traffic.day")}
          <Input type="number" required min={1} max={31} step={1} value={plan.resetDay || ""}
            onChange={e => patch({ resetDay: Number(e.target.value) })} />
        </label>
        <label className="grid min-w-0 gap-2">
          {t("traffic.calibrate")}
          <Input type="number" min="0" max="9000000" step="any" placeholder={t("traffic.unchanged")}
            value={value?.used === undefined ? "" : value.used / GB}
            onChange={e => onChange({ plan, used: e.target.value ? Math.round(e.target.valueAsNumber * GB) : undefined })} />
        </label>
        <div className="grid min-w-0 gap-2 sm:col-span-2">
          <p className="text-xs leading-relaxed text-muted-foreground">{t("traffic.hint")}</p>
          {plan.mode !== (meter?.plan.mode ?? defaultPlan.mode) && value?.used === undefined &&
            <p className="text-xs text-amber-600 dark:text-amber-400">{t("traffic.recalculate")}</p>}
        </div>
        {interfaces.length > 0 && <div className="grid min-w-0 gap-2 sm:col-span-2">
          <span>{t("traffic.interfaces")}</span>
          <div className="flex flex-wrap gap-1.5">
            {["", ...interfaces].map(name => {
              const selected = name ? plan.interfaces.includes(name) : !plan.interfaces.length;
              return (
                <button type="button" key={name} aria-pressed={selected}
                  className="max-w-full cursor-pointer rounded-lg border px-2.5 py-1.5 text-xs break-all text-muted-foreground hover:bg-muted aria-pressed:border-primary/40 aria-pressed:bg-primary/10 aria-pressed:text-primary"
                  onClick={() => {
                    if (!name) patch({ interfaces: [] });
                    else if (selected) patch({ interfaces: plan.interfaces.filter(item => item !== name) });
                    else patch({ interfaces: [...plan.interfaces, name] });
                  }}>
                  {name || t("traffic.all")}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground">{t("traffic.nicHint")}</p>
        </div>}
      </div>
    </details>
  );
}
