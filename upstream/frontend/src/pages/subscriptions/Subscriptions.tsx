import { useCallback, useEffect, useRef, useState } from "react";
import { isAxiosError } from "axios";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Bell, BellOff, CalendarSync, Ellipsis, History, Pause, Pencil, Play, Plus, RotateCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { PagePending } from "@/components/PageOutlet";
import DeleteDialog from "@/components/DeleteDialog";
import ResourceFilters from "@/components/ResourceFilters";
import {
  Button, Card, Dialog, DialogContent, DialogTitle, DropdownMenu, DropdownMenuContent,
  DropdownMenuItem, DropdownMenuTrigger, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui";
import { billingClock, daysUntil } from "@/lib/renewal";
import { lunarDate, nextSubscriptionDue, type Subscription } from "../../../../shared/subscriptions";
import {
  deletePayment, deleteSubscription, getSubscriptions, renewSubscription, saveSubscription, type SubscriptionData,
} from "@/api/subscriptions";
import SubscriptionEditor from "./SubscriptionEditor";
import SubscriptionCosts from "./SubscriptionCosts";

type Action = { type: "add" } | { type: "edit" | "history" | "delete" | "renew"; item: Subscription };

export default function Subscriptions() {
  const { t } = useTranslation();
  const [data, setData] = useState<SubscriptionData>();
  const [error, setError] = useState(false);
  const [action, setAction] = useState<Action>();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [filter, setFilter] = useState("all");
  const [busy, setBusy] = useState(false);
  const [amount, setAmount] = useState("");
  const { today } = billingClock();

  const requestId = useRef(0);
  const refresh = useCallback(async (background = false) => {
    const id = ++requestId.current;
    try {
      const next = await getSubscriptions();
      if (id !== requestId.current) return;
      setData(next);
      setError(false);
    } catch {
      if (!background && id === requestId.current) setError(true);
    }
  }, []);

  useEffect(() => {
    refresh();
    // 从通知设置切回时刷新可用渠道，保留正在编辑的表单。
    function onVisible() {
      if (!document.hidden) refresh(true);
    }
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refresh]);

  async function mutate(save: () => Promise<unknown>, keepOpen = false) {
    if (busy) return;
    setBusy(true);
    try {
      await save();
      if (!keepOpen) setAction(undefined);
      await refresh();
    } catch (reason) {
      if (isAxiosError(reason) && reason.response?.status === 409) {
        toast.error(t("subs.conflict"));
        setAction(undefined);
        await refresh();
      } else {
        toast.error(t("common.error.update"));
      }
    } finally {
      setBusy(false);
    }
  }

  if (!data && !error) return <PagePending />;
  if (!data || error) return (
    <div className="flex flex-wrap items-center justify-center gap-3 py-20">
      {t("common.error.fetch")}<Button onClick={() => refresh()}>{t("common.retry")}</Button>
    </div>
  );

  const categories = [...new Set(data.subscriptions.map(row => row.details.category).filter(Boolean))].sort();
  const selectedCategory = category.startsWith("#") && categories.includes(category.slice(1)) ? category : "all";
  const search = query.trim().toLowerCase();
  const matches = data.subscriptions.filter(({ name, details }) =>
    (selectedCategory === "all" || details.category === selectedCategory.slice(1)) &&
    [name, details.notes, details.provider, details.category].some(text => text.toLowerCase().includes(search))
  );
  const filters = [
    { value: "all", label: t("dashboard.all"), match: () => true },
    { value: "soon", label: t("subs.soon"), match: (row: Subscription) =>
      row.enabled && row.due >= today && daysUntil(row.due, today) <= 30 },
    { value: "expired", label: t("renewal.expired"), match: (row: Subscription) => row.enabled && row.due < today },
    { value: "paused", label: t("subs.paused"), match: (row: Subscription) => !row.enabled },
  ];
  const rows = matches.filter(filters.find(option => option.value === filter)!.match);
  const selected = action && action.type !== "add" ? action.item : undefined;
  const history = data.history.filter(payment => payment.subscriptionId === selected?.id);
  const next = selected ? nextSubscriptionDue(selected, today) : "";
  const close = () => setAction(undefined);

  return (
    <section className="mx-auto grid max-w-[1320px] min-w-0 gap-5">
      <header className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-2xl font-semibold tracking-tight">{t("subs.title")}</h1>
        <SubscriptionCosts data={data} today={today} />
        <Button size="sm" onClick={() => setAction({ type: "add" })}><Plus />{t("subs.add")}</Button>
      </header>
      <ResourceFilters options={filters.map(option => ({ ...option, count: matches.filter(option.match).length }))}
        query={query} onQueryChange={setQuery} status={filter} onStatusChange={setFilter} placeholder={t("subs.search")}
      >
        <Select value={selectedCategory} onValueChange={setCategory}>
          <SelectTrigger aria-label={t("subs.category")} className="max-w-28 sm:max-w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("subs.allCategories")}</SelectItem>
            {categories.map(name => <SelectItem key={name} value={"#" + name}>{name}</SelectItem>)}
          </SelectContent>
        </Select>
      </ResourceFilters>
      {!data.defaults.enabled && (
        <Link className="flex w-fit items-center gap-2 text-xs text-muted-foreground hover:text-primary" to="/settings/notifications">
          <BellOff size={14} />{t("subs.setup")} ↗
        </Link>
      )}
      {!rows.length ? (
        <Card className="items-center gap-3 py-16 text-center text-sm text-muted-foreground">
          <CalendarSync className="size-8 text-primary" />
          {t(data.subscriptions.length ? "subs.noResults" : "subs.empty")}
        </Card>
      ) : (
        <div className="surface min-w-0 divide-y">
          {rows.map(item => {
            const { details } = item;
            const days = daysUntil(item.due, today);
            const rule = details.notification ?? data.defaults;
            const notified = item.enabled && rule.enabled && (!item.auto || rule.reminder.includeAuto) &&
              data.channels.some(c => c.enabled && rule.channels.includes(c.id));
            const tone = !item.enabled ? "text-muted-foreground" : days < 0 ? "text-destructive"
              : days <= 7 ? "text-amber-600 dark:text-amber-400" : "text-primary";
            const status = !item.enabled ? t("subs.paused") : days < 0 ? t("renewal.late", { count: -days })
              : days === 0 ? t("renewal.today") : t("renewal.left", { count: days });
            return (
              <article key={item.id} className="grid min-w-0 grid-cols-[1fr_auto] items-center gap-x-1 gap-y-3 px-3 py-4 sm:gap-3 sm:px-4 md:grid-cols-[minmax(0,1fr)_minmax(7rem,0.45fr)_9rem_auto] md:gap-5 md:px-5">
                <button className="flex min-w-0 items-center gap-3 text-left" onClick={() => setAction({ type: "edit", item })}>
                  <span className="hidden size-10 shrink-0 place-items-center rounded-xl border border-primary/15 bg-primary/10 font-semibold text-primary min-[400px]:max-md:grid min-[860px]:grid">
                    {Array.from(item.name)[0].toUpperCase()}
                  </span>
                  <span className="grid min-w-0 gap-1">
                    <strong className="truncate text-sm font-semibold hover:text-primary" title={item.name}>{item.name}</strong>
                    <span className="truncate text-xs text-muted-foreground" title={details.notes}>
                      {[details.category, details.provider, details.notes].filter(Boolean).join(" · ") || t("agents.group.ungrouped")}
                    </span>
                  </span>
                </button>
                <div className="col-start-1 row-start-2 grid min-w-0 gap-1 md:col-auto md:row-auto">
                  <span className="text-sm font-medium tabular-nums wrap-anywhere">
                    {details.amount === null ? "—" : details.amount.toFixed(2) + " " + details.currency}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {details.period} {t("subs." + details.unit)} · {t(item.auto ? "subs.advance" : "subs." + details.mode)}
                  </span>
                </div>
                <div className="col-start-2 row-start-2 grid gap-1 text-right text-sm md:col-auto md:row-auto md:text-left">
                  <span className={"font-medium " + tone}>{status}</span>
                  <time className="text-xs text-muted-foreground" dateTime={item.due}>{item.due}</time>
                  {details.lunar && <span className="text-xs text-muted-foreground">{lunarDate(item.due)}</span>}
                </div>
                <div className="col-start-2 row-start-1 flex items-center justify-end gap-1 md:col-auto md:row-auto">
                  <button className="grid size-8 place-items-center text-muted-foreground hover:text-primary"
                    title={t(notified ? "subs.on" : "subs.off")} aria-label={t(notified ? "subs.on" : "subs.off")}
                    onClick={() => setAction({ type: "edit", item })}>
                    {notified ? <Bell size={15} /> : <BellOff size={15} />}
                  </button>
                  <Button variant="secondary" size="sm" disabled={busy || !item.enabled}
                    onClick={() => { setAmount(details.amount?.toString() ?? ""); setAction({ type: "renew", item }); }}>
                    {t("renewal.extend")}
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" className="size-8" disabled={busy} aria-label={t("common.actions")}><Ellipsis /></Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => setAction({ type: "edit", item })}><Pencil />{t("common.edit")}</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => setAction({ type: "history", item })}><History />{t("subs.history")}</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => mutate(() => saveSubscription({ ...item, enabled: !item.enabled }, item))}>
                        {item.enabled ? <Pause /> : <Play />}{t(item.enabled ? "subs.pause" : "subs.enable")}
                      </DropdownMenuItem>
                      <DropdownMenuItem variant="destructive" onSelect={() => setAction({ type: "delete", item })}>
                        <Trash2 />{t("common.delete")}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {(action?.type === "add" || action?.type === "edit") && (
        <SubscriptionEditor data={data} busy={busy} item={selected} onClose={close}
          onSave={input => mutate(() => saveSubscription(input, selected))} />
      )}
      {selected && action?.type === "delete" && (
        <DeleteDialog open onOpenChange={open => { if (!open && !busy) close(); }}
          name={selected.name} description={t("subs.confirmDelete")} busy={busy}
          onConfirm={() => mutate(() => deleteSubscription(selected.id))} />
      )}
      {selected && action?.type === "renew" && (
        <Dialog open onOpenChange={open => { if (!open && !busy) close(); }}>
          <DialogContent aria-describedby={undefined} className="grid-cols-1">
            <DialogTitle className="truncate pr-6">{t("renewal.extend")} · {selected.name}</DialogTitle>
            <form className="grid gap-4 text-sm" onSubmit={event => {
              event.preventDefault();
              mutate(() => renewSubscription(selected, amount ? Number(amount) : null));
            }}>
              <p className="tabular-nums">{selected.due} → <strong className="text-primary">{next}</strong></p>
              <label className="grid gap-2">{t("subs.payment")} · {selected.details.currency}
                <Input type="number" min={0} max={999999999} step="0.01" placeholder={t("subs.skip")}
                  value={amount} onChange={event => setAmount(event.target.value)} />
              </label>
              {next <= selected.due && <p className="text-destructive">{t("subs.tooEarly")}</p>}
              <Button type="submit" disabled={busy || next <= selected.due}><RotateCw />{t("renewal.extend")}</Button>
            </form>
          </DialogContent>
        </Dialog>
      )}
      {selected && action?.type === "history" && (
        <Dialog open onOpenChange={open => { if (!open && !busy) close(); }}>
          <DialogContent aria-describedby={undefined} className="grid-cols-1">
            <DialogTitle className="truncate pr-6">{t("subs.history")} · {selected.name}</DialogTitle>
            {!history.length && <p className="text-sm text-muted-foreground">{t("subs.noPayments")}</p>}
            <div className="divide-y">
              {history.map(payment => (
                <div key={payment.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                  <div className="mr-auto">
                    <p>{payment.date}</p>
                    <p className="text-xs text-muted-foreground">
                      {payment.automatic && t("subs.autoEntry") + " · "}{t("renewal.due")} {payment.due}
                    </p>
                  </div>
                  <strong>{payment.amount.toFixed(2)} {payment.currency}</strong>
                  <DeleteDialog description={t("subs.deletePayment")}
                    onConfirm={() => mutate(() => deletePayment(selected.id, payment.id), true)}>
                    <Button variant="ghost" size="icon" disabled={busy} aria-label={t("common.delete")}><Trash2 /></Button>
                  </DeleteDialog>
                </div>
              ))}
            </div>
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}
