import { Monitor, Moon, Sun } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useTheme } from "../providers/ThemeProvider";
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem,
} from "./ui";

const icons = { light: Sun, dark: Moon, system: Monitor };

export default function ThemeSelector() {
  const { mode, setMode } = useTheme();
  const { t } = useTranslation();
  const CurrentIcon = icons[mode];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={t("nav.theme")} title={t("nav.theme")}
        className="grid size-9 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground">
        <CurrentIcon size={18} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup value={mode} onValueChange={value => setMode(value as keyof typeof icons)}>
          {Object.entries(icons).map(([key, Icon]) => (
            <DropdownMenuRadioItem key={key} value={key}>
              <Icon />{t("theme." + key)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
