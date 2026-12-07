import type { SVGProps } from "react";
import type { ActionType, ComponentKind } from "@/adsb/types";

// Hairline component icons — drawn in the app's technical-drawing manner
// (square ends, 1.25 stroke, no fills) rather than taken from the rounded
// general-purpose icon set.

type P = SVGProps<SVGSVGElement>;
const base = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.25,
  strokeLinecap: "square" as const,
  strokeLinejoin: "miter" as const,
};

export function PropellerIcon(p: P) {
  return (
    <svg {...base} {...p}>
      <path d="M12 10.2 C10.6 7 10.6 3.6 12 2 C13.4 3.6 13.4 7 12 10.2 Z" />
      <path d="M12 13.8 C13.4 17 13.4 20.4 12 22 C10.6 20.4 10.6 17 12 13.8 Z" />
      <circle cx="12" cy="12" r="1.8" />
    </svg>
  );
}

export function EngineIcon(p: P) {
  return (
    <svg {...base} {...p}>
      <rect x="4" y="9" width="16" height="9" />
      <path d="M6.5 9V5.5h3V9M10.5 9V5.5h3V9M14.5 9V5.5h3V9" />
      <path d="M2 12.5h2M20 12.5h2M8 21v-3M16 21v-3" />
    </svg>
  );
}

export function RotorIcon(p: P) {
  return (
    <svg {...base} {...p}>
      <path d="M2.5 5.5 L10.6 10.6 M13.4 13.4 L21.5 18.5" />
      <path d="M21.5 5.5 L13.4 10.6 M10.6 13.4 L2.5 18.5" />
      <rect x="10.2" y="10.2" width="3.6" height="3.6" />
    </svg>
  );
}

export function ApplianceIcon(p: P) {
  return (
    <svg {...base} {...p}>
      <rect x="6" y="6" width="12" height="12" />
      <rect x="9.5" y="9.5" width="5" height="5" />
      <path d="M9 3v3M12 3v3M15 3v3M9 18v3M12 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3" />
    </svg>
  );
}

export function AirframeIcon(p: P) {
  return (
    <svg {...base} {...p}>
      <path d="M12 2.5v17" />
      <path d="M2.5 10.5h19" />
      <path d="M8 19.5h8" />
      <path d="M10.6 4.5h2.8" />
    </svg>
  );
}

export function ComponentKindIcon({ kind, ...p }: P & { kind: ComponentKind | "airframe" }) {
  switch (kind) {
    case "engine":
      return <EngineIcon {...p} />;
    case "propeller":
      return <PropellerIcon {...p} />;
    case "rotor":
      return <RotorIcon {...p} />;
    case "airframe":
      return <AirframeIcon {...p} />;
    default:
      return <ApplianceIcon {...p} />;
  }
}

// ── Action-type glyphs ───────────────────────────────────────────────────
// Small marks for how a record's action runs: once, starts, repeats, ends a
// repeat, follows a finding. Same hairline manner, on a 16-unit grid.

const glyph = { ...base, viewBox: "0 0 16 16", strokeWidth: 1.5 };

export function ActionTypeIcon({ type, ...p }: P & { type: ActionType }) {
  switch (type) {
    case "one-time":
      return (
        <svg {...glyph} {...p}>
          <rect x="5" y="5" width="6" height="6" fill="currentColor" />
        </svg>
      );
    case "initial":
      return (
        <svg {...glyph} {...p}>
          <path d="M3 3v10M6 8h7M10.5 5.5 13 8l-2.5 2.5" />
        </svg>
      );
    case "repetitive":
      return (
        <svg {...glyph} {...p}>
          <path d="M2.5 6h10M10 3.5 12.5 6 10 8.5M13.5 10h-10M6 7.5 3.5 10 6 12.5" />
        </svg>
      );
    case "terminating":
      return (
        <svg {...glyph} {...p}>
          <path d="M3 8h7M7.5 5.5 10 8l-2.5 2.5M13 3v10" />
        </svg>
      );
    case "on-findings":
      return (
        <svg {...glyph} {...p}>
          <rect x="2.5" y="2.5" width="7" height="7" />
          <path d="M9.5 9.5 13.5 13.5" />
        </svg>
      );
    default:
      return (
        <svg {...glyph} {...p}>
          <path d="M3 8h1M7.5 8h1M12 8h1" />
        </svg>
      );
  }
}

// ── Plan-view schematics for the configuration board ─────────────────────
// Top view, nose up. Numbered markers sit on the engine positions so the
// tiles beside the drawing (#1 LH / #2 RH) read against it.

function Marker({ x, y, n }: { x: number; y: number; n: string }) {
  return (
    <g>
      <rect x={x - 5} y={y - 5} width="10" height="10" className="fill-primary" stroke="none" />
      <text
        x={x}
        y={y + 0.5}
        textAnchor="middle"
        dominantBaseline="middle"
        className="fill-primary-foreground font-mono"
        style={{ fontSize: 7, fontWeight: 700 }}
        stroke="none"
      >
        {n}
      </text>
    </g>
  );
}

const planStroke = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1,
  strokeLinecap: "square" as const,
  strokeLinejoin: "miter" as const,
};

export function PlanSingle({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 160 130" className={className} aria-hidden="true">
      <g {...planStroke}>
        {/* propeller disc */}
        <path d="M66 11 H94" />
        {/* fuselage */}
        <path d="M80 13 L72 22 L72 52 L76 106 L84 106 L88 52 L88 22 Z" />
        {/* wing */}
        <path d="M72 44 L14 48 L14 58 L72 60 M88 44 L146 48 L146 58 L88 60" />
        {/* tailplane + fin */}
        <path d="M76 100 L54 104 L54 110 L77 110 M84 100 L106 104 L106 110 L83 110" />
        <path d="M80 92 V114" strokeDasharray="2 2" />
        {/* centreline */}
        <path d="M80 4 V8 M80 118 V126" strokeDasharray="2 2" opacity="0.5" />
      </g>
      <Marker x={80} y={24} n="1" />
    </svg>
  );
}

export function PlanTwin({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 160 130" className={className} aria-hidden="true">
      <g {...planStroke}>
        {/* wing */}
        <path d="M8 40 H152 V52 H8 Z" />
        {/* nacelles */}
        <path d="M43 30 H55 V62 H43 Z M105 30 H117 V62 H105 Z" />
        {/* propeller discs */}
        <path d="M37 27 H61 M99 27 H123" />
        {/* fuselage */}
        <path d="M80 14 L74 22 L74 104 L86 104 L86 22 Z" />
        {/* tailplane + fin */}
        <path d="M74 100 H56 V108 H104 V100 H86" />
        <path d="M80 92 V114" strokeDasharray="2 2" />
        <path d="M80 4 V10 M80 118 V126" strokeDasharray="2 2" opacity="0.5" />
      </g>
      <Marker x={49} y={46} n="1" />
      <Marker x={111} y={46} n="2" />
    </svg>
  );
}

export function PlanHelicopter({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 160 130" className={className} aria-hidden="true">
      <g {...planStroke}>
        {/* main rotor disc */}
        <circle cx="80" cy="46" r="40" strokeDasharray="3 3" opacity="0.6" />
        <path d="M52 18 L108 74 M108 18 L52 74" />
        {/* cabin */}
        <path d="M72 30 C72 22 88 22 88 30 L88 60 L72 60 Z" />
        {/* tail boom */}
        <path d="M78 60 L79 110 M82 60 L81 110" />
        {/* tail rotor */}
        <path d="M84 102 V118" />
        <path d="M80 4 V6 M80 122 V126" strokeDasharray="2 2" opacity="0.5" />
      </g>
      <Marker x={80} y={46} n="M" />
      <Marker x={92} y={110} n="T" />
    </svg>
  );
}
