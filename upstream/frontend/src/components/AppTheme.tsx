import type { ReactNode } from "react";
import { Theme } from "@radix-ui/themes";
import { useTheme } from "../providers/ThemeProvider";

interface AppThemeProps {
  children: ReactNode;
}

export default function AppTheme({ children }: AppThemeProps) {
  const { appearance } = useTheme();
  return (
    <Theme appearance={appearance} accentColor="teal" grayColor="slate" radius="large" className="app-theme">
      <div className="signal-grid" aria-hidden="true">
        {Array.from({ length: 8 }, (_, index) => <span key={index} />)}
      </div>
      {children}
    </Theme>
  );
}
