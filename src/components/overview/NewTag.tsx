import { cn } from "@/lib/utils";

// Small solid "NEW" tag — this event, defect or note was added since the last
// production meeting. Raspberry `new-*` ink, so it never reads as a severity
// or as a note. Clears for everyone when "Meeting done" is pressed.
export function NewTag({
  className,
  title = "Added since the last production meeting",
}: {
  className?: string;
  title?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center bg-new-fill px-1 py-px text-[9px] font-bold uppercase leading-none tracking-spec text-new-fill-foreground",
        className,
      )}
      title={title}
    >
      New
    </span>
  );
}
