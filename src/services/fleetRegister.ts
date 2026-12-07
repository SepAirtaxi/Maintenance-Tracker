import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { requireCurrentUserCtx } from "@/lib/currentUser";
import { logAudit } from "@/services/audit";
import { componentDetail, componentTitle } from "@/adsb/matching";
import type {
  AirframeCategory,
  ComponentKind,
  ComponentPosition,
  FleetComponent,
  FleetRegisterEntry,
} from "@/adsb/types";

// Component register for the AD/SB Manager — airframe details per tail
// (`fleetRegister/{tail}`) and the installed engines, propellers, rotors and
// appliances (`fleetComponents`). It replaces the Excel fleet sheet; changes
// are written to the aircraft's history (audit log) as "Components".

const registerDoc = (tail: string) => doc(db, "fleetRegister", tail);
const componentsCol = () => collection(db, "fleetComponents");
const componentDoc = (id: string) => doc(db, "fleetComponents", id);

const str = (v: unknown): string => (typeof v === "string" ? v : "");

export function emptyRegisterEntry(tail: string, model = ""): FleetRegisterEntry {
  return {
    tailNumber: tail,
    status: "Active",
    category: "aeroplane",
    engineCount: 1,
    manufacturer: "",
    model,
    msn: "",
    year: "",
    tcHolder: "",
    remarks: "",
    adTracking: false,
    updatedAt: null,
    updatedBy: "",
  };
}

function docToRegister(tail: string, d: Record<string, unknown>): FleetRegisterEntry {
  return {
    tailNumber: tail,
    status: str(d.status) || "Active",
    category: (d.category as AirframeCategory) ?? "aeroplane",
    engineCount: d.engineCount === 2 ? 2 : 1,
    manufacturer: str(d.manufacturer),
    model: str(d.model),
    msn: str(d.msn),
    year: str(d.year),
    tcHolder: str(d.tcHolder),
    remarks: str(d.remarks),
    adTracking: d.adTracking === true,
    updatedAt: (d.updatedAt as Timestamp | null) ?? null,
    updatedBy: str(d.updatedBy),
  };
}

function docToComponent(id: string, d: Record<string, unknown>): FleetComponent {
  return {
    id,
    aircraftId: (d.aircraftId as string | null) ?? null,
    kind: (d.kind as ComponentKind) ?? "appliance",
    position: (d.position as ComponentPosition) ?? "",
    description: str(d.description),
    make: str(d.make),
    model: str(d.model),
    bladeModel: str(d.bladeModel),
    partNumber: str(d.partNumber),
    serialNumber: str(d.serialNumber),
    overhaulDate: str(d.overhaulDate),
    remarks: str(d.remarks),
    createdAt: (d.createdAt as Timestamp | null) ?? null,
    updatedAt: (d.updatedAt as Timestamp | null) ?? null,
    updatedBy: str(d.updatedBy),
  };
}

export function subscribeFleetRegister(
  cb: (entries: Map<string, FleetRegisterEntry>) => void,
  onError?: (err: Error) => void,
): () => void {
  return onSnapshot(
    collection(db, "fleetRegister"),
    (snap) => {
      const m = new Map<string, FleetRegisterEntry>();
      for (const d of snap.docs) {
        m.set(d.id, docToRegister(d.id, d.data({ serverTimestamps: "estimate" })));
      }
      cb(m);
    },
    (err) => onError?.(err),
  );
}

export function subscribeFleetComponents(
  cb: (components: FleetComponent[]) => void,
  onError?: (err: Error) => void,
): () => void {
  return onSnapshot(
    componentsCol(),
    (snap) =>
      cb(snap.docs.map((d) => docToComponent(d.id, d.data({ serverTimestamps: "estimate" })))),
    (err) => onError?.(err),
  );
}

// ── Airframe details ─────────────────────────────────────────────────────

export type RegisterInput = Omit<
  FleetRegisterEntry,
  "tailNumber" | "adTracking" | "updatedAt" | "updatedBy"
>;

const REGISTER_LABELS: Partial<Record<keyof RegisterInput, string>> = {
  status: "Status",
  category: "Category",
  engineCount: "Engines",
  manufacturer: "Manufacturer",
  model: "Model",
  msn: "MSN",
  year: "Year",
  tcHolder: "TC holder",
  remarks: "Remarks",
};

function trimRegister(input: RegisterInput): RegisterInput {
  return {
    ...input,
    status: input.status.trim() || "Active",
    manufacturer: input.manufacturer.trim(),
    model: input.model.trim(),
    msn: input.msn.trim(),
    year: input.year.trim(),
    tcHolder: input.tcHolder.trim(),
    remarks: input.remarks.trim(),
  };
}

export async function saveRegisterEntry(
  tail: string,
  input: RegisterInput,
  prev: FleetRegisterEntry | null,
): Promise<void> {
  const user = requireCurrentUserCtx();
  const data = trimRegister(input);
  await setDoc(
    registerDoc(tail),
    { ...data, tailNumber: tail, updatedAt: serverTimestamp(), updatedBy: user.initials },
    { merge: true },
  );
  const changes: string[] = [];
  for (const [k, label] of Object.entries(REGISTER_LABELS)) {
    const key = k as keyof RegisterInput;
    const before = prev ? String(prev[key] ?? "") : "";
    const after = String(data[key] ?? "");
    if (before !== after && key !== "remarks") {
      changes.push(`${label}: ${before || "—"} → ${after || "—"}`);
    } else if (before !== after) changes.push("Remarks changed");
  }
  if (changes.length) {
    logAudit(tail, {
      action: "update",
      entity: "component",
      summary: `Airframe details — ${changes.join("; ")}`,
    });
  }
}

export async function setAdTracking(tail: string, on: boolean): Promise<void> {
  const user = requireCurrentUserCtx();
  await setDoc(
    registerDoc(tail),
    { tailNumber: tail, adTracking: on, updatedAt: serverTimestamp(), updatedBy: user.initials },
    { merge: true },
  );
  logAudit(tail, {
    action: "update",
    entity: "component",
    summary: on ? "AD/SB tracking switched on" : "AD/SB tracking switched off",
  });
}

// ── Components ───────────────────────────────────────────────────────────

export type ComponentInput = Omit<
  FleetComponent,
  "id" | "createdAt" | "updatedAt" | "updatedBy"
>;

function trimComponent(input: ComponentInput): ComponentInput {
  const t = (s: string) => s.trim();
  return {
    ...input,
    description: t(input.description),
    make: t(input.make),
    model: t(input.model),
    bladeModel: t(input.bladeModel),
    partNumber: t(input.partNumber),
    serialNumber: t(input.serialNumber),
    overhaulDate: t(input.overhaulDate),
    remarks: t(input.remarks),
  };
}

const asComponent = (input: ComponentInput): FleetComponent => ({
  ...input,
  id: "",
  createdAt: null,
  updatedAt: null,
  updatedBy: "",
});

export async function createComponent(input: ComponentInput): Promise<string> {
  const user = requireCurrentUserCtx();
  const data = trimComponent(input);
  if (!data.model && !data.description) throw new Error("Give at least a model or a description.");
  const ref = doc(componentsCol());
  await setDoc(ref, {
    ...data,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    updatedBy: user.initials,
  });
  if (data.aircraftId) {
    const c = asComponent(data);
    logAudit(data.aircraftId, {
      action: "create",
      entity: "component",
      entityId: ref.id,
      summary: `${componentTitle(c)} added — ${componentDetail(c)}`,
    });
  }
  return ref.id;
}

const COMPONENT_LABELS: Partial<Record<keyof ComponentInput, string>> = {
  position: "Position",
  description: "Description",
  make: "Make",
  model: "Model",
  bladeModel: "Blade model",
  partNumber: "P/N",
  serialNumber: "S/N",
  overhaulDate: "Last overhaul",
};

export async function updateComponent(
  prev: FleetComponent,
  input: ComponentInput,
): Promise<void> {
  const user = requireCurrentUserCtx();
  const data = trimComponent(input);
  if (!data.model && !data.description) throw new Error("Give at least a model or a description.");
  await updateDoc(componentDoc(prev.id), {
    ...data,
    updatedAt: serverTimestamp(),
    updatedBy: user.initials,
  });
  const title = componentTitle(asComponent(data));
  if (prev.aircraftId !== data.aircraftId) {
    if (prev.aircraftId) {
      logAudit(prev.aircraftId, {
        action: "update",
        entity: "component",
        entityId: prev.id,
        summary: `${componentTitle(prev)} removed${data.aircraftId ? ` (moved to ${data.aircraftId})` : ""} — ${componentDetail(prev)}`,
      });
    }
    if (data.aircraftId) {
      logAudit(data.aircraftId, {
        action: "update",
        entity: "component",
        entityId: prev.id,
        summary: `${title} installed${prev.aircraftId ? ` (from ${prev.aircraftId})` : ""} — ${componentDetail(asComponent(data))}`,
      });
    }
    return;
  }
  const changes: string[] = [];
  for (const [k, label] of Object.entries(COMPONENT_LABELS)) {
    const key = k as keyof ComponentInput;
    const before = String(prev[key] ?? "");
    const after = String(data[key] ?? "");
    if (before !== after) changes.push(`${label}: ${before || "—"} → ${after || "—"}`);
  }
  if (data.aircraftId && changes.length) {
    logAudit(data.aircraftId, {
      action: "update",
      entity: "component",
      entityId: prev.id,
      summary: `${title} — ${changes.join("; ")}`,
    });
  }
}

// Only a component nobody has answered an AD/SB against can be deleted (an
// entry made by mistake). A real removal is "Not installed", which keeps the
// component and its answers.
export async function deleteComponent(c: FleetComponent, answerCount: number): Promise<void> {
  if (answerCount > 0) {
    throw new Error(
      `${answerCount} AD/SB answer${answerCount === 1 ? " is" : "s are"} recorded against this component — set it to "Not installed" instead of deleting it.`,
    );
  }
  await deleteDoc(componentDoc(c.id));
  if (c.aircraftId) {
    logAudit(c.aircraftId, {
      action: "delete",
      entity: "component",
      entityId: c.id,
      summary: `${componentTitle(c)} deleted — ${componentDetail(c)}`,
    });
  }
}

// ── Fleet sheet import ───────────────────────────────────────────────────

export type ImportPlanRow = {
  tail: string;
  register: RegisterInput;
  components: { existingId: string | null; input: ComponentInput }[];
};

// Writes the chosen rows: airframe details are overwritten, components are
// matched on kind + position (appliances/rotors on description) and updated
// in place, so answers already given against them stay attached.
export async function applyFleetImport(rows: ImportPlanRow[]): Promise<void> {
  const user = requireCurrentUserCtx();
  const batch = writeBatch(db);
  for (const r of rows) {
    batch.set(
      registerDoc(r.tail),
      {
        ...trimRegister(r.register),
        tailNumber: r.tail,
        updatedAt: serverTimestamp(),
        updatedBy: user.initials,
      },
      { merge: true },
    );
    for (const c of r.components) {
      const data = trimComponent(c.input);
      if (c.existingId) {
        batch.update(componentDoc(c.existingId), {
          ...data,
          updatedAt: serverTimestamp(),
          updatedBy: user.initials,
        });
      } else {
        batch.set(doc(componentsCol()), {
          ...data,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          updatedBy: user.initials,
        });
      }
    }
  }
  await batch.commit();
  for (const r of rows) {
    logAudit(r.tail, {
      action: "update",
      entity: "component",
      summary: `Airframe and components loaded from the fleet sheet (${r.components.length} component${r.components.length === 1 ? "" : "s"})`,
    });
  }
}
