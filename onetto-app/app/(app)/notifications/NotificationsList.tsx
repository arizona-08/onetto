import type { AppNotification } from "@/lib/notifications/notifications";

export default function NotificationsList({
  items,
  onOpen,
}: {
  items: AppNotification[];
  onOpen: (item: AppNotification) => void;
}) {
  return (
    <div className="space-y-3">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => onOpen(item)}
          className={`w-full rounded-ui-card border p-4 text-left shadow-ui-card transition-colors hover:border-primary/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${item.readAt ? "border-ui-border bg-ui-surface" : "border-primary/30 bg-primary/5"}`}
        >
          <div className="flex items-start justify-between gap-3">
            <p className="font-semibold text-ui-text">{item.title}</p>
            {!item.readAt && <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-primary" aria-label="Non lue" />}
          </div>
          <p className="mt-1 text-sm text-ui-secondary">{item.message}</p>
          <p className="mt-2 text-xs text-ui-secondary">{new Date(item.createdAt).toLocaleString("fr-FR")}</p>
        </button>
      ))}
    </div>
  );
}
