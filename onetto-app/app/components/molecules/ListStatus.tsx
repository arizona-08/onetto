import type { ReactNode } from "react";

export default function ListStatus({
  icon,
  message,
  onRetry,
}: {
  icon: ReactNode;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-3 px-5 py-10 text-center text-sm text-ui-secondary">
      {icon}
      <p>{message}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary">
          Réessayer
        </button>
      )}
    </div>
  );
}
