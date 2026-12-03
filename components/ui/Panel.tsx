import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

interface PanelProps {
  title: string;
  icon?: LucideIcon;
  actions?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** Shared editor panel: a header bar plus a scrollable body. */
export function Panel({ title, icon: Icon, actions, className = "", children }: PanelProps) {
  return (
    <section className={`flex min-h-0 flex-col bg-ed-panel ${className}`}>
      <header className="flex h-7 shrink-0 items-center gap-1.5 border-b border-ed-border bg-ed-header px-2 text-ed-text">
        {Icon && <Icon size={13} className="text-ed-muted" />}
        <h2 className="text-[11px] font-medium uppercase tracking-wide">{title}</h2>
        <div className="ml-auto flex items-center gap-1">{actions}</div>
      </header>
      <div className="min-h-0 flex-1 overflow-auto">{children}</div>
    </section>
  );
}
