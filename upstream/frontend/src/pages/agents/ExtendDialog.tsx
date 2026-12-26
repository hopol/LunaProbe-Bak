import { useState } from "react";
import { isAxiosError } from "axios";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import api from "@/api/client";
import { Button, Dialog, DialogContent, DialogTitle, Input } from "@/components/ui";
import { billingClock, cycles, extendDate } from "@/lib/renewal";

interface ExtendDialogProps {
  id: number;
  name: string;
  previous: string;
  months: number | null;
  onClose: (refresh: boolean) => void;
}

export default function ExtendDialog({ id, name, previous, months, onClose }: ExtendDialogProps) {
  const { t } = useTranslation();
  const { today } = billingClock();
  const base = previous < today ? today : previous;
  const options = [...new Set([...cycles, months ?? 1])].sort((a, b) => a - b);
  const [due, setDue] = useState(() => extendDate(base, months ?? 1));
  const [saving, setSaving] = useState(false);

  async function confirm(e: React.FormEvent) {
    e.preventDefault();
    if (saving || due <= previous) return;
    setSaving(true);
    try {
      await api.put("/api/agents/" + id + "/renewal", { previous, due });
      toast.success(t("renewal.updated"));
      onClose(true);
    } catch (error) {
      if (isAxiosError(error) && error.response?.status === 409) {
        toast.error(t("renewal.stale"));
        onClose(true);
      } else {
        toast.error(t("agent.form.updateError"));
        setSaving(false);
      }
    }
  }

  return (
    <Dialog open onOpenChange={open => { if (!open && !saving) onClose(false); }}>
      <DialogContent className="grid-cols-1" aria-describedby={undefined}>
        <DialogTitle className="truncate pr-6">{t("renewal.extend")} · {name}</DialogTitle>
        <form className="grid min-w-0 gap-4 text-sm" onSubmit={confirm}>
          <p className="text-muted-foreground">{t("renewal.due")} · {previous}
            {base !== previous && " · " + t("renewal.fromToday")}
          </p>
          <div className="grid grid-cols-2 gap-2 min-[440px]:grid-cols-4">
            {options.map(n => {
              const next = extendDate(base, n);
              return <Button type="button" key={n} size="sm" variant={next === due ? "default" : "secondary"}
                aria-pressed={next === due} onClick={() => setDue(next)}>+{t("renewal.months", { count: n })}</Button>;
            })}
          </div>
          <label className="grid min-w-0 gap-2">
            {t("renewal.next")}
            <Input type="date" className="min-w-0" required min={previous} max="9999-12-31"
              value={due} onChange={e => setDue(e.target.value)} />
          </label>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="secondary" disabled={saving} onClick={() => onClose(false)}>{t("common.cancel")}</Button>
            <Button type="submit" disabled={saving || due <= previous}>{t("common.save")}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
