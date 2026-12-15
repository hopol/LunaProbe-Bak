import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui";
import { Suspense } from "react";
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { Bell, DatabaseBackup, PanelsTopLeft, Users, UserRound } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../providers/AuthProvider";
import LoadingSpinner from "../../components/LoadingSpinner";

const sections = [
  { path: "notifications", label: "navbar.notifications", icon: Bell },
  { path: "status", label: "navbar.statusPage", icon: PanelsTopLeft },
  { path: "profile", label: "navbar.profile", icon: UserRound },
  { path: "users", label: "navbar.userManagement", icon: Users, admin: true },
  { path: "backup", label: "backup.title", icon: DatabaseBackup, admin: true },
];

export default function Settings() {
  const { user, isLoading } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { t } = useTranslation();
  if (isLoading) return <LoadingSpinner />;
  if (!user) return <Navigate to="/login" replace />;
  const visible = sections.filter(item => !item.admin || user.role === "admin");
  const section = pathname.split("/")[2];
  if (section && !visible.some(item => item.path === section)) {
    return <Navigate to="/settings" replace />;
  }

  return (
    <div className="settings-shell mx-auto grid max-w-[1200px] grid-cols-1 gap-6 sm:px-2 lg:grid-cols-[200px_minmax(0,1fr)] lg:gap-10 lg:px-6">
      <aside className="min-w-0">
        <div className="flex items-center justify-between gap-3 lg:sticky lg:top-24 lg:block">
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl lg:mb-4 lg:px-2">{t("navbar.settings")}</h1>
          <Select value={section} onValueChange={value => navigate("/settings/" + value)}>
            <SelectTrigger aria-label={t("navbar.settings")} className="lg:hidden">
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="end">
              {visible.map(({ path, label, icon: Icon }) => (
                <SelectItem key={path} value={path}>
                  <span className="flex min-w-0 items-center gap-2">
                    <Icon size={16} className="shrink-0 text-primary" />
                    <span className="truncate">{t(label)}</span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <nav aria-label={t("navbar.settings")} className="hidden flex-col gap-1 lg:flex">
            {visible.map(({ path, label, icon: Icon }) => (
              <NavLink key={path} to={path} className="settings-link">
                <Icon size={17} />{t(label)}
              </NavLink>
            ))}
          </nav>
        </div>
      </aside>
      <section className="settings-panel min-w-0">
        <Suspense fallback={<LoadingSpinner />}><Outlet /></Suspense>
      </section>
    </div>
  );
}
