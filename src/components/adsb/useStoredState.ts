import { useEffect, useState } from "react";

// A view setting remembered in the browser. "local" survives restarts (a
// personal preference); "session" lasts while the tab is open (filters, so
// coming back from a record page finds the library as it was left).
export function useStoredState<T>(
  key: string,
  initial: T,
  storage: "local" | "session" = "local",
  valid: (v: unknown) => boolean = (v) => typeof v === typeof initial,
) {
  const store = () => (storage === "local" ? window.localStorage : window.sessionStorage);
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = store().getItem(key);
      if (raw === null) return initial;
      const parsed: unknown = JSON.parse(raw);
      return valid(parsed) ? (parsed as T) : initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      store().setItem(key, JSON.stringify(value));
    } catch {
      // Storage full or blocked — the setting just isn't remembered.
    }
  }, [key, value]); // `store` only reads the fixed `storage` argument
  return [value, setValue] as const;
}

// Aircraft view: lines that are done or don't apply (see isSettled) are
// folded away by default. Remembered per browser.
export function useHideSettled() {
  return useStoredState("adsb.hideSettled", true);
}
