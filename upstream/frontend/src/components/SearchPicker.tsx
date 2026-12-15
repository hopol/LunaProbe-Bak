import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Popover } from "@radix-ui/themes";
import { Check, ChevronDown, Plus, Search } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";

interface Choice {
  value: string;
  label: string;
  prefix?: ReactNode;
  detail?: string;
  description?: string;
}

interface SearchPickerProps {
  label: string;
  value: string;
  options: Choice[];
  onChange: (value: string) => void;
  create?: { label: string; normalize: (input: string) => string; maxLength?: number };
  icon?: ReactNode;
  className?: string;
  onOpenChange?: (open: boolean) => void;
}

export default function SearchPicker({
  label, value, options, onChange, create, icon, className, onOpenChange,
}: SearchPickerProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [index, setIndex] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const selected = options.find(option => option.value === value);
  const newValue = create?.normalize(query);
  const search = (newValue || query.trim()).toLowerCase();
  const choices: Choice[] = [];
  if (open) {
    for (const option of options) {
      if (!search) {
        choices.push(option);
        continue;
      }
      const value = option.value.toLowerCase();
      const label = option.label.toLowerCase();
      // An exact country code should win over names containing the same letters.
      if (value === search || label === search) choices.unshift(option);
      else if (value.includes(search) || label.includes(search) ||
        option.description?.toLowerCase().includes(search) || option.detail?.toLowerCase().includes(search)) {
        choices.push(option);
      }
    }
  }
  const canCreate = create && newValue && !options.some(option => option.value === newValue);
  if (canCreate) {
    const option = { value: newValue, label: create.label + " · " + newValue, prefix: <Plus /> };
    if (creating) choices.unshift(option);
    else choices.push(option);
  }
  const active = Math.min(index, choices.length - 1);

  function toggle(next: boolean) {
    setOpen(next);
    setQuery("");
    setCreating(false);
    setIndex(Math.max(0, options.findIndex(option => option.value === value)));
    onOpenChange?.(next);
  }

  function choose(option: Choice) {
    onChange(option.value);
    toggle(false);
  }

  useEffect(() => {
    if (open && active >= 0) {
      const frame = requestAnimationFrame(() => {
        const option = document.getElementById(listId + active);
        const list = option?.parentElement;
        if (!option || !list) return;
        const offset = option.getBoundingClientRect().top - list.getBoundingClientRect().top;
        if (offset < 0) list.scrollTop += offset;
        else if (offset + option.offsetHeight > list.clientHeight) {
          list.scrollTop += offset + option.offsetHeight - list.clientHeight;
        }
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [open, active, listId, query]);

  return (
    <Popover.Root open={open} onOpenChange={toggle}>
      <Popover.Trigger>
        <button type="button" aria-label={label + (selected ? ": " + selected.label : "")}
          className={cn("luna-picker w-full", className)}
          onKeyDown={event => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              toggle(true);
            }
          }}>
          {icon ?? selected?.prefix}
          <span className="truncate">{selected?.label ?? (value || label)}</span>
          <ChevronDown className="luna-caret" />
        </button>
      </Popover.Trigger>
      <Popover.Content className="luna-menu" aria-label={label} sideOffset={6} collisionPadding={10}
        onOpenAutoFocus={event => {
          event.preventDefault();
          input.current?.focus({ preventScroll: true });
        }}>
        <div className="flex shrink-0 items-center gap-2 border-b px-3">
          <Search size={16} className="text-muted-foreground" />
          <input ref={input} role="combobox" aria-expanded="true" aria-controls={listId}
            aria-activedescendant={active >= 0 ? listId + active : undefined}
            aria-label={label} aria-autocomplete="list" autoComplete="off"
            className="h-11 min-w-0 grow bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-sm"
            placeholder={creating ? create?.label : t("common.search")} maxLength={create?.maxLength}
            value={query} onChange={event => { setQuery(event.target.value); setIndex(0); }}
            onKeyDown={event => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === "Enter") {
                event.preventDefault();
                if (choices[active] && (!creating || newValue)) choose(choices[active]);
              } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                const step = event.key === "ArrowDown" ? 1 : -1;
                if (choices.length) setIndex((active + step + choices.length) % choices.length);
              }
            }} />
        </div>
        <div id={listId} role="listbox" aria-label={label} className="min-h-0 overflow-y-auto overscroll-contain p-1.5">
          {choices.map((option, i) => (
            <div key={option.value} id={listId + i} role="option" aria-selected={option.value === value}
              data-highlighted={active === i ? "" : undefined} className="luna-choice"
              onPointerMove={event => {
                if (event.pointerType === "mouse" && active !== i) setIndex(i);
              }}
              onMouseDown={event => event.preventDefault()} onClick={() => choose(option)}>
              {option.prefix}
              <span className="min-w-0 flex-1">
                {option.label}
                {option.description && <span className="block truncate text-xs text-muted-foreground">{option.description}</span>}
              </span>
              {option.detail && <span className="text-xs text-muted-foreground">{option.detail}</span>}
              {option.value === value && <Check className="text-primary" />}
            </div>
          ))}
          {!choices.length && <p role="status" className="p-3 text-center text-muted-foreground">{t("picker.none")}</p>}
        </div>
        {create && !search && !creating && (
          <div className="shrink-0 border-t p-1.5">
            <button type="button" className="luna-choice w-full text-primary hover:bg-accent"
              onClick={() => { setCreating(true); setIndex(0); input.current?.focus(); }}>
              <Plus />{create.label}
            </button>
          </div>
        )}
      </Popover.Content>
    </Popover.Root>
  );
}
