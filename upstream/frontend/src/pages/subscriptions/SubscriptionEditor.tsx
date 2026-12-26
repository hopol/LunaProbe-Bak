import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Bell, CalendarDays } from "lucide-react";
import { toast } from "sonner";
import type { SubscriptionData } from "@/api/subscriptions";
import GroupPicker from "@/components/GroupPicker";
import SubscriptionNotificationFields from "@/components/SubscriptionNotificationFields";
import {
  Button, Dialog, DialogContent, DialogFooter, DialogTitle, Input, Textarea,
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Switch,
} from "@/components/ui";
import { billingClock, currencies, extendDate } from "@/lib/renewal";
import { defaultSubscriptionRules, lunarDate, type Subscription, type SubscriptionInput } from "../../../../shared/subscriptions";

interface SubscriptionEditorProps {
  item?: Subscription;
  data: SubscriptionData;
  busy: boolean;
  onClose: () => void;
  onSave: (input: SubscriptionInput) => void;
}

export default function SubscriptionEditor({ item, data, busy, onClose, onSave }: SubscriptionEditorProps) {
  const { t, i18n } = useTranslation();
  const { today } = billingClock();
  const [draft, setDraft] = useState<SubscriptionInput>(() => item ?? {
    name: "", enabled: true, auto: false, due: extendDate(today, 1),
    details: {
      start: null, category: "", provider: "", amount: null, currency: "CNY", mode: "cycle",
      period: 1, unit: "month", notes: "", notification: null, lunar: false,
    },
  });
  const details = draft.details;
  const [mode, setMode] = useState(!details.notification ? "inherit" : details.notification.enabled ? "custom" : "off");
  const [custom, setCustom] = useState(() => {
    const rule = details.notification?.enabled ? details.notification : data.defaults;
    return { ...rule, enabled: true, channels: rule.channels.filter(id => data.channels.some(c => c.id === id)),
      reminder: { ...rule.reminder, language: i18n.language.startsWith("en") ? "en" as const : "zh" as const } };
  });
  const update = (fields: Partial<SubscriptionInput["details"]>) =>
    setDraft({ ...draft, details: { ...details, ...fields } });
  const categories = [...new Set(data.subscriptions.map(row => row.details.category).filter(Boolean))];

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!draft.name.trim()) return toast.error(t("subs.nameRequired"));
    if (mode === "custom" && !custom.channels.some(id => data.channels.some(channel => channel.id === id && channel.enabled))) {
      toast.error(t("notifications.channels.selectChannels"));
      return;
    }
    const notification = mode === "inherit" ? null : mode === "off" ? defaultSubscriptionRules : custom;
    onSave({ ...draft, details: { ...details, notification } });
  }

  return (
    <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
      <DialogContent className="dialog-form max-w-xl grid-cols-1 overflow-hidden!" aria-describedby={undefined}>
        <DialogTitle>{t(item ? "subs.edit" : "subs.add")}</DialogTitle>
        <form id="subscription-editor" className="dialog-fields text-sm" onSubmit={submit}>
          <div className="grid min-w-0 gap-3 sm:grid-cols-2">
            <label className="grid min-w-0 gap-2">
              {t("subs.name")}
              <Input required maxLength={80} value={draft.name} placeholder="GitHub Pro"
                onChange={event => setDraft({ ...draft, name: event.target.value })} />
            </label>
            <div className="grid min-w-0 gap-2">
              {t("subs.category")}
              <GroupPicker groups={categories} value={details.category} onChange={category => update({ category })} />
            </div>
            <label className="grid min-w-0 gap-2">
              {t("renewal.provider")}
              <Input maxLength={80} value={details.provider} onChange={event => update({ provider: event.target.value })} />
            </label>
            <div className="grid min-w-0 gap-2">
              {t("renewal.amount")}
              <div className="grid min-w-0 grid-cols-[1fr_6rem] gap-2">
                <Input type="number" aria-label={t("renewal.amount")} min={0} max={999999999} step="0.01"
                  value={details.amount ?? ""} onChange={event => update({ amount: event.target.value ? Number(event.target.value) : null })} />
                <Select value={details.currency} onValueChange={currency => update({ currency })}>
                  <SelectTrigger aria-label={t("renewal.currency")}><SelectValue /></SelectTrigger>
                  <SelectContent>{currencies.map(code => <SelectItem key={code} value={code}>{code}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
            <label className="grid min-w-0 gap-2">
              {t("subs.start")}
              <Input type="date" max={draft.due} min="1000-01-01" value={details.start ?? ""}
                onChange={event => update({ start: event.target.value || null })} />
            </label>
            <label className="grid min-w-0 gap-2">
              {t("renewal.due")}
              <Input type="date" required min={details.start || "1000-01-01"} max="9000-12-31" value={draft.due}
                onChange={event => setDraft({ ...draft, due: event.target.value })} />
            </label>
          </div>
          {!item && details.start && details.start <= today && details.amount !== null &&
            <p className="text-xs text-muted-foreground">{t("subs.firstPayment")}</p>}
          <div className="grid min-w-0 gap-3 sm:grid-cols-2">
            <div className="grid min-w-0 gap-2">
              {t("subs.mode")}
              <Select value={details.mode} onValueChange={mode => update({ mode: mode === "reset" ? "reset" : "cycle" })}>
                <SelectTrigger aria-label={t("subs.mode")}><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="cycle">{t("subs.cycle")}</SelectItem>
                  <SelectItem value="reset">{t("subs.reset")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid min-w-0 gap-2">
              {t("renewal.cycle")}
              <div className="grid grid-cols-2 gap-2">
                <Input type="number" required min={1} max={365} aria-label={t("renewal.cycle")} value={details.period || ""}
                  onChange={event => update({ period: Number(event.target.value) })} />
                <Select value={details.unit} onValueChange={unit => update({ unit: unit as typeof details.unit })}>
                  <SelectTrigger aria-label={t("subs.unit")}><SelectValue /></SelectTrigger>
                  <SelectContent>{["day", "month", "year"].map(unit =>
                    <SelectItem key={unit} value={unit}>{t("subs." + unit)}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
          </div>
          {details.mode === "reset" && <p className="text-xs text-muted-foreground">{t("subs.resetHint")}</p>}
          <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
            <label className="flex items-center justify-between gap-2">{t("subs.advance")}
              <Switch checked={draft.auto} onCheckedChange={auto => setDraft({ ...draft, auto })} />
            </label>
            <label className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1"><CalendarDays size={14} />{t("subs.lunar")}
                {details.lunar && draft.due && <span className="text-xs text-muted-foreground">{lunarDate(draft.due)}</span>}
              </span>
              <Switch checked={details.lunar} onCheckedChange={lunar => update({ lunar })} />
            </label>
          </div>
          {draft.auto && <p className="text-xs text-muted-foreground">{t("subs.autoHint")}</p>}
          <Textarea rows={2} maxLength={1000} aria-label={t("subs.notes")} placeholder={t("subs.notes")}
            value={details.notes} onChange={event => update({ notes: event.target.value })} />
          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
            <span className="flex items-center gap-2 font-semibold"><Bell size={16} />{t("renewal.remind")}</span>
            <div className="flex rounded-xl bg-muted p-1">
              {["inherit", "custom", "off"].map(key => (
                <button key={key} type="button" aria-pressed={mode === key} onClick={() => setMode(key)}
                  className="rounded-lg px-2.5 py-1.5 text-xs text-muted-foreground aria-pressed:bg-background aria-pressed:text-primary">
                  {t("notifications.mode." + key)}
                </button>
              ))}
            </div>
          </div>
          {mode === "inherit" && <Link className="text-xs text-primary" to="/settings/notifications" target="_blank" rel="noopener">
            {data.defaults.enabled ? t("subs.global") : t("subs.setup")} ↗
          </Link>}
          {mode === "custom" && <SubscriptionNotificationFields channels={data.channels} value={custom} onChange={setCustom} />}
        </form>
        <DialogFooter>
          <Button variant="ghost" disabled={busy} onClick={onClose}>{t("common.cancel")}</Button>
          <Button type="submit" form="subscription-editor" disabled={busy}>{t("common.save")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
