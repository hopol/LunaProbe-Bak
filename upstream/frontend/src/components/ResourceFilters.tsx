import { Search, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ReactNode } from "react";
import { Input } from "./ui";

interface ResourceFiltersProps {
  options: { value: string; label: string; count: number; dot?: string }[];
  status: string;
  onStatusChange: (status: string) => void;
  query: string;
  onQueryChange: (query: string) => void;
  placeholder: string;
  toolbar?: ReactNode;
  children?: ReactNode;
}

export default function ResourceFilters({
  options, status, onStatusChange, query, onQueryChange, placeholder, toolbar, children,
}: ResourceFiltersProps) {
  const { t } = useTranslation();
  return (
    <div className={toolbar
      ? "flex flex-wrap items-center gap-x-4 gap-y-2 sm:gap-y-1"
      : "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"}>
      <div role="group" aria-label={t("common.status")}
        className="flex w-full flex-wrap gap-1 rounded-xl border bg-card p-1 sm:w-auto sm:shrink-0">
        {options.map(({ value, label, count, dot }) => (
          <button key={value} type="button" aria-pressed={status === value}
            onClick={() => onStatusChange(value)}
            className="flex min-h-8 flex-1 flex-col items-center justify-center gap-0.5 rounded-lg px-1.5 py-1 text-xs whitespace-nowrap text-muted-foreground transition-colors hover:bg-muted aria-pressed:bg-accent aria-pressed:text-accent-foreground sm:flex-row sm:gap-2 sm:px-3 sm:text-sm">
            <span className="flex items-center gap-1.5">
              {dot && <span className={`size-1.5 rounded-full ${dot}`} />}
              {label}
            </span>
            <span className="font-semibold tabular-nums">{count}</span>
          </button>
        ))}
      </div>
      <div className={toolbar
        ? "ml-auto flex min-w-0 flex-[1_1_12rem] items-center justify-end"
        : "flex min-w-0 grow items-center justify-end gap-2 sm:ml-auto sm:max-w-md"}>
        <div className="relative min-w-0 flex-1 sm:max-w-72">
          <Search className="pointer-events-none absolute top-3 left-3 size-4 text-muted-foreground" />
          <Input aria-label={placeholder} placeholder={placeholder} className="truncate pr-9 pl-9"
            value={query} onChange={event => onQueryChange(event.target.value)}
            onKeyDown={event => {
              if (event.key === "Escape" && !event.nativeEvent.isComposing) onQueryChange("");
            }} />
          {query && (
            <button type="button" aria-label={t("filters.clear")} onClick={() => onQueryChange("")}
              className="absolute top-0 right-0 grid size-10 place-items-center text-muted-foreground hover:text-foreground">
              <X size={16} />
            </button>
          )}
        </div>
        {children}
      </div>
      {toolbar}
    </div>
  );
}
