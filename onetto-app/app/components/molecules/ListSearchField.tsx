import { Search } from "lucide-react";

export default function ListSearchField({
  label,
  placeholder,
  value,
  onChange,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex min-h-11 w-full max-w-md items-center gap-2 rounded-ui-control border border-ui-border bg-ui-surface px-3 shadow-ui-card focus-within:ring-2 focus-within:ring-primary/30">
      <Search className="h-4 w-4 shrink-0 text-ui-secondary" aria-hidden="true" />
      <span className="sr-only">{label}</span>
      <input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        maxLength={100}
        placeholder={placeholder}
        className="min-w-0 flex-1 bg-transparent py-2.5 text-sm text-ui-text outline-none placeholder:text-ui-secondary"
      />
    </label>
  );
}
