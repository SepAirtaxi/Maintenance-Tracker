import { cn } from "@/lib/utils";

// A hangar booking marked "Option": a visit agreed with OPS at the
// production meeting that may still move. It counts as booked like any other
// — the tag only says it can change. The block itself gets a dashed edge
// (OPTION_EDGE), which still shows when the block is too short for text.
export const OPTION_TITLE = "Option — agreed with OPS, may still change";
export const OPTION_EDGE = "border-dashed";

export function OptionTag({ className }: { className?: string }) {
  return (
    <span
      title={OPTION_TITLE}
      className={cn(
        "inline-flex shrink-0 items-center border border-dashed border-current px-1 text-[9px] font-bold uppercase leading-[14px] tracking-spec",
        className,
      )}
    >
      Option
    </span>
  );
}
