import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDownIcon } from "@radix-ui/react-icons";
import { siteState, splitMonitorName, type SiteGroup } from "@/lib/monitorGroups";
import { cn } from "@/lib/utils";

interface MonitorTreeProps {
  groups: SiteGroup[];
  selectedId: number;
  onSelect: (id: number) => void;
}

const dots = { up: "bg-emerald-500", down: "bg-rose-500", paused: "bg-slate-400", pending: "bg-amber-500" };

interface Directory extends SiteGroup {
  name: string;
  children: Map<string, Directory>;
  count: number;
  down: number;
}

function directories(groups: SiteGroup[]) {
  const root: Directory = { name: "", path: "", children: new Map(), sites: [], count: 0, down: 0 };
  for (const group of groups) {
    let node = root;
    const down = group.sites.filter(site => siteState(site) === "down").length;
    for (const name of group.path ? group.path.split(" / ") : []) {
      let child = node.children.get(name);
      if (!child) {
        const path = node.path ? node.path + " / " + name : name;
        child = { name, path, children: new Map(), sites: [], count: 0, down: 0 };
        node.children.set(name, child);
      }
      child.down += down;
      child.count += group.sites.length;
      node = child;
    }
    node.sites = group.sites;
  }
  return root;
}

export default function MonitorTree({ groups, selectedId, onSelect }: MonitorTreeProps) {
  const { t } = useTranslation();
  const root = useMemo(() => directories(groups), [groups]);
  const selectedPath = groups.find(group => group.sites.some(site => site.id === selectedId))?.path;
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  // 刷新数据时保留其他目录的开合状态。
  useEffect(() => {
    if (!selectedPath) return;
    const parts = selectedPath.split(" / ");
    const paths = parts.map((_, index) => parts.slice(0, index + 1).join(" / "));
    setExpanded(previous => new Set([...previous, ...paths]));
  }, [selectedPath, selectedId]);

  function toggle(path: string) {
    setExpanded(previous => {
      const next = new Set(previous);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }

  function renderDirectory(node: Directory): ReactNode {
    const sites = node.sites.map(site => (
        <button key={site.id} type="button" title={site.name} onClick={() => onSelect(site.id)}
          aria-current={selectedId === site.id}
          className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm hover:bg-muted aria-current:bg-primary/10 aria-current:text-primary">
          <span className={cn("size-2 shrink-0 rounded-full", dots[siteState(site)])} />
          <span className="mr-auto truncate">{splitMonitorName(site.name).label}</span>
          <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
            {!site.active ? t("sites.paused") : site.last_checked && site.response_time != null ? site.response_time + " ms" : "—"}
          </span>
        </button>
    ));
    return (
      <>
        {node.path && sites}
        {[...node.children.values()].map(child => {
          const open = expanded.has(child.path);
          return (
            <div key={child.path}>
              <button type="button" aria-expanded={open} onClick={() => toggle(child.path)}
                className="flex w-full items-center gap-2 rounded-lg p-2 text-sm font-medium hover:bg-muted">
                <ChevronDownIcon className={cn("shrink-0 transition-transform", !open && "-rotate-90")} />
                <span className="mr-auto truncate" title={child.path}>{child.name}</span>
                {child.down > 0 && <span className="text-rose-500">{child.down}</span>}
                <span className="text-xs text-muted-foreground">{child.count}</span>
              </button>
              {open && <div className="ml-4 border-l pl-2">{renderDirectory(child)}</div>}
            </div>
          );
        })}
        {!node.path && sites}
      </>
    );
  }

  return (
    <nav aria-label={t("sites.directory")}>
      <button type="button" onClick={() => onSelect(0)} aria-current={!selectedId}
        className="mb-2 w-full rounded-lg px-3 py-2.5 text-left text-sm font-semibold hover:bg-muted aria-current:bg-primary/10 aria-current:text-primary">
        {t("sites.summary")}
      </button>
      {renderDirectory(root)}
    </nav>
  );
}
