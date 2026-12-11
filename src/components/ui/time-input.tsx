import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { Input } from "./input";

type Props = {
  id?: string;
  // "HH:MM" (24-hour) — "" when empty or incomplete.
  value: string;
  onChange: (hhmm: string) => void;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
};

// Keep digits only and slot the colon in: "0830" → "08:30", "8" → "8".
function maskHm(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}:${digits.slice(2)}`;
}

export function parseHm(text: string): { h: number; m: number } | null {
  const m = /^(\d{2}):(\d{2})$/.exec(text);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return { h, m: min };
}

// Companion to DateInput: the browser's own time field follows the OS
// language (a US-English machine shows AM/PM), so this one is always typed
// and shown as 24-hour HH:MM in the mono readout font.
export function TimeInput({
  id,
  value,
  onChange,
  required,
  disabled,
  className,
  "aria-label": ariaLabel,
}: Props) {
  const [text, setText] = useState(value);
  const ref = useRef<HTMLInputElement>(null);
  const parsed = parseHm(text);

  // Follow outside changes (prefill / reset) without clobbering a half-typed
  // entry, which reports "" upward while incomplete.
  useEffect(() => {
    if (value !== (parsed ? text : "")) setText(value);
  }, [value]);

  // Block form submit on a partial or impossible time.
  useEffect(() => {
    ref.current?.setCustomValidity(
      text !== "" && !parsed ? "Enter a time as HH:MM (24-hour)" : "",
    );
  }, [text, parsed]);

  const update = (next: string) => {
    setText(next);
    onChange(parseHm(next) ? next : "");
  };

  return (
    <Input
      ref={ref}
      id={id}
      value={text}
      onChange={(e) => update(maskHm(e.target.value))}
      onBlur={() => {
        // "8" or "830" on leaving the field → "08:00" / "08:30".
        const digits = text.replace(/\D/g, "");
        if (digits.length === 1 || digits.length === 2) update(`${digits.padStart(2, "0")}:00`);
        else if (digits.length === 3) update(`0${digits[0]}:${digits.slice(1)}`);
      }}
      placeholder="HH:MM"
      inputMode="numeric"
      spellCheck={false}
      autoComplete="off"
      required={required}
      disabled={disabled}
      aria-label={ariaLabel}
      className={cn(
        "font-mono tabular-nums placeholder:text-muted-foreground/50",
        className,
      )}
    />
  );
}
