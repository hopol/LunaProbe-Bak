import React, {
  createContext,
  useContext,
  useState,
  useLayoutEffect,
  ReactNode,
} from "react";
import {
  login as apiLogin,
  register as apiRegister,
} from "../api/auth";
import { getAllowNewUserRegistration } from "../api/settings";
import api from "../api/client";
import {
  User,
  LoginRequest,
  RegisterRequest,
  AuthContextType,
} from "../types";
import { useTranslation } from "react-i18next";

const AuthContext = createContext<AuthContextType | undefined>(undefined);

interface Session {
  token: string;
  user: User;
}

// 首次渲染就选定页面布局，授权仍由服务端检查。
function readSession(): Session | null {
  try {
    const token = localStorage.getItem("token");
    const stored = localStorage.getItem("user");
    if (!token || !stored) return null;
    const user = JSON.parse(stored);
    if (!Number.isInteger(user?.id) || typeof user.username !== "string") return null;
    return { token, user };
  } catch {
    return null;
  }
}

export const AuthProvider: React.FC<{ children: ReactNode }> = ({
  children,
}) => {
  const [session, setSession] = useState(readSession);
  const { t } = useTranslation();

  // 子页面首次请求会在 useEffect 中发出，需先注册响应拦截器。
  useLayoutEffect(() => {
    // 并发请求过期时只结束对应会话，由路由切换到登录页，不重新加载整个应用。
    const interceptor = api.interceptors.response.use(undefined, error => {
      if (error.response?.status === 401 && error.config?.url !== "/api/auth/login") {
        const token = localStorage.getItem("token");
        if (!token || error.config?.headers?.Authorization === `Bearer ${token}`) {
          localStorage.removeItem("token");
          localStorage.removeItem("user");
          setSession(null);
        }
      }
      return Promise.reject(error);
    });
    return () => api.interceptors.response.eject(interceptor);
  }, []);

  const login = async (data: LoginRequest) => {
    try {
      const response = await apiLogin(data);
      if (response.success && response.token && response.user) {
        localStorage.setItem("token", response.token);
        localStorage.setItem("user", JSON.stringify(response.user));
        setSession({ token: response.token, user: response.user });
      }
      return { success: response.success, message: response.message };
    } catch (error) {
      console.error(t("auth.error.login"), error);
      return { success: false, message: t("login.error.tryAgain") };
    }
  };

  const register = async (data: RegisterRequest) => {
    try {
      // 客户端再次检查是否允许注册
      const allowResponse = await getAllowNewUserRegistration();
      if (!allowResponse.success || !allowResponse.allow) {
          return { success: false, message: t('register.disabled') };
      }
      const response = await apiRegister(data);
      return { success: response.success, message: response.message };
    } catch (error) {
      console.error(t("auth.error.register"), error);
      return { success: false, message: t("register.error.tryAgain") };
    }
  };

  const logout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    setSession(null);
    window.location.href = "/login";
  };

  return (
    <AuthContext.Provider
      value={{
        user: session?.user ?? null,
        token: session?.token ?? null,
        isAuthenticated: !!session,
        login,
        register,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};
