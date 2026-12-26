import { useTranslation } from "react-i18next";
import { Wallet } from "lucide-react";
import type { SubscriptionData } from "@/api/subscriptions";
import { Button, Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui";

interface SubscriptionCostsProps {
  data: SubscriptionData;
  today: string;
}

export default function SubscriptionCosts({ data, today }: SubscriptionCostsProps) {
  const { t, i18n } = useTranslation();
  const money = new Intl.NumberFormat(i18n.language, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const costs = new Map<string, { monthly: number; paid: number; yearly: number }>();
  function totals(currency: string) {
    const entry = costs.get(currency) ?? { monthly: 0, paid: 0, yearly: 0 };
    costs.set(currency, entry);
    return entry;
  }
  for (const item of data.subscriptions) {
    const { amount, currency, unit, period } = item.details;
    if (!item.enabled || item.due < today || !amount) continue;
    const months = { day: 12 / 365, month: 1, year: 12 }[unit] * period;
    totals(currency).monthly += amount / months;
  }
  for (const payment of data.history) {
    if (payment.date > today || payment.date.slice(0, 4) !== today.slice(0, 4)) continue;
    const entry = totals(payment.currency);
    entry.yearly += payment.amount;
    if (payment.date.slice(0, 7) === today.slice(0, 7)) entry.paid += payment.amount;
  }
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" aria-label={t("renewal.costs")}>
          <Wallet /><span className="max-[380px]:hidden">{t("renewal.costs")}</span>
        </Button>
      </DialogTrigger>
      <DialogContent aria-describedby={undefined}>
        <DialogTitle>{t("renewal.costs")}</DialogTitle>
        {!costs.size && <p className="text-sm text-muted-foreground">{t("subs.noPayments")}</p>}
        {Array.from(costs, ([currency, { monthly, paid, yearly }]) => (
          <section key={currency} className="grid gap-3 border-t pt-3">
            <h3 className="font-semibold text-primary">{currency}</h3>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              {Object.entries({ "renewal.monthly": monthly, "renewal.annual": monthly * 12, "subs.paid": paid, "subs.yearly": yearly })
                .map(([key, value]) => (
                  <div key={key} className="grid min-w-0 gap-1">
                    <dt className="text-xs text-muted-foreground">{t(key)}</dt>
                    <dd className="font-medium tabular-nums wrap-anywhere">{money.format(value)}</dd>
                  </div>
                ))}
            </dl>
          </section>
        ))}
      </DialogContent>
    </Dialog>
  );
}
