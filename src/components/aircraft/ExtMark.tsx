import { cn } from "@/lib/utils";

// The one marker that says "external (customer) aircraft" wherever a tail
// appears outside the External tab itself — calendar rows, dialogs, queues.
// Solid violet so it never reads as a severity or a status.
export default function ExtMark({
  className,
  title = "External aircraft — not part of the own fleet",
}: {
  className?: string;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex shrink-0 items-center bg-ext-fill px-1 py-px font-sans text-[8px] font-bold uppercase leading-none tracking-spec text-ext-fill-foreground",
        className,
      )}
    >
      Ext
    </span>
  );
}
