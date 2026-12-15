import { useState, useEffect } from "react";
import { useNavigate, useLocation, Link } from "react-router-dom"; // 导入 Link
import { Flex, Heading, Text } from "@radix-ui/themes";
import { Button, Card, Input } from "@/components/ui";
import { useAuth } from "../../providers/AuthProvider";
import { useTranslation } from "react-i18next";
import { getAllowNewUserRegistration } from "../../api/settings"; // 导入新的 API 函数

const Login = () => {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [showRegister, setShowRegister] = useState(false); // 新增状态

  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();

  // 检查是否有来自注册页面的消息
  useEffect(() => {
    // 检查是否允许注册
    const checkRegistrationStatus = async () => {
      try {
        const response = await getAllowNewUserRegistration();
        if (response.success) {
          setShowRegister(response.allow);
        }
      } catch (e) {
        console.error("检查注册状态失败", e);
      }
    };
    checkRegistrationStatus();

    if (location.state?.message) {
      setMessage(location.state.message);
    }
  }, [location.state]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setIsLoading(true);

    try {
      const result = await login({ username, password });
      if (result.success) {
        navigate("/dashboard");
      } else {
        setError(result.message);
      }
    } catch (err: any) {
      setError(err.message || t("login.error"));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Card>
      <Flex direction="column" gap="5">
        <img src="/logo.svg" width="56" height="56" alt="LunaProbe" className="mx-auto" />
        <Heading align="center" size="6">
          {t("login.title")}
        </Heading>

        {message && (
          <Text color="green" align="center">
            {message}
          </Text>
        )}

        {error && (
          <Text color="red" align="center">
            {error}
          </Text>
        )}

        <form onSubmit={handleSubmit}>
          <Flex direction="column" gap="4">
            <label className="grid gap-2 text-sm font-medium">
              {t("login.username")}
              <Input
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
              />
            </label>
            <label className="grid gap-2 text-sm font-medium">
              {t("login.password")}
              <Input
                autoComplete="current-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </label>

            <Button type="submit" disabled={isLoading}>
              {isLoading ? t("common.loading") : t("login.button")}
            </Button>
          </Flex>
        </form>

        {/* 新增：根据设置显示注册链接 */}
        {showRegister && (
          <Text align="center" size="2" className="mt-4">
            {t("login.registerLink")}{" "}
            <Link
              to="/register"
              className="font-medium text-primary hover:underline"
            >
              {t("navbar.register")}
            </Link>
          </Text>
        )}
      </Flex>
    </Card>
  );
};

export default Login;
