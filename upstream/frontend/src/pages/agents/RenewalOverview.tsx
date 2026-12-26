import { Wallet } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui";
import type { renewalSummary } from "@/lib/renewal";

interface RenewalOverviewProps {
  summary: ReturnType<typeof renewalSummary>;
}

export default function RenewalOverview({ summary }: RenewalOverviewProps) {
  const { t, i18n } = useTranslation();
  const money = new Intl.NumberFormat(i18n.language, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  return (
    <Dialog>
      <DialogTrigger className="flex min-h-9 shrink-0 items-center gap-1.5 rounded-md px-1.5 transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:text-primary">
        <Wallet size={15} />
        {t("renewal.costs")}
      </DialogTrigger>
      <DialogContent className="max-w-xl" aria-describedby={undefined}>
        <DialogTitle>{t("renewal.costs")}</DialogTitle>
        <div className="divide-y">
          <div aria-hidden="true" className="hidden grid-cols-[4rem_repeat(3,1fr)] gap-3 pb-3 text-right text-xs text-muted-foreground sm:grid">
            <span className="text-left">{t("renewal.currency")}</span>
            <span>{t("renewal.monthly")}</span>
            <span>{t("renewal.annual")}</span>
            <span>{t("renewal.thisMonth")}</span>
          </div>
          {Array.from(summary.costs, ([currency, { monthly, due }]) => (
            <section key={currency} className="grid gap-3 py-4 first:pt-1 last:pb-0 sm:grid-cols-[4rem_1fr] sm:items-center">
              <h3 className="font-semibold text-primary">{currency}</h3>
              <dl className="grid min-w-0 gap-2 sm:grid-cols-3 sm:gap-3">
                {Object.entries({ monthly, annual: monthly * 12, thisMonth: due }).map(([label, amount]) => (
                  <div key={label} className="flex min-w-0 items-baseline justify-between gap-2 sm:justify-end">
                    <dt className="shrink-0 text-xs text-muted-foreground sm:sr-only">{t("renewal." + label)}</dt>
                    <dd className="text-right font-medium tabular-nums wrap-anywhere">{money.format(amount)}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
        <div className="border-t pt-3 text-xs text-muted-foreground">{t("renewal.upcoming", { count: summary.soon })}</div>
      </DialogContent>
    </Dialog>
  );
}
