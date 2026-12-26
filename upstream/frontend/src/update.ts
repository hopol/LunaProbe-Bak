import { toast } from "sonner";
import i18n from "./i18n/config";

// 保留原始异常给路由错误边界。阻止 Vite 抛错会让 React.lazy 收到空模块。
let preloadError: unknown;
window.addEventListener("vite:preloadError", event => {
  preloadError = event.payload;
});

export function isPreloadError(error: unknown) {
  return error != null && error === preloadError;
}

// 只注销月探旧版在根路径注册的 Worker，保留其他应用的缓存和登录数据。
async function retireLegacyWorker() {
  if (!("serviceWorker" in navigator)) return;
  const registration = await navigator.serviceWorker.getRegistration("/");
  const worker = registration?.active ?? registration?.waiting ?? registration?.installing;
  if (!registration || worker?.scriptURL !== location.origin + "/sw.js") return;
  const removed = await registration.unregister();
  if (!removed || !("caches" in window)) return;
  const names = await caches.keys();
  const legacy = names.filter(name =>
    name.startsWith("workbox-precache-") && name.endsWith("-" + registration.scope)
  );
  await Promise.all(legacy.map(name => caches.delete(name)));
}

if (import.meta.env.PROD) {
  void retireLegacyWorker().catch(() => { /* 浏览器可能禁止访问站点存储。 */ });

  // 直接核对首页的入口文件，避免为版本检查下载整套静态资源。
  const entry = document.querySelector<HTMLScriptElement>('script[type="module"][src]');
  let lastCheck = Date.now();
  let updateFound = false;
  async function checkForUpdate() {
    if (!entry || updateFound || document.hidden || !navigator.onLine || Date.now() - lastCheck < 60_000) return;
    lastCheck = Date.now();
    try {
      const response = await fetch("/", { cache: "no-store" });
      if (!response.ok) return;
      const html = await response.text();
      const latest = html.match(/<script\b[^>]*\bsrc="(\/assets\/index-[\w-]+\.js)"/)?.[1];
      if (!latest || latest === new URL(entry.src).pathname) return;
    } catch {
      return;
    }

    updateFound = true;
    // 仅自动刷新只读视图，保留正在编辑的内容和 SSH 会话。
    if (/^\/(dashboard|status\/public\/\d+)?\/?$/.test(location.pathname)
        && !document.querySelector('[role="dialog"]')) {
      location.reload();
    } else {
      toast(i18n.t("app.updated"), {
        duration: Infinity,
        action: { label: i18n.t("app.reload"), onClick: () => location.reload() },
      });
    }
  }

  document.addEventListener("visibilitychange", checkForUpdate);
  window.setInterval(checkForUpdate, 15 * 60_000);
}
