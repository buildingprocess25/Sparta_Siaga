import type { ReactNode } from "react";
import { X } from "lucide-react";

export interface MapCardAction {
  label: string;
  onClick: () => void;
}

/**
 * Shared frame for every card that opens on the map (branch, earthquake, flood):
 * header with type icon, title and close, a body, and at most one primary action.
 */
export function MapCardFrame({
  icon,
  eyebrow,
  title,
  onClose,
  children,
  action,
}: {
  icon: ReactNode;
  eyebrow?: string;
  title: string;
  onClose?: () => void;
  children: ReactNode;
  action?: MapCardAction;
}) {
  return (
    <div className="w-[min(320px,calc(100vw-48px))] rounded-lg border border-border bg-card text-card-foreground shadow-sm">
      <div className="flex items-start gap-2 border-b border-border p-3">
        <span className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden="true">
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          {eyebrow && <p className="text-label font-medium text-muted-foreground">{eyebrow}</p>}
          <h3 className="text-title font-semibold leading-snug text-foreground">{title}</h3>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="-m-1 inline-flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none lg:size-8"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        )}
      </div>
      <div className="space-y-2 p-3 text-body">{children}</div>
      {action && (
        <div className="p-3 pt-0">
          <button
            type="button"
            onClick={action.onClick}
            className="inline-flex h-11 w-full items-center justify-center rounded-lg bg-primary px-3 text-body font-medium text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none motion-reduce:transition-none lg:h-9"
          >
            {action.label}
          </button>
        </div>
      )}
    </div>
  );
}

/** Label/value row used inside map cards. */
export function MapCardRow({ label, value, valueClassName }: { label: string; value: ReactNode; valueClassName?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-muted-foreground">{label}</span>
      <span className={`font-mono font-medium text-foreground ${valueClassName ?? ""}`}>{value}</span>
    </div>
  );
}
