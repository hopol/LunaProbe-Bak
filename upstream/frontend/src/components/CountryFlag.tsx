// Resolve URLs at build time without bundling the SVG data into JavaScript.
const flags = import.meta.glob<string>("/node_modules/flag-icons/flags/4x3/??.svg", {
  eager: true,
  import: "default",
  query: "?no-inline",
});

interface CountryFlagProps {
  code?: string;
}

export default function CountryFlag({ code }: CountryFlagProps) {
  if (!code) return null;
  const src = flags[`/node_modules/flag-icons/flags/4x3/${code.toLowerCase()}.svg`];
  if (!src) return null;

  return (
    <img
      src={src}
      alt=""
      width={16}
      height={12}
      loading="lazy"
      className="inline-block h-3 w-4 shrink-0 rounded-[2px] align-middle ring-1 ring-foreground/10"
    />
  );
}
