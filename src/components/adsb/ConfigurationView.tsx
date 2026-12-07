import { Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { isoToDmy } from "@/lib/dmy";
import { COMPONENT_KIND_LABEL, POSITION_LABEL } from "@/adsb/matching";
import type {
  ComponentKind,
  ComponentPosition,
  FleetComponent,
  FleetRegisterEntry,
} from "@/adsb/types";
import type { LineState } from "@/adsb/matching";
import { StateTally } from "./StatusChip";
import {
  ComponentKindIcon,
  PlanHelicopter,
  PlanSingle,
  PlanTwin,
} from "./icons";
import type { ComponentPreset } from "./ComponentFormDialog";

// The configuration board: a plan-view drawing of the aircraft with its
// engines, propellers and rotors as tiles beside it (#1 LH / #2 RH markers
// match the drawing), and the appliances underneath. Each tile shows the
// identity a record is matched against and, when the aircraft is tracked,
// the tally of AD/SB answers on it. Click a tile to edit it.

type Props = {
  reg: FleetRegisterEntry;
  components: FleetComponent[]; // installed on this tail, sorted
  tracked: boolean;
  statesByTarget: Map<string, LineState[]>; // "aircraft_TAIL" / "component_ID"
  onEditAirframe: () => void;
  onEditComponent: (c: FleetComponent) => void;
  onAddComponent: (preset: ComponentPreset) => void;
};

type Slot = { kind: ComponentKind; position: ComponentPosition };

const MARK: Partial<Record<ComponentPosition, string>> = {
  single: "1",
  lh: "1",
  rh: "2",
  main: "M",
  tail: "T",
};

export default function ConfigurationView({
  reg,
  components,
  tracked,
  statesByTarget,
  onEditAirframe,
  onEditComponent,
  onAddComponent,
}: Props) {
  const heli = reg.category === "helicopter";
  const twin = !heli && reg.engineCount === 2;
  const tail = reg.tailNumber;

  const at = (s: Slot) =>
    components.find((c) => c.kind === s.kind && c.position === s.position) ??
    // A single-engine aircraft whose component was entered as #1 LH still
    // shows in its slot.
    (s.position === "single"
      ? components.find((c) => c.kind === s.kind && c.position === "lh")
      : undefined);

  const columns: Slot[][] = heli
    ? [
        [
          { kind: "rotor", position: "main" },
          { kind: "rotor", position: "tail" },
          { kind: "engine", position: "single" },
        ],
      ]
    : twin
      ? [
          [
            { kind: "propeller", position: "lh" },
            { kind: "engine", position: "lh" },
          ],
          [
            { kind: "propeller", position: "rh" },
            { kind: "engine", position: "rh" },
          ],
        ]
      : [
          [
            { kind: "propeller", position: "single" },
            { kind: "engine", position: "single" },
          ],
        ];

  const placed = new Set(
    columns.flat().map((s) => at(s)?.id).filter((id): id is string => !!id),
  );
  const appliances = components.filter((c) => !placed.has(c.id));

  const slotTile = (s: Slot) => {
    const c = at(s);
    return c ? (
      <ComponentTile
        key={`${s.kind}-${s.position}`}
        c={c}
        mark={MARK[c.position] ?? MARK[s.position]}
        tracked={tracked}
        states={statesByTarget.get(`component_${c.id}`) ?? []}
        onClick={() => onEditComponent(c)}
      />
    ) : (
      <EmptyTile
        key={`${s.kind}-${s.position}`}
        kind={s.kind}
        mark={MARK[s.position]}
        label={`${COMPONENT_KIND_LABEL[s.kind]} ${s.position === "single" ? "" : POSITION_LABEL[s.position]}`.trim()}
        onClick={() => onAddComponent({ aircraftId: tail, kind: s.kind, position: s.position })}
      />
    );
  };

  const airframe = (
    <button
      type="button"
      onClick={onEditAirframe}
      className="group flex min-h-[15rem] flex-col border border-foreground/20 bg-card text-left transition-colors hover:border-foreground/60"
    >
      <TileHead kind="airframe" label="Airframe" />
      <div className="flex flex-1 items-center justify-center px-3 pt-2 text-foreground/70 group-hover:text-foreground">
        {heli ? (
          <PlanHelicopter className="h-32 w-auto" />
        ) : twin ? (
          <PlanTwin className="h-32 w-auto" />
        ) : (
          <PlanSingle className="h-32 w-auto" />
        )}
      </div>
      <div className="space-y-0.5 px-3 pb-2">
        <div className="text-[11px] text-muted-foreground">
          {reg.manufacturer || "Manufacturer not recorded"}
        </div>
        <div className="font-mono text-sm font-bold leading-tight">
          {reg.model || <span className="font-sans font-normal italic text-muted-foreground">Model not recorded</span>}
        </div>
        <Specs
          rows={[
            ["MSN", reg.msn],
            ["Year", reg.year],
          ]}
        />
      </div>
      {tracked && <TileFoot states={statesByTarget.get(`aircraft_${tail}`) ?? []} />}
    </button>
  );

  return (
    <div className="border border-foreground/20 bg-card/60">
      <div className="flex items-center gap-3 border-b border-foreground/15 px-4 py-2">
        <span className="label-eyebrow-strong">Configuration</span>
        <span className="label-eyebrow">
          {heli ? "Helicopter" : twin ? "Twin-engine aeroplane" : "Single-engine aeroplane"}
        </span>
        <span className="h-px flex-1 bg-foreground/10" />
        <span className="text-[11px] text-muted-foreground">Click a tile to edit</span>
      </div>

      <div
        className={cn(
          "grid gap-3 p-4",
          twin ? "grid-cols-[1fr_1.15fr_1fr]" : "grid-cols-[1.15fr_1fr]",
        )}
      >
        {twin ? (
          <>
            <Column label="#1 LH">{columns[0].map(slotTile)}</Column>
            {airframe}
            <Column label="#2 RH">{columns[1].map(slotTile)}</Column>
          </>
        ) : (
          <>
            {airframe}
            <Column label={heli ? "Rotors · engine" : "Nose"}>{columns[0].map(slotTile)}</Column>
          </>
        )}
      </div>

      <div className="space-y-2 border-t border-foreground/10 px-4 py-3">
        <div className="flex items-center gap-3">
          <span className="label-eyebrow-strong">Appliances</span>
          <span className="label-eyebrow">magnetos, ELT, pumps, avionics … as ADs require</span>
          <span className="h-px flex-1 bg-foreground/10" />
        </div>
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {appliances.map((c) => (
            <ComponentTile
              key={c.id}
              c={c}
              compact
              tracked={tracked}
              states={statesByTarget.get(`component_${c.id}`) ?? []}
              onClick={() => onEditComponent(c)}
            />
          ))}
          <button
            type="button"
            onClick={() => onAddComponent({ aircraftId: tail, kind: "appliance", position: "" })}
            className="flex min-h-[4.5rem] items-center justify-center gap-1.5 border border-dashed border-foreground/25 text-[10px] font-semibold uppercase tracking-spec text-muted-foreground transition-colors hover:border-foreground/60 hover:text-foreground"
          >
            <Plus className="h-3.5 w-3.5" />
            Add appliance
          </button>
        </div>
      </div>
    </div>
  );
}

function Column({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="label-eyebrow">{label}</span>
      {children}
    </div>
  );
}

function TileHead({
  kind,
  label,
  mark,
}: {
  kind: ComponentKind | "airframe";
  label: string;
  mark?: string;
}) {
  return (
    <div className="flex items-center gap-2 border-b border-foreground/10 px-3 py-1.5">
      <ComponentKindIcon kind={kind} className="h-4 w-4 shrink-0" />
      <span className="label-eyebrow-strong truncate">{label}</span>
      <span className="flex-1" />
      {mark && (
        <span className="inline-flex h-4 min-w-[1rem] items-center justify-center bg-primary px-1 font-mono text-[9px] font-bold text-primary-foreground">
          {mark}
        </span>
      )}
    </div>
  );
}

function TileFoot({ states }: { states: LineState[] }) {
  return (
    <div className="min-h-[2rem] border-t border-foreground/10 px-3 py-1.5">
      {states.length ? (
        <StateTally states={states} />
      ) : (
        <span className="text-[11px] text-muted-foreground">No AD/SB lines</span>
      )}
    </div>
  );
}

function Specs({ rows }: { rows: [string, string][] }) {
  const shown = rows.filter(([, v]) => v);
  if (!shown.length) return null;
  return (
    <dl className="grid grid-cols-[2.6rem_1fr] gap-x-2 text-[11px] leading-5">
      {shown.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-[9px] font-semibold uppercase leading-5 tracking-spec text-muted-foreground">{k}</dt>
          <dd className="truncate font-mono">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function ComponentTile({
  c,
  mark,
  compact = false,
  tracked,
  states,
  onClick,
}: {
  c: FleetComponent;
  mark?: string;
  compact?: boolean;
  tracked: boolean;
  states: LineState[];
  onClick: () => void;
}) {
  const label =
    c.kind === "appliance"
      ? c.description || "Appliance"
      : COMPONENT_KIND_LABEL[c.kind];
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex flex-col border border-foreground/20 bg-card text-left transition-colors hover:border-foreground/60",
        !compact && "min-h-[7.5rem]",
      )}
    >
      <TileHead kind={c.kind} label={label} mark={mark} />
      <div className="flex-1 space-y-0.5 px-3 py-1.5">
        {c.make && <div className="text-[11px] leading-tight text-muted-foreground">{c.make}</div>}
        <div className="break-all font-mono text-sm font-bold leading-tight">
          {c.model || <span className="font-sans font-normal italic text-muted-foreground">Model not recorded</span>}
          {c.bladeModel && <span className="font-semibold text-muted-foreground">/{c.bladeModel}</span>}
        </div>
        <Specs
          rows={[
            ["S/N", c.serialNumber || "—"],
            ["P/N", c.partNumber],
            ["O/H", c.overhaulDate ? isoToDmy(c.overhaulDate).replace(/-/g, ".") : ""],
          ]}
        />
      </div>
      {tracked && <TileFoot states={states} />}
    </button>
  );
}

function EmptyTile({
  kind,
  mark,
  label,
  onClick,
}: {
  kind: ComponentKind;
  mark?: string;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-[7.5rem] flex-col border border-dashed border-foreground/25 text-left text-muted-foreground transition-colors hover:border-foreground/60 hover:text-foreground"
    >
      <div className="flex items-center gap-2 px-3 py-1.5">
        <ComponentKindIcon kind={kind} className="h-4 w-4" />
        <span className="label-eyebrow truncate">{label}</span>
        <span className="flex-1" />
        {mark && (
          <span className="inline-flex h-4 min-w-[1rem] items-center justify-center border border-foreground/30 px-1 font-mono text-[9px] font-bold">
            {mark}
          </span>
        )}
      </div>
      <div className="flex flex-1 items-center justify-center gap-1.5 text-[10px] font-semibold uppercase tracking-spec">
        <Plus className="h-3.5 w-3.5" />
        Add {COMPONENT_KIND_LABEL[kind].toLowerCase()}
      </div>
    </button>
  );
}
