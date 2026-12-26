import { CalendarClock, RefreshCw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { billingClock, daysUntil, type Renewal } from "@/lib/renewal";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui";

function urgency(days: number) {
  if (days <= 0) return "text-destructive";
  if (days <= 3) return "text-orange-600 dark:text-orange-400";
  if (days <= 7) return "text-amber-600 dark:text-amber-400";
  if (days <= 30) return "text-primary";
  return "text-muted-foreground";
}

export default function RenewalLine({ info }: { info: Renewal }) {
  const { t } = useTranslation();
  const { due, amount, currency, months, provider, auto } = info;
  const days = due ? daysUntil(due, billingClock().today) : null;
  const price = amount === null ? "" : amount + " " + currency;
  const cycle = months ? t("renewal.months", { count: months }) : "";
  const rate = [price, cycle].filter(Boolean).join(" / ");
  const details = [provider, rate, t(auto ? "renewal.auto" : "renewal.manual")].filter(Boolean).join(" · ");
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div tabIndex={0} className="flex min-w-0 items-center gap-1.5 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
          <CalendarClock className="size-3.5 shrink-0" />
          {due && <time dateTime={due}>{due}</time>}
          {auto && <RefreshCw aria-label={t("renewal.auto")} className="size-3 shrink-0" />}
          <span className="truncate">{rate || provider || (!due && auto ? t("renewal.auto") : "")}</span>
          {days !== null && <span className={"ml-auto font-medium " + urgency(days)}>
            {days === 0 ? t("renewal.today") : t(days < 0 ? "renewal.late" : "renewal.left", { count: Math.abs(days) })}
          </span>}
        </div>
      </TooltipTrigger>
      <TooltipContent>{details}</TooltipContent>
    </Tooltip>
  );
}
