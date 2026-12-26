import { useEffect, useState } from "react";
import { useRouteError } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui";
import AppTheme from "@/components/AppTheme";
import LoadingSpinner from "@/components/LoadingSpinner";
import { isPreloadError } from "../update";

const retryKey = "luna:preload-retry";

export default function PageError() {
  const error = useRouteError();
  const { t } = useTranslation();
  const failedImport = isPreloadError(error);
  const [retrying, setRetrying] = useState(() => {
    if (!failedImport || !navigator.onLine) return false;
    try {
      return Date.now() - Number(sessionStorage.getItem(retryKey)) >= 60_000;
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (!retrying) return;
    const timer = window.setTimeout(() => {
      try {
        sessionStorage.setItem(retryKey, String(Date.now()));
        location.reload();
      } catch {
        setRetrying(false);
      }
    }, 800);
    return () => window.clearTimeout(timer);
  }, [retrying]);

  return (
    <AppTheme>
      <main className="grid min-h-dvh place-items-center p-5 text-center">
        {retrying ? (
          <div className="grid justify-items-center gap-3 text-sm text-muted-foreground" role="status">
            <LoadingSpinner />{t("app.loadRetry")}
          </div>
        ) : (
          <div className="grid justify-items-center gap-3" role="alert">
            <img src="/logo.svg" width={48} height={48} alt="LunaProbe" />
            <h1 className="text-xl font-semibold">{t("app.loadFailed")}</h1>
            {failedImport && <p className="text-sm text-muted-foreground">{t("app.loadHint")}</p>}
            <div className="mt-2 flex gap-3">
              <Button variant="secondary" asChild><a href="/">{t("app.openHome")}</a></Button>
              <Button onClick={() => location.reload()}><RefreshCw />{t("common.retry")}</Button>
            </div>
          </div>
        )}
      </main>
    </AppTheme>
  );
}
