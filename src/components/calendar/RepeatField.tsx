import { useEffect } from "react";
import { format } from "date-fns";
import { Repeat as RepeatIcon } from "lucide-react";
import { Label } from "@/components/ui/label";
import { DateInput } from "@/components/ui/date-input";
import { dayKey, keyToDate } from "@/lib/workdays";
import { REPEAT_EVERY_OPTIONS, type RepeatInput } from "@/lib/repeat";
import { ChoiceChip } from "@/components/calendar/manpowerUi";

const WEEKDAYS: Array<{ day: number; label: string }> = [
  { day: 1, label: "Mon" },
  { day: 2, label: "Tue" },
  { day: 3, label: "Wed" },
  { day: 4, label: "Thu" },
  { day: 5, label: "Fri" },
];

// "Repeats" for person entries and department events. Layered like the
// times: a quiet "+ Repeat" until it's wanted, then how often, which
// weekdays (single-day items only) and an optional last date.
export default function RepeatField({
  value,
  onChange,
  firstDay,
  singleDay,
}: {
  value: RepeatInput | null;
  onChange: (next: RepeatInput | null) => void;
  firstDay: Date | null;
  singleDay: boolean;
}) {
  const firstWeekday = firstDay ? firstDay.getDay() : null;

  // A new first day moves a one-weekday repeat along with it.
  useEffect(() => {
    if (!value || firstWeekday == null) return;
    if (value.weekdays.length <= 1 && value.weekdays[0] !== firstWeekday) {
      onChange({ ...value, weekdays: [firstWeekday] });
    }
    // Only when the first day's weekday changes.
  }, [firstWeekday]);

  if (!value) {
    return (
      <button
        type="button"
        onClick={() =>
          onChange({
            everyWeeks: 1,
            weekdays: firstWeekday != null ? [firstWeekday] : [],
            until: null,
            skip: [],
          })
        }
        className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
      >
        + Repeat (every week, every 2 weeks…)
      </button>
    );
  }

  const toggleDay = (day: number) => {
    const has = value.weekdays.includes(day);
    const next = has ? value.weekdays.filter((d) => d !== day) : [...value.weekdays, day];
    if (next.length === 0) return; // at least one day
    onChange({ ...value, weekdays: next });
  };

  return (
    <div className="space-y-2 border-l-2 border-foreground/15 pl-3">
      <div className="flex items-center justify-between">
        <Label className="flex items-center gap-1.5">
          <RepeatIcon className="h-3.5 w-3.5" />
          Repeats
        </Label>
        <button
          type="button"
          onClick={() => onChange(null)}
          className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
        >
          Don't repeat
        </button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {REPEAT_EVERY_OPTIONS.map((n) => (
          <ChoiceChip
            key={n}
            selected={value.everyWeeks === n}
            onClick={() => onChange({ ...value, everyWeeks: n })}
          >
            {n === 1 ? "Every week" : `Every ${n} weeks`}
          </ChoiceChip>
        ))}
      </div>
      {singleDay ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="w-6 text-xs text-muted-foreground">on</span>
          {WEEKDAYS.map((w) => (
            <ChoiceChip
              key={w.day}
              selected={value.weekdays.includes(w.day)}
              onClick={() => toggleDay(w.day)}
            >
              {w.label}
            </ChoiceChip>
          ))}
        </div>
      ) : (
        firstDay && (
          <p className="text-xs text-muted-foreground">
            Starting on a {format(firstDay, "EEEE")} each time, like the first.
          </p>
        )
      )}
      <div className="flex items-center gap-2">
        <Label htmlFor="repeatUntil" className="w-24 shrink-0 text-xs font-normal text-muted-foreground">
          Until (optional)
        </Label>
        <DateInput
          id="repeatUntil"
          value={value.until ? dayKey(value.until) : ""}
          onChange={(v) => onChange({ ...value, until: v ? keyToDate(v) : null })}
          placeholder="keeps going"
          className="w-40"
        />
      </div>
    </div>
  );
}
