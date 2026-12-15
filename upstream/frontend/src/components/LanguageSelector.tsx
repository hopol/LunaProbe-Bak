import { Languages } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useLanguage } from "../providers/LanguageProvider";
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem,
} from "./ui";

export default function LanguageSelector() {
  const { currentLanguage, changeLanguage, availableLanguages } = useLanguage();
  const { t } = useTranslation();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={t("nav.language")} title={t("nav.language")}
        className="grid size-9 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground">
        <Languages size={18} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup value={currentLanguage} onValueChange={changeLanguage}>
          {availableLanguages.map(lang => (
            <DropdownMenuRadioItem key={lang.code} value={lang.code}>
              <span lang={lang.code}>{lang.name}</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
