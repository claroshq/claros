/** Small pieces shared by the integration cards (Integrate, Getting started, Settings, API keys). */
import type { ElementType } from "react";

export function formatTimestamp(iso: string | null): string {
  if (!iso) return "never";
  return new Date(iso).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "medium",
  });
}

export function SectionHeading({
  icon: Icon,
  title,
}: {
  icon: ElementType;
  title: string;
}) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-accent-soft text-accent-text">
        <Icon size={16} strokeWidth={1.5} />
      </span>
      <h2 className="text-heading font-semibold tracking-[-0.015em] text-foreground">
        {title}
      </h2>
    </div>
  );
}
