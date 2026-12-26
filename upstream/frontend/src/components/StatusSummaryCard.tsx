import { Link } from "react-router-dom";
import { ArrowUpRight, Plus, type LucideIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button, Card } from "./ui";

interface StatusSummaryCardProps {
  icon: LucideIcon;
  title: string;
  path: string;
  addLabel: string;
  total: number;
  healthy: number;
  healthyLabel: string;
  failedLabel: string;
  failed: number;
  dueSoon?: number;
}

export default function StatusSummaryCard({
  icon: Icon, title, path, addLabel, total, healthy, healthyLabel, failedLabel, failed, dueSoon,
}: StatusSummaryCardProps) {
  const { t } = useTranslation();
  const other = total - healthy - failed;
  const percent = total ? healthy / total * 100 : 0;
  return (
    <Card className="gap-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link to={path} className="flex items-center gap-2 text-base font-semibold hover:text-primary">
          <Icon size={19} className="text-primary" />{title}<ArrowUpRight size={15} />
        </Link>
        <Button asChild variant="secondary" size="sm">
          <Link to={path + "/create"}><Plus />{addLabel}</Link>
        </Button>
      </div>
      <div className="flex items-center gap-3 sm:gap-7">
        <div className="relative grid size-20 shrink-0 place-items-center sm:size-24" title={t("dashboard.health")}>
          <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90" aria-hidden="true">
            <circle cx="50" cy="50" r="44" fill="none" stroke="var(--border)" strokeWidth="9" />
            <circle cx="50" cy="50" r="44" pathLength="100" strokeDasharray={`${percent} 100`} fill="none" stroke="var(--primary)" strokeWidth="9" />
            {failed > 0 && <circle cx="50" cy="50" r="44" pathLength="100" strokeDasharray={`${failed / total * 100} 100`} strokeDashoffset={-percent} fill="none" stroke="var(--destructive)" strokeWidth="9" />}
          </svg>
          <span className="text-lg font-bold tracking-tight">{total ? Math.round(percent) + "%" : "—"}</span>
        </div>
        <dl className="grid flex-1 grid-cols-3 gap-2">
          {[
            { label: t("dashboard.totalMonitors"), value: total, color: "text-foreground" },
            { label: healthyLabel, value: healthy, color: "text-primary" },
            { label: failedLabel, value: failed, color: failed ? "text-destructive" : "text-foreground" },
          ].map(({ label, value, color }) => (
            <div className="flex flex-col justify-between gap-1" key={label}>
              <dt className="text-xs text-muted-foreground sm:text-sm">{label}</dt>
              <dd className={`text-2xl font-semibold sm:text-3xl ${color}`}>{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      {(other > 0 || !!dueSoon) && (
        <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
          {other > 0 && <span>{t("dashboard.other", { count: other })}</span>}
          {!!dueSoon && <Link className="ml-auto hover:text-primary" to={path + "?renewal=soon"}>
            {t("renewal.upcoming", { count: dueSoon })} ↗
          </Link>}
        </div>
      )}
    </Card>
  );
}
