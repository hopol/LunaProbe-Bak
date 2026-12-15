import { useTranslation } from "react-i18next";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectSeparator,
  SelectValue,
  SelectGroup,
} from "./ui";

// 状态码选项定义
const statusGroups = [
  {
    range: 2,
    color: "bg-emerald-500",
    codes: [
      { label: "OK", value: 200 },
      { label: "Created", value: 201 },
      { label: "No Content", value: 204 },
    ],
  },
  {
    range: 3,
    color: "bg-sky-500",
    codes: [
      { label: "Moved Permanently", value: 301 },
      { label: "Found", value: 302 },
      { label: "Not Modified", value: 304 },
    ],
  },
  {
    range: 4,
    color: "bg-amber-500",
    codes: [
      { label: "Bad Request", value: 400 },
      { label: "Unauthorized", value: 401 },
      { label: "Forbidden", value: 403 },
      { label: "Not Found", value: 404 },
    ],
  },
  {
    range: 5,
    color: "bg-rose-500",
    codes: [
      { label: "Internal Server Error", value: 500 },
      { label: "Bad Gateway", value: 502 },
      { label: "Service Unavailable", value: 503 },
      { label: "Gateway Timeout", value: 504 },
    ],
  },
];

interface StatusCodeSelectProps {
  value: number | string;
  onChange: (value: number) => void;
  name?: string;
  required?: boolean;
}

export default function StatusCodeSelect({
  value,
  onChange,
  name = "expectedStatus",
  required = false,
}: StatusCodeSelectProps) {
  const { t } = useTranslation();
  return (
    <Select name={name} value={String(value)} onValueChange={code => onChange(Number(code))} required={required}>
      <SelectTrigger className="w-full" aria-label={t("monitor.form.expectedStatus")}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {statusGroups.map(({ range, codes, color }, index) => (
          <SelectGroup key={range}>
            {index > 0 && <SelectSeparator />}
            <SelectLabel className="flex items-center gap-2">
              <span className={"size-1.5 rounded-full " + color} />
              {t("picker.http." + range)}
            </SelectLabel>
            <SelectItem value={String(range)}>
              <span className="mr-3 font-semibold tabular-nums">{range}xx</span>
              {t("picker.anyCode")}
            </SelectItem>
            {codes.map(code => (
              <SelectItem key={code.value} value={String(code.value)}>
                <span className="mr-3 font-semibold tabular-nums">{code.value}</span>
                {code.label}
              </SelectItem>
            ))}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  );
}
