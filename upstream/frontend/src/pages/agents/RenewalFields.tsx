import { useState } from "react";
import { useTranslation } from "react-i18next";
import { CalendarClock } from "lucide-react";
import { Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Switch } from "@/components/ui";
import { currencies, cycles, type Renewal } from "@/lib/renewal";

interface RenewalFieldsProps {
  value: Renewal | null;
  onChange: (next: Renewal | null) => void;
}

const initial: Renewal = {
  due: null, months: null, currency: "USD", amount: null, provider: "",
  auto: false,
};

export default function RenewalFields({ value, onChange }: RenewalFieldsProps) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<Renewal | null>(null);
  const [customSelected, setCustom] = useState(false);
  const custom = customSelected || (!!value?.months && !cycles.includes(value.months));
  const patch = (changes: Partial<Renewal>) => onChange({ ...initial, ...value, ...changes });

  return (
    <fieldset className="my-3 grid min-w-0 gap-4 border-t pt-5 text-sm">
      <label className="flex items-center justify-between gap-3 font-semibold">
        <span className="flex items-center gap-2"><CalendarClock size={16} />{t("renewal.info")}</span>
        <Switch checked={!!value} onCheckedChange={enabled => {
          if (value) setDraft(value);
          onChange(enabled ? draft ?? initial : null);
        }} />
      </label>
      {!value && draft && draft !== initial && <p className="text-muted-foreground">{t("renewal.clear")}</p>}
      {value && <>
        <div className="grid min-w-0 gap-4 sm:grid-cols-2">
          <label className="grid min-w-0 gap-2">
            {t("renewal.due")}
            <Input className="min-w-0" type="date" min="1000-01-01" max="9999-12-31"
              value={value.due ?? ""} onChange={e => patch({ due: e.target.value || null })} />
          </label>
          <label className="grid min-w-0 gap-2">
            {t("renewal.provider")}
            <Input value={value.provider} maxLength={80} onChange={e => patch({ provider: e.target.value })} />
          </label>
          <div className="grid min-w-0 gap-2">
            {t("renewal.cycle")}
            <div className="flex min-w-0 gap-2">
              <Select value={custom ? "custom" : String(value.months ?? "none")} onValueChange={next => {
                setCustom(next === "custom");
                patch({ months: next === "custom" ? 2 : next === "none" ? null : Number(next) });
              }}>
                <SelectTrigger aria-label={t("renewal.cycle")} className="min-w-0 flex-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {["none", ...cycles, "custom"].map(n => (
                    <SelectItem key={n} value={String(n)}>{t("renewal.cycle." + n)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {custom && <Input aria-label={t("renewal.cycle.custom")} type="number" min={1} max={120} required
                className="w-20" value={value.months ?? ""} onChange={e => patch({ months: e.target.value ? Number(e.target.value) : null })} />}
            </div>
          </div>
          <div className="grid min-w-0 gap-2">
            {t("renewal.amount")}
            <div className="flex min-w-0 gap-2">
              <Input aria-label={t("renewal.amount")} className="min-w-0 flex-1" type="number" step="0.01" min="0"
                max="999999999" value={value.amount ?? ""} onChange={e => patch({ amount: e.target.value ? Number(e.target.value) : null })} />
              <Select value={value.currency} onValueChange={currency => patch({ currency })}>
                <SelectTrigger aria-label={t("renewal.currency")}><SelectValue /></SelectTrigger>
                <SelectContent>
                  {currencies.map(currency => <SelectItem key={currency} value={currency}>{currency}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
        <label className="flex items-center justify-between gap-3">
          {t("renewal.autoMark")}
          <Switch checked={value.auto} onCheckedChange={auto => patch({ auto })} />
        </label>
      </>}
    </fieldset>
  );
}
