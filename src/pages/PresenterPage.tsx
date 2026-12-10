import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useSearchParams } from "react-router-dom";
import { format, getISOWeek } from "date-fns";
import {
  Ban,
  Check,
  Keyboard,
  LayoutGrid,
  Maximize,
  ShieldOff,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  PRESENTER_HEARTBEAT_MS,
  openPresenterChannel,
  type PresenterMessage,
} from "@/lib/presenterLink";
import type { Severity } from "@/lib/eventStatus";
import type { FlightloggerSyncMeta } from "@/services/flightlogger";
import AircraftSlide from "@/components/presenter/AircraftSlide";
import FleetBoard from "@/components/presenter/FleetBoard";
import {
  PresenterStage,
  useElementWidth,
} from "@/components/presenter/primitives";
import {
  usePresenterData,
  type SlideAircraft,
} from "@/components/presenter/usePresenterData";
import { formatMeetingMark } from "@/lib/newSinceMeeting";
import logoUrl from "@/img/logo.png";

// Production-meeting presenter — a full-screen, read-only slideshow of
// the own fleet, one aircraft per slide, for the Friday meeting on the TV.
// It normally runs in its own window (opened from the Overview) next to the
// normal tracker, which acts as the remote and where edits are made; every
// edit shows up here live. See lib/presenterLink.ts.

const TOP_H = 60;
const RAIL_H = 66;

// Tail-rail text size: starts here and steps down until the fleet fits.
const RAIL_FONT_MAX = 20;

// A tail counts as covered once it has been on screen this long.
const VISITED_AFTER_MS = 4000;

const ANIM_KEY = "mt-presenter-animate";

function visitedKey(): string {
  const d = new Date();
  return `mt-presenter-visited:${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function readVisited(): Set<string> {
  try {
    const raw = sessionStorage.getItem(visitedKey());
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

export default function PresenterPage() {
  const data = usePresenterData();
  const [searchParams, setSearchParams] = useSearchParams();
  const [current, setCurrent] = useState<string | null>(
    () => searchParams.get("tail") || null,
  );
  // Which way the last move went, for the slide-in direction.
  const [dir, setDir] = useState<1 | -1>(1);
  const [visited, setVisited] = useState<Set<string>>(readVisited);
  const [animate, setAnimate] = useState(() => {
    const stored = localStorage.getItem(ANIM_KEY);
    if (stored != null) return stored === "1";
    return !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  });
  const [fullscreen, setFullscreen] = useState(
    () => document.fullscreenElement != null,
  );
  const [hintHidden, setHintHidden] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const idle = useIdleCursor();

  const tails = useMemo(
    () => data.slides.map((s) => s.aircraft.tailNumber),
    [data.slides],
  );
  const order = useMemo<(string | null)[]>(() => [null, ...tails], [tails]);

  // A tail that has left the own fleet (or never existed) falls back to the
  // board instead of an empty slide.
  const shown = current != null && tails.includes(current) ? current : null;
  const slideIndex = shown ? tails.indexOf(shown) : -1;
  const slide: SlideAircraft | null =
    slideIndex >= 0 ? data.slides[slideIndex] : null;

  const goTo = useCallback((tail: string | null) => {
    setCurrent((prev) => {
      if (prev === tail) return prev;
      return tail;
    });
  }, []);

  const step = useCallback(
    (d: 1 | -1) => {
      setDir(d);
      setCurrent((prev) => {
        const idx = Math.max(0, order.indexOf(prev));
        return order[(idx + d + order.length) % order.length];
      });
    },
    [order],
  );

  const goToWithDir = useCallback(
    (tail: string | null) => {
      const from = order.indexOf(shown);
      const to = order.indexOf(tail);
      setDir(to >= from ? 1 : -1);
      goTo(tail);
    },
    [order, shown, goTo],
  );

  // Keep the URL in step, so a reload of this window lands on the same slide.
  useEffect(() => {
    if (!data.ready) return;
    setSearchParams(shown ? { tail: shown } : {}, { replace: true });
  }, [shown, data.ready, setSearchParams]);

  // Covered ticks — a tail counts once it has been up for a few seconds, so
  // stepping quickly past one doesn't tick it.
  useEffect(() => {
    if (!shown || visited.has(shown)) return;
    const t = window.setTimeout(() => {
      setVisited((prev) => {
        const next = new Set(prev).add(shown);
        try {
          sessionStorage.setItem(visitedKey(), JSON.stringify([...next]));
        } catch {
          /* private mode — ticks just won't survive a reload */
        }
        return next;
      });
    }, VISITED_AFTER_MS);
    return () => window.clearTimeout(t);
  }, [shown, visited]);

  // ── Link to the tracker window ───────────────────────────────────────
  const latest = useRef({ shown, slideIndex, total: tails.length, step, goTo: goToWithDir });
  latest.current = { shown, slideIndex, total: tails.length, step, goTo: goToWithDir };
  const channelRef = useRef<BroadcastChannel | null>(null);

  const announce = useCallback(() => {
    const l = latest.current;
    channelRef.current?.postMessage({
      type: "state",
      tail: l.shown,
      position: l.slideIndex + 1,
      total: l.total,
    } satisfies PresenterMessage);
  }, []);

  useEffect(() => {
    const ch = openPresenterChannel();
    if (!ch) return;
    channelRef.current = ch;
    ch.onmessage = (ev: MessageEvent<PresenterMessage>) => {
      const msg = ev.data;
      const l = latest.current;
      if (msg.type === "ping") announce();
      else if (msg.type === "goto") l.goTo(msg.tail);
      else if (msg.type === "step") l.step(msg.dir);
      else if (msg.type === "close") window.close();
    };
    announce();
    const hb = window.setInterval(announce, PRESENTER_HEARTBEAT_MS);
    const bye = () => ch.postMessage({ type: "bye" } satisfies PresenterMessage);
    window.addEventListener("pagehide", bye);
    return () => {
      window.clearInterval(hb);
      window.removeEventListener("pagehide", bye);
      bye();
      ch.close();
      channelRef.current = null;
    };
  }, [announce]);

  // Tell the remote straight away whenever the slide changes.
  useEffect(() => {
    if (data.ready) announce();
  }, [shown, slideIndex, tails.length, data.ready, announce]);

  // ── Full screen ──────────────────────────────────────────────────────
  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement != null);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen().catch(() => {});
  }, []);

  // ── Keys (and presentation clickers, which send the same keys) ───────
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key;
      if (["ArrowRight", "ArrowDown", "PageDown", " ", "n", "N"].includes(k)) {
        e.preventDefault();
        latest.current.step(1);
      } else if (["ArrowLeft", "ArrowUp", "PageUp", "p", "P"].includes(k)) {
        e.preventDefault();
        latest.current.step(-1);
      } else if (k === "Home" || k === "b" || k === "B") {
        e.preventDefault();
        latest.current.goTo(null);
      } else if (k === "f" || k === "F") {
        toggleFullscreen();
      } else if (k === "a" || k === "A") {
        setAnimate((v) => {
          localStorage.setItem(ANIM_KEY, v ? "0" : "1");
          return !v;
        });
      } else if (k === "?" || k === "h" || k === "H") {
        setHelpOpen((v) => !v);
      } else if (k === "Escape") {
        setHelpOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggleFullscreen]);

  useEffect(() => {
    const prev = document.title;
    document.title = shown
      ? `${shown} · Production meeting`
      : "Production meeting";
    return () => {
      document.title = prev;
    };
  }, [shown]);

  return (
    <PresenterStage>
      <div
        className="flex h-full flex-col bg-background"
        style={{
          cursor: idle ? "none" : undefined,
          backgroundImage:
            "linear-gradient(to right, hsl(var(--foreground) / 0.035) 1px, transparent 1px), linear-gradient(to bottom, hsl(var(--foreground) / 0.035) 1px, transparent 1px)",
          backgroundSize: "40px 40px",
        }}
      >
        <TopBar syncMeta={data.syncMeta} />

        <main className="relative min-h-0 flex-1 px-8 py-5">
          {!data.ready ? (
            <div className="grid h-full place-items-center text-[28px] text-muted-foreground">
              Loading fleet…
            </div>
          ) : data.slides.length === 0 ? (
            <div className="grid h-full place-items-center text-[28px] text-muted-foreground">
              No aircraft in the own fleet yet.
            </div>
          ) : (
            <div
              key={shown ?? "__board"}
              className={cn(
                "h-full",
                animate &&
                  cn(
                    "animate-in fade-in duration-300",
                    dir === 1 ? "slide-in-from-right-8" : "slide-in-from-left-8",
                  ),
              )}
            >
              {slide ? (
                <AircraftSlide
                  slide={slide}
                  position={slideIndex + 1}
                  total={tails.length}
                  bookingPhases={data.bookingPhases}
                  locationsById={data.locationsById}
                  eventsById={data.eventsById}
                  defectsById={data.defectsById}
                  newSinceMs={data.meeting.sinceMs}
                  animate={animate}
                />
              ) : (
                <FleetBoard
                  slides={data.slides}
                  bookingPhases={data.bookingPhases}
                  visited={visited}
                  sinceLabel={formatMeetingMark(data.meeting)}
                  onOpen={goToWithDir}
                />
              )}
            </div>
          )}

          {!fullscreen && !hintHidden && (
            <StartHint
              onFullscreen={toggleFullscreen}
              onHelp={() => setHelpOpen(true)}
              onHide={() => setHintHidden(true)}
            />
          )}
          {helpOpen && (
            <HelpOverlay animate={animate} onClose={() => setHelpOpen(false)} />
          )}
        </main>

        <TailRail
          slides={data.slides}
          shown={shown}
          position={slideIndex + 1}
          visited={visited}
          onGo={goToWithDir}
        />
      </div>
    </PresenterStage>
  );
}

// ─── Chrome ──────────────────────────────────────────────────────────────

function TopBar({ syncMeta }: { syncMeta: FlightloggerSyncMeta | null }) {
  const now = useClock();
  const synced = syncMeta?.lastSuccessAt?.toDate() ?? null;
  return (
    <header
      className="flex shrink-0 items-center justify-between gap-8 bg-primary px-8 text-primary-foreground"
      style={{ height: TOP_H }}
    >
      <div className="flex items-center gap-4">
        <img
          src={logoUrl}
          alt=""
          aria-hidden="true"
          className="h-8 w-auto brightness-0 invert"
        />
        <span className="font-display text-[24px] font-medium leading-none tracking-tight">
          Production meeting
        </span>
        <span className="border border-primary-foreground/35 px-2 py-0.5 font-mono text-[15px] font-semibold tracking-stamp">
          WEEK {getISOWeek(now)}
        </span>
      </div>
      <div className="flex items-center gap-6">
        {synced && (
          <span className="font-mono text-[13px] uppercase tracking-spec text-primary-foreground/65">
            TTAF synced {format(synced, "dd.MM HH:mm")}
          </span>
        )}
        <span className="text-[17px] text-primary-foreground/85">
          {format(now, "EEEE dd.MM.yyyy")}
        </span>
        <span className="font-mono text-[26px] font-bold tabular-nums leading-none">
          {format(now, "HH:mm")}
        </span>
      </div>
    </header>
  );
}

const PILL_TINT: Record<Severity, string> = {
  red: "border-sev-red-edge/60 bg-sev-red-bg text-sev-red-fg",
  yellow: "border-sev-yellow-edge/60 bg-sev-yellow-bg text-sev-yellow-fg",
  green: "border-sev-green-edge/60 bg-sev-green-bg text-sev-green-fg",
  unknown: "border-foreground/25 bg-card text-foreground/75",
};

const PILL_ACTIVE: Record<Severity, string> = {
  red: "border-sev-red-fg bg-sev-red-fg text-card",
  yellow: "border-sev-yellow-fg bg-sev-yellow-fg text-card",
  green: "border-sev-green-fg bg-sev-green-fg text-card",
  unknown: "border-foreground bg-foreground text-background",
};

function TailRail({
  slides,
  shown,
  position,
  visited,
  onGo,
}: {
  slides: SlideAircraft[];
  shown: string | null;
  position: number;
  visited: ReadonlySet<string>;
  onGo: (tail: string | null) => void;
}) {
  const total = slides.length;
  const progress = total > 0 && shown ? position / total : 0;

  // Size the pills to the room the rail has, so the whole fleet stays on one
  // line: start large and step down until nothing spills over. The key hint
  // at the end gives way first, before the tails get small. Starts over
  // whenever the window (or the fleet) changes size, and once the web fonts
  // have arrived (the instrument font is wider than its stand-in).
  const [footerRef, footerWidth] = useElementWidth<HTMLElement>();
  const pillsRef = useRef<HTMLDivElement>(null);
  const fontsTick = useFontsLoadedTick();
  const fitKey = `${footerWidth}|${total}|${fontsTick}`;
  const [fitState, setFit] = useState({ key: "", fontPx: RAIL_FONT_MAX, hint: true });
  const fit =
    fitState.key === fitKey
      ? fitState
      : { key: fitKey, fontPx: RAIL_FONT_MAX, hint: true };
  useLayoutEffect(() => {
    const el = pillsRef.current;
    if (!el || footerWidth === 0) return;
    if (el.scrollWidth <= el.clientWidth + 1) return;
    if (fit.hint && fit.fontPx <= RAIL_FONT_MAX - 4) {
      setFit({ key: fitKey, fontPx: RAIL_FONT_MAX, hint: false });
    } else if (fit.fontPx > 11) {
      setFit({ ...fit, fontPx: fit.fontPx - 1 });
    }
  });

  return (
    <footer
      ref={footerRef}
      className="relative flex shrink-0 items-center gap-3 border-t-2 border-foreground/80 bg-card px-8"
      style={{ height: RAIL_H }}
    >
      {/* Meeting progress */}
      <span
        className="absolute left-0 top-0 h-[4px] bg-accent transition-[width] duration-300"
        style={{ width: `${progress * 100}%` }}
      />
      <button
        type="button"
        onClick={() => onGo(null)}
        className={cn(
          "inline-flex shrink-0 items-center gap-2 border px-3 py-1.5 text-[15px] font-bold uppercase tracking-spec transition-colors",
          shown == null
            ? "border-foreground bg-foreground text-background"
            : "border-foreground/30 text-foreground/80 hover:bg-foreground/[0.06]",
        )}
      >
        <LayoutGrid className="h-[18px] w-[18px]" />
        Board
      </button>
      <span className="h-9 w-px shrink-0 bg-foreground/20" />
      <div
        ref={pillsRef}
        className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden py-2 pr-3"
      >
        {slides.map((s, i) => {
          const tail = s.aircraft.tailNumber;
          const active = tail === shown;
          const newGroup = i > 0 && slides[i - 1].status !== s.status;
          return (
            <span key={tail} className="contents">
              {newGroup && (
                <span className="mx-1 h-8 w-px shrink-0 bg-foreground/25" />
              )}
              <button
                type="button"
                onClick={() => onGo(tail)}
                className={cn(
                  // Padding in em, so it shrinks along with the text.
                  "relative inline-flex shrink-0 items-center gap-[0.2em] border px-[0.45em] py-[0.2em] font-mono font-bold tracking-stamp transition-colors",
                  active ? PILL_ACTIVE[s.worst] : PILL_TINT[s.worst],
                  !active && s.status !== "airworthy" && "opacity-70",
                )}
                style={{ fontSize: fit.fontPx }}
                title={visited.has(tail) ? `${tail} — covered` : tail}
              >
                {s.status === "grounded" && (
                  <ShieldOff className="h-[0.8em] w-[0.8em]" />
                )}
                {s.status === "out-of-production" && (
                  <Ban className="h-[0.8em] w-[0.8em]" />
                )}
                {tail}
                {visited.has(tail) && (
                  // Sized with the text; hangs off the corner over the
                  // padding, never over the registration itself.
                  <span className="absolute -right-[0.55em] -top-[0.35em] z-10 inline-flex h-[0.9em] w-[0.9em] items-center justify-center rounded-full bg-foreground text-background">
                    <Check className="h-[0.65em] w-[0.65em]" strokeWidth={3} />
                  </span>
                )}
              </button>
            </span>
          );
        })}
      </div>
      {fit.hint && (
        <span className="shrink-0 font-mono text-[14px] text-muted-foreground">
          ← → move · B board · ? help
        </span>
      )}
    </footer>
  );
}

// Counts up each time a batch of web fonts finishes loading, so text that
// was measured against a stand-in font can be measured again.
function useFontsLoadedTick(): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const fonts = document.fonts;
    if (!fonts) return;
    let alive = true;
    const bump = () => {
      if (alive) setTick((t) => t + 1);
    };
    void fonts.ready.then(bump);
    fonts.addEventListener("loadingdone", bump);
    return () => {
      alive = false;
      fonts.removeEventListener("loadingdone", bump);
    };
  }, []);
  return tick;
}

function StartHint({
  onFullscreen,
  onHelp,
  onHide,
}: {
  onFullscreen: () => void;
  onHelp: () => void;
  onHide: () => void;
}) {
  return (
    <div className="absolute bottom-6 left-1/2 z-20 flex -translate-x-1/2 items-center gap-6 border border-foreground/30 bg-card px-7 py-5 shadow-dialog">
      <p className="max-w-[640px] text-[21px] leading-snug">
        Drag this window onto the TV, then go full screen. Keep the tracker
        open on the laptop: edits show up here live, and its{" "}
        <b>On TV</b> remote moves both screens together.
      </p>
      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={onFullscreen}
          className="inline-flex items-center gap-2 bg-primary px-4 py-2.5 text-[18px] font-bold uppercase tracking-spec text-primary-foreground hover:bg-primary/90"
        >
          <Maximize className="h-5 w-5" />
          Full screen
        </button>
        <button
          type="button"
          onClick={onHelp}
          className="inline-flex items-center gap-2 border border-foreground/30 px-4 py-2.5 text-[18px] font-bold uppercase tracking-spec hover:bg-foreground/[0.06]"
        >
          <Keyboard className="h-5 w-5" />
          Keys
        </button>
        <button
          type="button"
          onClick={onHide}
          title="Hide"
          className="inline-flex h-11 w-11 items-center justify-center border border-transparent text-muted-foreground hover:border-foreground/20 hover:text-foreground"
        >
          <X className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}

const KEYS: [string, string][] = [
  ["→  ↓  Space  Page Down", "Next aircraft"],
  ["←  ↑  Page Up", "Previous aircraft"],
  ["B  or  Home", "Fleet board"],
  ["F", "Full screen on / off"],
  ["A", "Flip animation on / off"],
  ["Esc", "Leave full screen"],
  ["?", "This help"],
];

function HelpOverlay({
  animate,
  onClose,
}: {
  animate: boolean;
  onClose: () => void;
}) {
  return (
    <div
      className="absolute inset-0 z-30 grid place-items-center bg-foreground/30"
      onClick={onClose}
    >
      <div
        className="w-[760px] border border-foreground/30 bg-card shadow-dialog"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-foreground/15 bg-foreground/[0.05] px-7 py-3">
          <span className="text-[18px] font-bold uppercase tracking-spec">
            Keys
          </span>
          <button
            type="button"
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground"
          >
            <X className="h-6 w-6" />
          </button>
        </div>
        <dl className="grid grid-cols-[300px_1fr] gap-x-6 gap-y-3 px-7 py-5 text-[21px]">
          {KEYS.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="font-mono font-semibold">{k}</dt>
              <dd className="text-foreground/80">
                {v}
                {k === "A" && (
                  <span className="ml-2 text-muted-foreground">
                    (now {animate ? "on" : "off"})
                  </span>
                )}
              </dd>
            </div>
          ))}
        </dl>
        <p className="border-t border-foreground/10 px-7 py-4 text-[18px] text-muted-foreground">
          A presentation clicker works too while this window has focus. From
          the laptop, use the <b>On TV</b> remote or the Overview's Jump bar.
        </p>
      </div>
    </div>
  );
}

// ─── Small hooks ─────────────────────────────────────────────────────────

function useClock(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 10_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

// Hides the mouse pointer after a few still seconds — a parked cursor in
// the middle of a TV slide is distracting.
function useIdleCursor(ms = 2500): boolean {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    let t = window.setTimeout(() => setIdle(true), ms);
    const wake = () => {
      setIdle(false);
      window.clearTimeout(t);
      t = window.setTimeout(() => setIdle(true), ms);
    };
    window.addEventListener("mousemove", wake);
    window.addEventListener("mousedown", wake);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("mousemove", wake);
      window.removeEventListener("mousedown", wake);
    };
  }, [ms]);
  return idle;
}
