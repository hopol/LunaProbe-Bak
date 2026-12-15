import { type ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { Trash2 } from "lucide-react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogTitle, AlertDialogTrigger,
  buttonVariants,
} from "./ui";

interface DeleteDialogProps {
  children?: ReactElement;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  title?: string;
  name?: string;
  description: string;
  busy?: boolean;
  onConfirm: () => void;
}

export default function DeleteDialog({
  children, open, onOpenChange, title, name, description, busy, onConfirm,
}: DeleteDialogProps) {
  const { t } = useTranslation();
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      {children && <AlertDialogTrigger asChild>{children}</AlertDialogTrigger>}
      <AlertDialogContent>
        <AlertDialogTitle>
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-destructive/10 text-destructive">
            <Trash2 size={18} />
          </span>
          {title ?? t("common.deleteConfirmation")}
        </AlertDialogTitle>
        <AlertDialogDescription className="leading-relaxed">
          {name && <strong className="mb-1 block font-semibold text-foreground">{name}</strong>}
          {description}
        </AlertDialogDescription>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
          <AlertDialogAction
            disabled={busy}
            className={buttonVariants({ variant: "destructive" })}
            onClick={event => {
              // Controlled dialogs close when their request finishes.
              if (open !== undefined) event.preventDefault();
              onConfirm();
            }}
          >
            {busy ? t("common.deleting") : t("common.delete")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
