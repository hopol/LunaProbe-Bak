import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { LayoutDashboard, CalendarSync, ChevronDown, Globe, LogOut, Server, Settings, UserRound } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "./ui";
import { useAuth } from "../providers/AuthProvider";
import LanguageSelector from "./LanguageSelector";
import ThemeSelector from "./ThemeSelector";
import ResourceSearch from "./ResourceSearch";

const navigation = [
  { path: "/dashboard", icon: LayoutDashboard, label: "nav.home" },
  { path: "/monitors", icon: Globe, label: "nav.sites" },
  { path: "/agents", icon: Server, label: "nav.hosts" },
  { path: "/subscriptions", icon: CalendarSync, label: "nav.subscriptions" },
  { path: "/settings", icon: Settings, label: "nav.settings" },
];

export default function Navbar({ workspace }: { workspace: boolean }) {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { t } = useTranslation();

  return (
    <>
      <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b bg-card px-2 min-[360px]:px-4 md:gap-6 md:px-6">
        <Link to={workspace ? "/dashboard" : "/login"} className="mr-auto flex items-center gap-2 text-lg font-bold tracking-tight md:mr-3">
          <img src="/logo.svg" width="34" height="34" alt="" />
          <span className="max-[360px]:text-base">Luna<span className="text-primary">Probe</span></span>
        </Link>
        {workspace && <ResourceSearch />}
        <div className="flex items-center gap-0.5 md:ml-auto md:gap-1">
          <LanguageSelector />
          <ThemeSelector />
          {workspace && (
            <DropdownMenu>
              <DropdownMenuTrigger className="ml-1 flex items-center gap-2 rounded-full p-1 hover:bg-muted md:ml-3" aria-label={user?.username}>
                <span className="grid size-8 place-items-center rounded-full bg-accent font-semibold text-accent-foreground">
                  {user?.username.slice(0, 1).toUpperCase()}
                </span>
                <span className="hidden max-w-28 truncate text-sm font-medium md:block">{user?.username}</span>
                <ChevronDown size={14} className="luna-caret mr-1 hidden md:block" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-44">
                <DropdownMenuItem onClick={() => navigate("/settings/profile")}>
                  <UserRound />{t("navbar.profile")}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate("/settings")}>
                  <Settings />{t("navbar.settings")}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={logout} variant="destructive">
                  <LogOut />{t("navbar.logout")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </header>
      {workspace && (
        <nav className="workspace-nav">
          {navigation.map(({ path, icon: Icon, label }) => (
            <NavLink to={path === "/dashboard" && pathname === "/" ? "/" : path} key={path}>
              <Icon size={21} strokeWidth={1.8} />
              {t(label)}
            </NavLink>
          ))}
        </nav>
      )}
    </>
  );
}
