import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

// A panel that drops below its trigger and closes on a click outside or
// Escape — the same hand-built pattern as the stage menu on ProjectCard.
// Everything inside the wrapper (trigger, chips) counts as "inside".

export function Popover({
  open,
  onOpenChange,
  trigger,
  children,
  align = "left",
  className,
  panelClassName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: React.ReactNode;
  children: React.ReactNode;
  align?: "left" | "right";
  className?: string;
  panelClassName?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onOpenChange(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onOpenChange(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onOpenChange]);

  return (
    <div ref={ref} className={cn("relative", className)}>
      {trigger}
      {open && (
        <div
          className={cn(
            "absolute top-full z-30 mt-1 border border-foreground/30 bg-card shadow-dialog",
            align === "right" ? "right-0" : "left-0",
            panelClassName,
          )}
        >
          {children}
        </div>
      )}
    </div>
  );
}
