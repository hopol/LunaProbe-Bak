import { useTranslation } from "react-i18next";

interface LoadingSpinnerProps {
  size?: number;
}

export default function LoadingSpinner({ size = 48 }: LoadingSpinnerProps) {
  const { t } = useTranslation();
  return (
    <span role="status" className="luna-loader inline-grid shrink-0 place-items-center text-primary">
      <svg aria-hidden="true" width={size} height={size} viewBox="0 0 48 48" fill="none">
        <circle cx="24" cy="24" r="20" stroke="currentColor" strokeDasharray="1 4" strokeLinecap="round" opacity=".35" />
        <path fill="currentColor" d="M25 13a11 11 0 1 0 10 15 10 10 0 0 1-10-15Z" />
        <path fill="currentColor" d="m30 14 1.3 3.7L35 19l-3.7 1.3L30 24l-1.3-3.7L25 19l3.7-1.3Z" />
        <g className="luna-orbit">
          <path d="M4 24A20 20 0 0 1 24 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          <circle cx="24" cy="4" r="4" fill="currentColor" opacity=".23" />
          <circle cx="24" cy="4" r="2.2" fill="currentColor" />
        </g>
      </svg>
      <span className="sr-only">{t("common.loading")}</span>
    </span>
  );
}
