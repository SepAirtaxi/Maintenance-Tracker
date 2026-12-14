import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { format } from "date-fns";
import { ArrowLeft, CalendarDays, ChevronDown, ChevronRight, FileSpreadsheet, Plus, Wrench } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DateInput } from "@/components/ui/date-input";
import { cn } from "@/lib/utils";
import { dayKey, keyToDate } from "@/lib/workdays";
import { groupByTeam, isFormer, isUpcoming } from "@/lib/manpower";
import {
  createStaff,
  deleteStaff,
  importStaff,
  normaliseInitials,
  updateStaff,
} from "@/services/staff";
import { readStaffSheet, type StaffImportRow } from "@/lib/staffImport";
import { ChoiceChip } from "@/components/calendar/manpowerUi";
import OutlookImport from "@/components/calendar/OutlookImport";
import type { LiveData } from "@/lib/outlookImport";
import type { Staff } from "@/types";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  staff: Staff[];
  // People who appear on any entry, event or crew — they can't be deleted,
  // only given a last day (so their history stays).
  usedIds: ReadonlySet<string>;
  // What the Outlook import checks against (entries, events, bookings,
  // aircraft). Absent → no Outlook import button.
  live?: Omit<LiveData, "staff">;
};

type View =
  | { kind: "list" }
  | { kind: "form"; person: Staff | null }
  | { kind: "import" }
  | { kind: "outlook" };

const TAG_SUGGESTIONS = ["Apprentice", "Contractor", "Erhvervspraktik", "Temp"];

function suggestInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0])
    .join("")
    .slice(0, 3)
    .toUpperCase();
}

function periodText(s: Staff): string | null {
  const f = s.firstDay ? format(s.firstDay.toDate(), "dd.MM.yyyy") : null;
  const l = s.lastDay ? format(s.lastDay.toDate(), "dd.MM.yyyy") : null;
  if (f && l) return `${f} – ${l}`;
  if (f) return `from ${f}`;
  if (l) return `until ${l}`;
  return null;
}

export default function StaffManagerDialog({ open, onOpenChange, staff, usedIds, live }: Props) {
  const [view, setView] = useState<View>({ kind: "list" });

  useEffect(() => {
    if (open) setView({ kind: "list" });
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={view.kind === "outlook" ? "max-w-5xl" : "max-w-2xl"}>
        {view.kind === "list" && (
          <StaffList
            staff={staff}
            onAdd={() => setView({ kind: "form", person: null })}
            onEdit={(p) => setView({ kind: "form", person: p })}
            onImport={() => setView({ kind: "import" })}
            onOutlook={live && staff.length > 0 ? () => setView({ kind: "outlook" }) : undefined}
            onClose={() => onOpenChange(false)}
          />
        )}
        {view.kind === "form" && (
          <StaffForm
            key={view.person?.id ?? "new"}
            person={view.person}
            staff={staff}
            deletable={!!view.person && !usedIds.has(view.person.id)}
            onDone={() => setView({ kind: "list" })}
          />
        )}
        {view.kind === "import" && (
          <StaffImport staff={staff} onDone={() => setView({ kind: "list" })} />
        )}
        {view.kind === "outlook" && live && (
          <OutlookImport live={{ staff, ...live }} onDone={() => setView({ kind: "list" })} />
        )}
      </DialogContent>
    </Dialog>
  );
}

// ─── List ──────────────────────────────────────────────────────────────────

function StaffList({
  staff,
  onAdd,
  onEdit,
  onImport,
  onOutlook,
  onClose,
}: {
  staff: Staff[];
  onAdd: () => void;
  onEdit: (p: Staff) => void;
  onImport: () => void;
  onOutlook?: () => void;
  onClose: () => void;
}) {
  const [showFormer, setShowFormer] = useState(false);
  const current = staff.filter((s) => !isFormer(s));
  const former = staff.filter((s) => isFormer(s));
  const groups = groupByTeam(current);
  const techCount = current.filter((s) => s.aircraftTech).length;

  return (
    <>
      <DialogHeader>
        <DialogTitle>People</DialogTitle>
        <DialogDescription>
          The maintenance department's people — everyone who can be away or
          on an aircraft. Only people marked{" "}
          <span className="font-semibold text-foreground">Works on aircraft</span>{" "}
          can be put on an aircraft crew.
        </DialogDescription>
      </DialogHeader>

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={onAdd}>
          <Plus className="h-3.5 w-3.5" />
          Add person
        </Button>
        <Button size="sm" variant="outline" onClick={onImport}>
          <FileSpreadsheet className="h-3.5 w-3.5" />
          Import from Excel
        </Button>
        {onOutlook && (
          <Button size="sm" variant="outline" onClick={onOutlook}>
            <CalendarDays className="h-3.5 w-3.5" />
            Import Outlook calendar
          </Button>
        )}
        <span className="ml-auto text-xs text-muted-foreground tabular-nums">
          {current.length} on the list · {techCount} work on aircraft
        </span>
      </div>

      {staff.length === 0 ? (
        <div className="border border-dashed border-foreground/25 p-6 text-center text-sm text-muted-foreground">
          Nobody on the list yet. Add people one by one, or import the Excel
          list (columns Full name, Initials, Role, Aircraft tech).
        </div>
      ) : (
        <div className="border border-foreground/15">
          {groups.map((g) => (
            <div key={g.team}>
              <div className="border-b border-foreground/10 bg-foreground/[0.04] px-3 py-1">
                <span className="label-eyebrow-strong">
                  {g.team} · {g.people.length}
                </span>
              </div>
              {g.people.map((p) => (
                <PersonRow key={p.id} person={p} onClick={() => onEdit(p)} />
              ))}
            </div>
          ))}
          {former.length > 0 && (
            <div>
              <button
                type="button"
                onClick={() => setShowFormer((v) => !v)}
                className="flex w-full items-center gap-1.5 border-b border-foreground/10 bg-foreground/[0.02] px-3 py-1 text-left hover:bg-foreground/[0.05]"
              >
                {showFormer ? (
                  <ChevronDown className="h-3 w-3" />
                ) : (
                  <ChevronRight className="h-3 w-3" />
                )}
                <span className="label-eyebrow">Former · {former.length}</span>
              </button>
              {showFormer &&
                former
                  .sort((a, b) => a.name.localeCompare(b.name, "da"))
                  .map((p) => <PersonRow key={p.id} person={p} onClick={() => onEdit(p)} />)}
            </div>
          )}
        </div>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Close
        </Button>
      </DialogFooter>
    </>
  );
}

function PersonRow({ person: p, onClick }: { person: Staff; onClick: () => void }) {
  const period = periodText(p);
  const upcoming = isUpcoming(p);
  const former = isFormer(p);
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "grid w-full grid-cols-[56px_minmax(0,1fr)_auto] items-center gap-3 border-b border-foreground/10 px-3 py-1.5 text-left last:border-b-0 hover:bg-foreground/[0.04]",
        former && "text-muted-foreground",
      )}
    >
      <span className="font-mono text-xs font-bold tracking-stamp">{p.initials}</span>
      <span className="flex min-w-0 items-center gap-2">
        <span className="truncate text-sm">{p.name}</span>
        {p.label && (
          <span className="shrink-0 border border-foreground/20 px-1 text-[10px] text-muted-foreground">
            {p.label}
          </span>
        )}
      </span>
      <span className="flex items-center gap-2 text-[11px] text-muted-foreground">
        {period && (
          <span className={cn("tabular-nums", upcoming && "text-foreground")}>
            {upcoming ? "starts " : ""}
            {period}
          </span>
        )}
        {p.aircraftTech && (
          <span
            className="inline-flex items-center gap-1 border border-hangar-edge bg-hangar-bg px-1.5 py-0.5 text-[10px] font-semibold text-hangar-fg"
            title="Works on aircraft — can be put on a crew"
          >
            <Wrench className="h-2.5 w-2.5" />
            Aircraft
          </span>
        )}
      </span>
    </button>
  );
}

// ─── Add / edit ───────────────────────────────────────────────────────────

function StaffForm({
  person,
  staff,
  deletable,
  onDone,
}: {
  person: Staff | null;
  staff: Staff[];
  deletable: boolean;
  onDone: () => void;
}) {
  const isEdit = person !== null;
  const [name, setName] = useState(person?.name ?? "");
  const [initials, setInitials] = useState(person?.initials ?? "");
  const [initialsTouched, setInitialsTouched] = useState(isEdit);
  const [team, setTeam] = useState(person?.team ?? "");
  const [aircraftTech, setAircraftTech] = useState(person?.aircraftTech ?? false);
  const [label, setLabel] = useState(person?.label ?? "");
  const [limited, setLimited] = useState(!!(person?.firstDay || person?.lastDay));
  const [firstDay, setFirstDay] = useState(
    person?.firstDay ? dayKey(person.firstDay.toDate()) : "",
  );
  const [lastDay, setLastDay] = useState(
    person?.lastDay ? dayKey(person.lastDay.toDate()) : "",
  );
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const teams = useMemo(
    () => Array.from(new Set(staff.map((s) => s.team))).sort((a, b) => a.localeCompare(b, "da")),
    [staff],
  );

  const onName = (v: string) => {
    setName(v);
    if (!initialsTouched) setInitials(suggestInitials(v));
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    const input = {
      name,
      initials,
      team,
      aircraftTech,
      label: label || null,
      firstDay: limited && firstDay ? keyToDate(firstDay) : null,
      lastDay: limited && lastDay ? keyToDate(lastDay) : null,
    };
    try {
      if (isEdit && person) await updateStaff(person.id, input, staff);
      else await createStaff(input, staff);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save.");
      setSaving(false);
    }
  };

  const onDelete = async () => {
    if (!person) return;
    setSaving(true);
    try {
      await deleteStaff(person.id);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete.");
      setSaving(false);
    }
  };

  return (
    <form onSubmit={onSubmit} className="min-w-0">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <button
            type="button"
            onClick={onDone}
            className="inline-flex h-6 w-6 items-center justify-center text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground"
            aria-label="Back to the list"
            title="Back to the list"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          {isEdit ? `Edit ${person?.name}` : "Add person"}
        </DialogTitle>
        <DialogDescription>
          Staff, apprentices, contractors, students — anyone who should show
          on the plan.
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-4 py-4">
        <div className="space-y-2">
          <Label htmlFor="staffName">Full name</Label>
          <Input
            id="staffName"
            value={name}
            onChange={(e) => onName(e.target.value)}
            autoFocus={!isEdit}
            required
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="staffInitials">Initials</Label>
          <Input
            id="staffInitials"
            value={initials}
            onChange={(e) => {
              setInitialsTouched(true);
              setInitials(normaliseInitials(e.target.value));
            }}
            maxLength={5}
            className="w-32 font-mono"
            required
          />
          <p className="text-xs text-muted-foreground">
            The house initials — they go on the calendar blocks, so they must
            be unique.
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="staffTeam">Team</Label>
          <Input
            id="staffTeam"
            value={team}
            onChange={(e) => setTeam(e.target.value)}
            list="staffTeamList"
            placeholder="e.g. Part-145"
            required
          />
          <datalist id="staffTeamList">
            {teams.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
          {teams.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {teams.map((t) => (
                <ChoiceChip key={t} selected={team === t} onClick={() => setTeam(t)}>
                  {t}
                </ChoiceChip>
              ))}
            </div>
          )}
        </div>

        <label className="flex cursor-pointer items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={aircraftTech}
            onChange={(e) => setAircraftTech(e.target.checked)}
            className="mt-0.5 h-4 w-4"
          />
          <span>
            Works on aircraft
            <span className="block text-xs text-muted-foreground">
              Can be put on an aircraft crew, and shows as free when not on one.
            </span>
          </span>
        </label>

        <div className="space-y-2">
          <Label htmlFor="staffLabel">Tag (optional)</Label>
          <Input
            id="staffLabel"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="e.g. Apprentice"
          />
          <div className="flex flex-wrap gap-1.5">
            {TAG_SUGGESTIONS.map((t) => (
              <ChoiceChip
                key={t}
                selected={label === t}
                onClick={() => setLabel(label === t ? "" : t)}
              >
                {t}
              </ChoiceChip>
            ))}
          </div>
        </div>

        <div className="space-y-3 border-t border-foreground/10 pt-3">
          <label className="flex cursor-pointer items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={limited}
              onChange={(e) => setLimited(e.target.checked)}
              className="mt-0.5 h-4 w-4"
            />
            <span>
              Only with us for a period
              <span className="block text-xs text-muted-foreground">
                For temps, contractors and students — or someone leaving. Outside
                these days they drop off the plan by themselves; their history
                stays.
              </span>
            </span>
          </label>
          {limited && (
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="staffFirst">First day</Label>
                <DateInput
                  id="staffFirst"
                  value={firstDay}
                  onChange={(v) => {
                    setFirstDay(v);
                    if (v && lastDay && lastDay < v) setLastDay(v);
                  }}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="staffLast">Last day</Label>
                <DateInput
                  id="staffLast"
                  value={lastDay}
                  min={firstDay || undefined}
                  onChange={setLastDay}
                />
              </div>
            </div>
          )}
        </div>

        {error && (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
      </div>

      <DialogFooter className="flex sm:items-center sm:justify-between">
        <div>
          {isEdit &&
            (deletable ? (
              confirmDelete ? (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-destructive">Delete?</span>
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    onClick={onDelete}
                    disabled={saving}
                  >
                    Yes, delete
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setConfirmDelete(false)}
                  >
                    Cancel
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setConfirmDelete(true)}
                  className="text-destructive hover:text-destructive"
                >
                  Delete
                </Button>
              )
            ) : (
              <span className="text-[11px] text-muted-foreground">
                On the plan already — to take them off, set a last day.
              </span>
            ))}
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={onDone} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? "Saving…" : isEdit ? "Save" : "Add person"}
          </Button>
        </div>
      </DialogFooter>
    </form>
  );
}

// ─── Import ───────────────────────────────────────────────────────────────

function StaffImport({ staff, onDone }: { staff: Staff[]; onDone: () => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<StaffImportRow[] | null>(null);
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const taken = useMemo(() => new Set(staff.map((s) => s.initials.toUpperCase())), [staff]);

  // A row is added unless it has a problem, its initials are taken, or an
  // earlier row in the file uses the same initials.
  const plan = useMemo(() => {
    if (!rows) return [];
    const seen = new Set<string>();
    return rows.map((r) => {
      if (r.problem || !r.input) return { r, status: r.problem ?? "Problem" };
      const key = r.input.initials;
      if (taken.has(key)) return { r, status: "Already on the list" };
      if (seen.has(key)) return { r, status: "Same initials as a row above" };
      seen.add(key);
      return { r, status: null as string | null };
    });
  }, [rows, taken]);
  const toAdd = plan.filter((p) => p.status === null && p.r.input).map((p) => p.r.input!);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setRows(null);
    setFileName(file.name);
    setBusy(true);
    try {
      setRows(await readStaffSheet(file));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't read the file.");
    } finally {
      setBusy(false);
    }
  };

  const onImport = async () => {
    setBusy(true);
    setError(null);
    try {
      await importStaff(toAdd);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed.");
      setBusy(false);
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <button
            type="button"
            onClick={onDone}
            className="inline-flex h-6 w-6 items-center justify-center text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground"
            aria-label="Back to the list"
            title="Back to the list"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          Import people from Excel
        </DialogTitle>
        <DialogDescription>
          First sheet, one person per row, with the headers{" "}
          <span className="font-mono text-foreground">Full name · Initials · Role · Aircraft tech</span>.
          A role like "Part-145 (apprentice)" becomes team Part-145 with the
          tag Apprentice. People already on the list are skipped.
        </DialogDescription>
      </DialogHeader>

      <div className="flex items-center gap-3">
        <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()} disabled={busy}>
          <FileSpreadsheet className="h-3.5 w-3.5" />
          Choose file…
        </Button>
        <span className="truncate text-xs text-muted-foreground">{fileName || "No file chosen"}</span>
        <input
          ref={fileRef}
          type="file"
          accept=".xlsx"
          className="hidden"
          onChange={(e) => {
            void onFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>

      {plan.length > 0 && (
        <div className="border border-foreground/15 text-sm">
          <div className="grid grid-cols-[56px_minmax(0,1fr)_minmax(0,0.8fr)_64px_minmax(0,0.9fr)] gap-3 border-b border-foreground/15 bg-foreground/[0.04] px-3 py-1 text-[10px] font-bold uppercase tracking-spec text-muted-foreground">
            <span>Init.</span>
            <span>Name</span>
            <span>Team</span>
            <span>Aircraft</span>
            <span>Result</span>
          </div>
          {plan.map(({ r, status }) => (
            <div
              key={r.row}
              className={cn(
                "grid grid-cols-[56px_minmax(0,1fr)_minmax(0,0.8fr)_64px_minmax(0,0.9fr)] items-center gap-3 border-b border-foreground/10 px-3 py-1 last:border-b-0",
                status && "text-muted-foreground",
              )}
            >
              <span className="font-mono text-xs font-bold">{r.input?.initials ?? "—"}</span>
              <span className="truncate">
                {r.input?.name ?? `Row ${r.row}`}
                {r.input?.label && (
                  <span className="ml-1.5 border border-foreground/20 px-1 text-[10px] text-muted-foreground">
                    {r.input.label}
                  </span>
                )}
              </span>
              <span className="truncate">{r.input?.team ?? ""}</span>
              <span className="text-xs">{r.input ? (r.input.aircraftTech ? "Yes" : "No") : ""}</span>
              <span className={cn("truncate text-xs", !status && "font-semibold text-sev-green-fg")}>
                {status ?? "Will be added"}
              </span>
            </div>
          ))}
        </div>
      )}

      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={busy}>
          Cancel
        </Button>
        <Button type="button" onClick={onImport} disabled={busy || toAdd.length === 0}>
          {busy && rows ? "Adding…" : `Add ${toAdd.length} ${toAdd.length === 1 ? "person" : "people"}`}
        </Button>
      </DialogFooter>
    </>
  );
}
