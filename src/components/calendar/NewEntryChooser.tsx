import type { ComponentType } from "react";
import { CalendarRange, Plane, UserRound } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export type NewEntryKind = "booking" | "person" | "dept";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChoose: (kind: NewEntryKind) => void;
  // People entries need the people list — hidden until it exists.
  peopleReady: boolean;
};

// The one "+ New" button for anyone unsure where to click: three big,
// plainly named choices.
export default function NewEntryChooser({ open, onOpenChange, onChoose, peopleReady }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>What are you adding?</DialogTitle>
          <DialogDescription>
            Tip: you can also click straight into the calendar — on a tail's
            row, a person's row or the department row — and the day is filled
            in for you.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-3 gap-3">
          <Tile
            icon={Plane}
            title="Aircraft in the hangar"
            text="Book a hangar visit"
            tone="border-hangar-edge bg-hangar-bg/50 text-hangar-fg hover:bg-hangar-bg"
            onClick={() => onChoose("booking")}
          />
          <Tile
            icon={UserRound}
            title="Someone away or a note"
            text="Off work, sick, course, late start…"
            tone="border-away-edge bg-away-bg/60 text-away-fg hover:bg-away-bg"
            onClick={() => onChoose("person")}
            disabled={!peopleReady}
            disabledText="Add people first (People → Manage)"
          />
          <Tile
            icon={CalendarRange}
            title="Department event"
            text="Audit, meeting, visit"
            tone="border-dept-edge bg-dept-bg/60 text-dept-fg hover:bg-dept-bg"
            onClick={() => onChoose("dept")}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Tile({
  icon: Icon,
  title,
  text,
  tone,
  onClick,
  disabled,
  disabledText,
}: {
  icon: ComponentType<{ className?: string }>;
  title: string;
  text: string;
  tone: string;
  onClick: () => void;
  disabled?: boolean;
  disabledText?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`flex min-h-[8rem] flex-col items-start gap-2 border p-3 text-left transition-colors disabled:pointer-events-none disabled:opacity-45 ${tone}`}
    >
      <Icon className="h-5 w-5" />
      <span className="font-display text-base font-medium leading-tight">{title}</span>
      <span className="text-xs opacity-80">{disabled && disabledText ? disabledText : text}</span>
    </button>
  );
}
