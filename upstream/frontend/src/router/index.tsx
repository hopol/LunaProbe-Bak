import { createBrowserRouter, RouteObject, Outlet, Navigate, useLocation } from "react-router-dom";
import { lazy } from "react";

// 布局
import Settings from "../pages/settings/Settings";
import Dashboard from "../pages/Dashboard";
import Login from "../pages/auth/Login";
import PageError from "../pages/PageError";
import PageOutlet from "../components/PageOutlet";
import AppTheme from "../components/AppTheme";
import { useAuth } from "../providers/AuthProvider";
import Layout from "../components/Layout";
import UsersList from "../pages/users/UsersList";
import UserProfile from "../pages/users/UserProfile";

function LegacyUsers() {
  const { pathname } = useLocation();
  return <Navigate replace to={`/settings${pathname}`} />;
}

const Backups = lazy(() => import("../pages/settings/Backups"));
const Subscriptions = lazy(() => import("../pages/subscriptions/Subscriptions"));
// 懒加载页面组件
const NotFound = lazy(() => import("../pages/NotFound"));

// 代理页面组件
const AgentsList = lazy(() => import("../pages/agents/AgentsList"));
const AgentTerminal = lazy(() => import("../pages/agents/AgentTerminal"));
const AgentDetail = lazy(() => import("../pages/agents/AgentDetail"));
const CreateAgent = lazy(() => import("../pages/agents/CreateAgent"));
const EditAgent = lazy(() => import("../pages/agents/EditAgent"));

// 状态页面组件
const StatusPage = lazy(() => import("../pages/status/StatusPage"));
const StatusPageConfig = lazy(() => import("../pages/status/StatusPageConfig"));

// 监控页面组件
const MonitorsList = lazy(() => import("../pages/monitors/MonitorsList"));
const MonitorDetail = lazy(() => import("../pages/monitors/MonitorDetail"));
const CreateMonitor = lazy(() => import("../pages/monitors/CreateMonitor"));
const EditMonitor = lazy(() => import("../pages/monitors/EditMonitor"));

// 通知页面组件
const NotificationsConfig = lazy(
  () => import("../pages/notifications/NotificationsConfig")
);

// 认证页面组件
const Register = lazy(() => import("../pages/auth/Register"));

// 用户管理页面组件
const CreateUser = lazy(() => import("../pages/users/CreateUser"));
const EditUser = lazy(() => import("../pages/users/EditUser"));

function RequireSession() {
  const { isAuthenticated } = useAuth();
  return isAuthenticated ? <Outlet /> : <Navigate replace to="/login" />;
}

// 需要授权的路由
const protectedRoutes: RouteObject[] = [
  { path: "/", element: <Dashboard /> },
  { path: "/subscriptions", element: <Subscriptions /> },
  {
    path: "/dashboard",
    element: <Dashboard />,
  },
  // 代理页面
  {
    path: "/agents",
    children: [
      {
        path: "",
        element: <AgentsList />,
      },
      {
        path: ":id/ssh",
        element: <AgentTerminal />,
      },
      {
        path: ":id",
        element: <AgentDetail />,
      },
      {
        path: "create",
        element: <CreateAgent />,
      },
      {
        path: "edit/:id",
        element: <EditAgent />,
      },
    ],
  },
  { path: "/status/config", element: <Navigate to="/settings/status" replace /> },
  // 监控页面
  {
    path: "/monitors",
    children: [
      {
        path: "",
        element: <MonitorsList />,
      },
      {
        path: ":id",
        element: <MonitorDetail />,
      },
      {
        path: "create",
        element: <CreateMonitor />,
      },
      {
        path: "edit/:id",
        element: <EditMonitor />,
      },
    ],
  },
  { path: "/notifications", element: <Navigate to="/settings/notifications" replace /> },
  { path: "/users/*", element: <LegacyUsers /> },
  { path: "/profile", element: <Navigate to="/settings/profile" replace /> },
  {
    path: "/settings",
    element: <Settings />,
    children: [
      { index: true, element: <Navigate to="notifications" replace /> },
      { path: "notifications", element: <NotificationsConfig /> },
      { path: "status", element: <StatusPageConfig /> },
      { path: "profile", element: <UserProfile /> },
      { path: "users", element: <UsersList /> },
      { path: "users/create", element: <CreateUser /> },
      { path: "users/:id", element: <EditUser /> },
      { path: "backup", element: <Backups /> },
    ],
  },
];

// 公共路由
const publicRoutes: RouteObject[] = [
  {
    path: "/login",
    element: <Login />,
  },
  {
    path: "/register",
    element: <Register />,
  },
  {
    path: "*",
    element: <NotFound />,
  },
];

// 创建路由
const router = createBrowserRouter(
  [
    {
      errorElement: <PageError />,
      children: [
        {
          path: "/status/public/:userId",
          element: <AppTheme><PageOutlet /></AppTheme>,
          children: [{ index: true, element: <StatusPage /> }],
        },
        {
          element: <Layout><PageOutlet /></Layout>,
          children: [
            { element: <RequireSession />, children: protectedRoutes },
            ...publicRoutes,
          ],
        },
      ],
    },
  ],
  {
    future: {
      v7_relativeSplatPath: true,
      v7_fetcherPersist: true,
      v7_normalizeFormMethod: true,
      v7_partialHydration: true,
      v7_skipActionErrorRevalidation: true,
    },
  }
);

export default router;
