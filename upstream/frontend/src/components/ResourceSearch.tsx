import { locationOf, locationText } from "@/lib/location";
import { useEffect, useState } from "react";
import { Search, ArrowUpRight, Globe, Server } from "lucide-react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { getDashboardData } from "../api/dashboard";
import { Dialog, DialogContent, DialogTitle, Input } from "./ui";

export default function ResourceSearch() {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Awaited<ReturnType<typeof getDashboardData>>>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (event.target instanceof Element && event.target.closest(".xterm")) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  useEffect(() => {
    if (!open) return;
    let active = true;
    setResults(undefined);
    setFailed(false);
    setQuery("");
    getDashboardData().then(data => {
      if (active) setResults(data);
    }).catch(() => {
      if (active) setFailed(true);
    });
    return () => { active = false; };
  }, [open]);

  const matches = results ? [
    ...results.monitors.map(item => ({
      path: "/monitors/" + item.id, name: item.name, context: item.url.split(/[?#]/)[0], Icon: Globe,
    })),
    ...results.agents.map(item => ({
      path: "/agents/" + item.id, name: item.name, Icon: Server,
      context: [item.group_name, locationText(locationOf(item), i18n.language), item.geo_auto?.ip, item.hostname, item.ip_addresses].filter(Boolean).join(" · "),
    })),
  ].filter(item => (item.name + " " + item.context).toLowerCase().includes(query.trim().toLowerCase())) : [];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <button type="button" aria-label={t("common.search")} onClick={() => setOpen(true)}
        className="flex h-9 min-w-0 shrink-0 items-center gap-2 rounded-[10px] p-2 text-sm text-muted-foreground hover:bg-muted md:w-80 md:shrink md:border md:bg-background md:px-3">
        <Search size={17} className="shrink-0" />
        <span className="hidden truncate md:block">{t("nav.find")}</span>
        <kbd className="ml-auto hidden shrink-0 rounded-md border bg-card px-1.5 font-sans text-xs lg:block">⌘ / Ctrl K</kbd>
      </button>
      <DialogContent aria-describedby={undefined}>
        <DialogTitle>{t("common.search")}</DialogTitle>
        <Input autoFocus type="search" placeholder={t("nav.find")} value={query} onChange={e => setQuery(e.target.value)}
          onKeyDown={e => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) document.getElementById("search-first")?.click();
          }} />
        <div className="max-h-[48dvh] min-w-0 overflow-y-auto">
          {matches.map(({ name, Icon, context, path }, index) => (
            <Link id={index === 0 ? "search-first" : undefined} key={path} to={path} onClick={() => setOpen(false)}
              className="flex items-center gap-3 rounded-lg p-3 text-sm hover:bg-muted focus-visible:bg-muted">
              <Icon size={17} className="shrink-0 text-primary" />
              <span className="grid min-w-0">
                <strong className="truncate">{name}</strong>
                <span className="truncate text-xs text-muted-foreground">{context}</span>
              </span>
              <ArrowUpRight size={15} className="ml-auto shrink-0" />
            </Link>
          ))}
          {!matches.length && <p role="status" className="py-6 text-center text-sm text-muted-foreground">
            {t(failed ? "common.loadingError" : results ? "nav.none" : "common.loading")}
          </p>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
