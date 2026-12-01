import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { cn } from "@/lib/utils";

// ─── Stage ───────────────────────────────────────────────────────────────
// The presenter is laid out once on a 1080-unit-tall stage and scaled to the
// window, so a 4K TV, a 1080p projector and a laptop all show the same slide
// (just sharper or softer). The stage is at least 1600 wide; on a wider
// screen than 16:9 it simply grows sideways and the layout stretches.
export const STAGE_HEIGHT = 1080;
const STAGE_MIN_WIDTH = 1600;

export function PresenterStage({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const [box, setBox] = useState(() => measureStage());
  useLayoutEffect(() => {
    // The app reserves a scrollbar gutter on every page; a slide never
    // scrolls, so give the whole window to the stage while it's up.
    const root = document.documentElement;
    const prevGutter = root.style.scrollbarGutter;
    const prevOverflow = root.style.overflow;
    root.style.scrollbarGutter = "auto";
    root.style.overflow = "hidden";
    const fit = () => setBox(measureStage());
    fit();
    window.addEventListener("resize", fit);
    return () => {
      window.removeEventListener("resize", fit);
      root.style.scrollbarGutter = prevGutter;
      root.style.overflow = prevOverflow;
    };
  }, []);
  return (
    <div className="fixed inset-0 overflow-hidden bg-background">
      <div
        className={cn("absolute left-0 top-0 origin-top-left", className)}
        style={{
          width: box.width,
          height: STAGE_HEIGHT,
          transform: `translate(${box.left}px, ${box.top}px) scale(${box.scale})`,
        }}
      >
        {children}
      </div>
    </div>
  );
}

function measureStage() {
  const vw = document.documentElement.clientWidth || window.innerWidth;
  const vh = document.documentElement.clientHeight || window.innerHeight;
  const scale = Math.min(vh / STAGE_HEIGHT, vw / STAGE_MIN_WIDTH);
  const width = Math.max(STAGE_MIN_WIDTH, vw / scale);
  return {
    scale,
    width,
    left: (vw - width * scale) / 2,
    top: (vh - STAGE_HEIGHT * scale) / 2,
  };
}

// ─── Shrink to fit ───────────────────────────────────────────────────────
// A busy aircraft can hold more rows than a slide has room for. Rather than
// scroll (nobody scrolls a TV), the content is scaled down just enough to
// fit — never below `min`, at which point it clips. Re-measured on every
// render of the parent and whenever the box itself changes size.
export function FitBox({
  children,
  min = 0.55,
  className,
}: {
  children: ReactNode;
  min?: number;
  className?: string;
}) {
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);

  const fit = () => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;
    inner.style.transform = "none";
    inner.style.width = "100%";
    const have = outer.clientHeight;
    const need = inner.scrollHeight;
    if (need <= have || have === 0) return;
    const apply = (k: number) => {
      inner.style.width = `${100 / k}%`;
      inner.style.transform = `scale(${k})`;
    };
    // Widening by 1/k while scaling by k keeps the visual width; the wider
    // box wraps less, so this first estimate always fits — often with room
    // to spare. Then step back up while the content still fits.
    let k = Math.max(min, have / need);
    apply(k);
    for (let i = 0; i < 3; i++) {
      const next = Math.min(1, have / inner.scrollHeight);
      if (next <= k + 0.005) break;
      apply(next);
      if (inner.scrollHeight * next > have + 1) {
        apply(k);
        break;
      }
      k = next;
    }
  };

  useLayoutEffect(fit);
  useEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;
    // Outer: the slide area changed. Inner: the content changed height on
    // its own (e.g. text re-wrapping once the web fonts have arrived).
    // fit() only ever lands on the same size for the same content, so this
    // settles after one extra pass.
    const ro = new ResizeObserver(() => fit());
    ro.observe(outer);
    ro.observe(inner);
    // Web fonts arriving late change line heights.
    void document.fonts?.ready.then(() => fit());
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={outerRef} className={cn("relative overflow-hidden", className)}>
      <div ref={innerRef} className="origin-top-left">
        {children}
      </div>
    </div>
  );
}

// ─── Departure-board flip ────────────────────────────────────────────────
// The registration flips through a few characters per cell before settling,
// left to right — like a split-flap board at the gate. Each character sits in
// its own flap cell either way; `animate` only switches the flipping off.
const FLAP_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

export function FlapText({
  text,
  animate,
  className,
  style,
}: {
  text: string;
  animate: boolean;
  className?: string;
  style?: React.CSSProperties;
}) {
  const [shown, setShown] = useState(text);

  useEffect(() => {
    if (!animate) {
      setShown(text);
      return;
    }
    const target = text.split("");
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const elapsed = now - start;
      let done = true;
      const chars = target.map((ch, i) => {
        if (ch === "-" || ch === " " || elapsed >= 160 + i * 75) return ch;
        done = false;
        const step = Math.floor(elapsed / 45);
        return FLAP_CHARS[
          (step * 7 + i * 13 + ch.charCodeAt(0)) % FLAP_CHARS.length
        ];
      });
      setShown(chars.join(""));
      if (!done) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [text, animate]);

  return (
    <span
      className={cn("inline-flex gap-[0.07em]", className)}
      style={style}
      aria-label={text}
    >
      {text.split("").map((ch, i) => (
        <span key={i} className="flap-cell" aria-hidden="true">
          {shown[i] ?? ch}
        </span>
      ))}
    </span>
  );
}

// ─── Change highlight ────────────────────────────────────────────────────
// Returns the ids whose content changed (or that appeared) since the last
// render of the same slide, for ~2.5 s — so an edit made on the laptop
// visibly lands on the TV. `entries` are [id, signature] pairs; switching to
// another slide (`resetKey`) starts afresh without flashing anything.
const NOTHING: ReadonlySet<string> = new Set();
const FLASH_MS = 2600;

export function useChangeFlash(
  entries: ReadonlyArray<readonly [string, string]>,
  resetKey: string,
): ReadonlySet<string> {
  const prev = useRef<{ key: string; sigs: Map<string, string> } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const [flashing, setFlashing] = useState<ReadonlySet<string>>(NOTHING);
  const sigKey = entries.map(([id, s]) => `${id}\u0001${s}`).join("\u0002");

  useEffect(() => () => window.clearTimeout(timer.current), []);

  useEffect(() => {
    const next = new Map(entries);
    const p = prev.current;
    prev.current = { key: resetKey, sigs: next };
    if (!p || p.key !== resetKey) {
      window.clearTimeout(timer.current);
      setFlashing(NOTHING);
      return;
    }
    const changed: string[] = [];
    for (const [id, sig] of next) if (p.sigs.get(id) !== sig) changed.push(id);
    if (changed.length === 0) return;
    setFlashing(new Set(changed));
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setFlashing(NOTHING), FLASH_MS);
    // `entries` is captured through sigKey.
  }, [sigKey, resetKey]);

  return flashing;
}

// Measures an element's layout width (unaffected by the stage scaling).
export function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setWidth(el.clientWidth);
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}
