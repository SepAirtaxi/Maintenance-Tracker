import { useSyncExternalStore } from "react";

// ─── Production-meeting presenter link ───────────────────────────────────
// The presenter runs in its own browser window (dragged onto the meeting-room
// TV) while the normal tracker stays on the laptop for editing. The two talk
// over a same-origin BroadcastChannel:
//   • the presenter owns the slide order and announces what it shows
//     ("state"), every couple of seconds as a heartbeat and on every change;
//   • the tracker window (the "remote") asks it to go to a tail, step, show
//     the fleet board, or close.
// Edits need no syncing at all — both windows read the same live data.

export const PRESENTER_CHANNEL = "mt-presenter";
export const PRESENTER_WINDOW_NAME = "mt-presenter";
export const PRESENTER_PATH = "/present";

// How often the presenter re-announces itself, and how long the remote waits
// without hearing from it before treating the window as closed.
export const PRESENTER_HEARTBEAT_MS = 2000;
const PRESENTER_TIMEOUT_MS = 6000;

export type PresenterSlideState = {
  // Tail on screen; null = the fleet board.
  tail: string | null;
  // 1-based position among the aircraft slides (0 on the board).
  position: number;
  total: number;
};

export type PresenterMessage =
  | ({ type: "state" } & PresenterSlideState)
  | { type: "bye" }
  | { type: "ping" }
  | { type: "goto"; tail: string | null }
  | { type: "step"; dir: 1 | -1 }
  | { type: "close" };

export function openPresenterChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === "undefined") return null;
  return new BroadcastChannel(PRESENTER_CHANNEL);
}

// ─── Remote side (the normal tracker window) ─────────────────────────────

export type PresenterLinkState = PresenterSlideState & { connected: boolean };

const DISCONNECTED: PresenterLinkState = {
  connected: false,
  tail: null,
  position: 0,
  total: 0,
};

let linkState: PresenterLinkState = DISCONNECTED;
let lastSeen = 0;
let channel: BroadcastChannel | null = null;
let expiryTimer: number | undefined;
const listeners = new Set<() => void>();

function setLinkState(next: PresenterLinkState) {
  if (
    next.connected === linkState.connected &&
    next.tail === linkState.tail &&
    next.position === linkState.position &&
    next.total === linkState.total
  ) {
    return;
  }
  linkState = next;
  for (const l of listeners) l();
}

function startLink() {
  channel = openPresenterChannel();
  if (!channel) return;
  channel.onmessage = (ev: MessageEvent<PresenterMessage>) => {
    const msg = ev.data;
    if (msg.type === "state") {
      lastSeen = Date.now();
      setLinkState({
        connected: true,
        tail: msg.tail,
        position: msg.position,
        total: msg.total,
      });
    } else if (msg.type === "bye") {
      setLinkState(DISCONNECTED);
    }
  };
  // Ask an already-open presenter (e.g. after this tab was reloaded) to
  // announce itself straight away rather than at its next heartbeat.
  channel.postMessage({ type: "ping" } satisfies PresenterMessage);
  expiryTimer = window.setInterval(() => {
    if (linkState.connected && Date.now() - lastSeen > PRESENTER_TIMEOUT_MS) {
      setLinkState(DISCONNECTED);
    }
  }, 1000);
}

function stopLink() {
  window.clearInterval(expiryTimer);
  channel?.close();
  channel = null;
  setLinkState(DISCONNECTED);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) startLink();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) stopLink();
  };
}

const getSnapshot = () => linkState;

// Live view of the presenter window from the tracker side: whether one is
// open, and which aircraft it is showing.
export function usePresenterLink(): PresenterLinkState {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

function send(msg: PresenterMessage) {
  channel?.postMessage(msg);
}

export const presenterRemote = {
  goTo: (tail: string | null) => send({ type: "goto", tail }),
  next: () => send({ type: "step", dir: 1 }),
  prev: () => send({ type: "step", dir: -1 }),
  close: () => {
    send({ type: "close" });
    setLinkState(DISCONNECTED);
  },
};

// Opens the presenter window, or brings an open one to the front without
// reloading it. Returns false when the browser blocked the pop-up.
export function openPresenterWindow(startTail?: string | null): boolean {
  const features = "popup,width=1280,height=760";
  // Opening with an empty URL returns the existing named window untouched if
  // there is one, or a fresh blank window that we then point at the page.
  const win = window.open("", PRESENTER_WINDOW_NAME, features);
  if (!win) return false;
  let fresh = true;
  try {
    fresh = win.location.href === "about:blank";
  } catch {
    fresh = true;
  }
  if (fresh) {
    const qs = startTail ? `?tail=${encodeURIComponent(startTail)}` : "";
    // Absolute: a blank pop-up has no address of its own to resolve against.
    win.location.href = `${window.location.origin}${PRESENTER_PATH}${qs}`;
  } else if (startTail !== undefined) {
    presenterRemote.goTo(startTail);
  }
  win.focus();
  return true;
}
