import { useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  LayoutGrid,
  Tv,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { presenterRemote, usePresenterLink } from "@/lib/presenterLink";
import { useMeetingMark } from "@/lib/newSinceMeeting";
import { useAuth } from "@/context/AuthContext";
import MeetingDoneDialog from "@/components/overview/MeetingDoneDialog";

// The laptop's remote for the production-meeting presenter. Floats in the
// corner of every tracker page while a presenter window is open, so the TV
// can be moved on without leaving whatever is being edited. Sits under the
// dialogs (z-40), so it never covers a form being filled in.
export default function PresenterRemote() {
  const link = usePresenterLink();
  const { isViewer } = useAuth();
  if (!link.connected) return null;

  return (
    <div className="fixed bottom-4 right-4 z-40 flex items-stretch border border-primary bg-primary text-primary-foreground shadow-dialog print:hidden">
      <span
        className="inline-flex items-center gap-1.5 border-r border-primary-foreground/20 px-2.5 text-[10px] font-bold uppercase tracking-spec text-primary-foreground/80"
        title="A presenter window is open — this remote moves it"
      >
        <span className="relative inline-flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent opacity-60" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-accent" />
        </span>
        <Tv className="h-3.5 w-3.5" />
        On TV
      </span>
      <RemoteBtn title="Previous aircraft" onClick={presenterRemote.prev}>
        <ChevronLeft className="h-4 w-4" />
      </RemoteBtn>
      <span className="inline-flex min-w-[118px] items-center justify-center gap-2 px-3 py-1.5">
        {link.tail ? (
          <>
            <span className="font-mono text-[13px] font-bold tracking-stamp">
              {link.tail}
            </span>
            <span className="font-mono text-[10px] tabular-nums text-primary-foreground/60">
              {link.position}/{link.total}
            </span>
          </>
        ) : (
          <span className="text-[10px] font-bold uppercase tracking-spec">
            Fleet board
          </span>
        )}
      </span>
      <RemoteBtn title="Next aircraft" onClick={presenterRemote.next}>
        <ChevronRight className="h-4 w-4" />
      </RemoteBtn>
      <RemoteBtn
        title="Show the fleet board"
        onClick={() => presenterRemote.goTo(null)}
        active={link.tail == null}
      >
        <LayoutGrid className="h-3.5 w-3.5" />
      </RemoteBtn>
      {!isViewer && <MeetingDoneButton />}
      <RemoteBtn title="Close the presenter window" onClick={presenterRemote.close}>
        <X className="h-3.5 w-3.5" />
      </RemoteBtn>
    </div>
  );
}

// "Meeting done" on the remote — same as the Overview header button: clears
// every NEW marker once the meeting is over.
function MeetingDoneButton() {
  const mark = useMeetingMark();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        title="The production meeting is over — clear every NEW marker"
        onClick={() => setOpen(true)}
        disabled={!mark.loaded}
        className="inline-flex items-center gap-1.5 border-l border-primary-foreground/20 px-3 text-[10px] font-bold uppercase tracking-spec transition-colors hover:bg-primary-foreground/15 disabled:opacity-50"
      >
        <ClipboardCheck className="h-3.5 w-3.5" />
        Meeting done
      </button>
      <MeetingDoneDialog
        open={open}
        mark={mark}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

function RemoteBtn({
  title,
  onClick,
  active = false,
  children,
}: {
  title: string;
  onClick: () => void;
  active?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className={cn(
        "inline-flex w-9 items-center justify-center border-l border-primary-foreground/20 transition-colors hover:bg-primary-foreground/15",
        active && "bg-primary-foreground/15",
      )}
    >
      {children}
    </button>
  );
}
