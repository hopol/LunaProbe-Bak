import { createContext, Suspense, useContext, useLayoutEffect, useState } from "react";
import { Outlet } from "react-router-dom";
import LoadingSpinner from "./LoadingSpinner";

const PendingContext = createContext<((pending: boolean) => void) | null>(null);

// 路由模块和首批数据先后就绪时，复用同一个动画节点，避免重启动画或改变位置。
export function PagePending() {
  const setPending = useContext(PendingContext);
  useLayoutEffect(() => {
    setPending?.(true);
    return () => setPending?.(false);
  }, [setPending]);
  return null;
}

export default function PageOutlet() {
  const [pending, setPending] = useState(false);
  return (
    <PendingContext.Provider value={setPending}>
      <Suspense fallback={<PagePending />}>
        <Outlet />
      </Suspense>
      {pending && (
        <div className="grid min-h-[45dvh] place-items-center">
          <LoadingSpinner />
        </div>
      )}
    </PendingContext.Provider>
  );
}
