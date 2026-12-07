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

// SEP's usual view: one-time ADs/SBs already complied are folded away.
// Shared by the Library and the Aircraft view; on by default.
export function useHideCompliedOnce() {
  return useStoredState("adsb.hideCompliedOnce", true);
}
