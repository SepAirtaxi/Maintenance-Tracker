import { Fragment, useMemo, type ReactNode } from "react";
import { format, isToday } from "date-fns";
import { Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { OPTION_EDGE, OptionTag } from "@/components/calendar/OptionTag";
import { isExternal } from "@/lib/fleet";
import { isBookingOver } from "@/lib/bookingTime";
import { buildBookingGroups, type BookingGroup } from "@/lib/bookingDisplay";
import { publicHoliday } from "@/lib/workdays";
import {
  bookingTouchesDay,
  bookingsForPersonOnDay,
  compareStaff,
  crewIdsOnDay,
  deptEventClock,
  entryCoversDay,
  entryLabel,
  firstName,
  groupByTeam,
  isAwayAllDay,
  mergeRuns,
  onListOn,
  packLanes,
} from "@/lib/manpower";
import {
  DEPT_BLOCK_CLASS,
  EntryText,
  entryBlockClass,
} from "@/components/calendar/manpowerUi";
import type {
  Aircraft,
  Booking,
  Defect,
  DeptEvent,
  MaintenanceEvent,
  Staff,
  StaffEntry,
} from "@/types";

type Props = {
  // Monday to Friday of the week on screen.
  days: Date[];
  fleet: Aircraft[];
  bookings: Booking[];
  events: MaintenanceEvent[];
  defects: Defect[];
  staff: Staff[];
  entries: StaffEntry[];
  deptEvents: DeptEvent[];
  readOnly: boolean;
  onSelectBooking: (b: Booking) => void;
  onSelectEntry: (e: StaffEntry) => void;
  onSelectDeptEvent: (e: DeptEvent) => void;
  onCreateBooking: (tail: string, day: Date) => void;
  onCreatePerson: (staffId: string | null, day: Date) => void;
  onCreateDept: (day: Date) => void;
};

const LABEL_COL = "132px";

// The week at a glance — what replaces the Outlook calendar. Five day
// columns and the same fixed groups every week: Department · In hangar ·
// Away & notes · Free. Only exceptions are listed: anyone not under "Away"
// is at work, so it stays calm however many people there are.
export default function WeekBoard({
  days,
  fleet,
  bookings,
  events,
  defects,
  staff,
  entries,
  deptEvents,
  readOnly,
  onSelectBooking,
  onSelectEntry,
  onSelectDeptEvent,
  onCreateBooking,
  onCreatePerson,
  onCreateDept,
}: Props) {
  const staffById = useMemo(() => new Map(staff.map((s) => [s.id, s])), [staff]);
  const eventsById = useMemo(() => new Map(events.map((e) => [e.id, e])), [events]);
  const defectsById = useMemo(() => new Map(defects.map((d) => [d.id, d])), [defects]);
  const now = new Date();

  // ── Department lanes ──
  const deptLanes = useMemo(() => {
    const items = deptEvents
      .map((e) => {
        const idx = days
          .map((d, i) => (entryCoversDay(e, d) ? i : -1))
          .filter((i) => i >= 0);
        if (idx.length === 0) return null;
        return { e, start: idx[0], end: idx[idx.length - 1] + 1 };
      })
      .filter((x): x is { e: DeptEvent; start: number; end: number } => !!x)
      .sort((a, b) => (a.e.startTime ?? "").localeCompare(b.e.startTime ?? ""));
    const { lanes, laneOf } = packLanes(items);
    return Array.from({ length: Math.max(1, lanes) }, (_, lane) =>
      items.filter((it) => laneOf.get(it) === lane),
    );
  }, [deptEvents, days]);

  // ── Aircraft in the hangar this week: one row per tail ──
  const hangarRows = useMemo(() => {
    const tails = new Set<string>();
    for (const b of bookings) if (days.some((d) => bookingTouchesDay(b, d))) tails.add(b.tailNumber);
    const byTail = new Map(fleet.map((a) => [a.tailNumber, a]));
    const rank = (t: string) => {
      const a = byTail.get(t);
      return a && isExternal(a) ? 1 : 0;
    };
    return Array.from(tails)
      .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
      .map((tail) => {
        const tailBookings = bookings.filter((b) => b.tailNumber === tail);
        const cols = days.map((d) => tailBookings.filter((b) => bookingTouchesDay(b, d)));
        const runs = mergeRuns(
          cols.map((bs, i) => ({ bs, day: days[i] })),
          ({ bs, day }) =>
            bs.length === 0
              ? null
              : bs.map((b) => `${b.id}:${crewIdsOnDay(b, day).sort().join(",")}`).join("|"),
        );
        const aircraft = byTail.get(tail) ?? null;
        return { tail, aircraft, runs };
      });
  }, [bookings, days, fleet]);

  // ── People with something on this week ──
  const awayRows = useMemo(() => {
    const people = new Map<string, StaffEntry[]>();
    for (const e of entries) {
      if (!days.some((d) => entryCoversDay(e, d))) continue;
      const s = staffById.get(e.staffId);
      if (!s) continue;
      const arr = people.get(s.id) ?? [];
      arr.push(e);
      people.set(s.id, arr);
    }
    const order = groupByTeam(staff.filter((s) => people.has(s.id))).flatMap((g) => g.people);
    return order.map((s) => {
      const mine = people.get(s.id) ?? [];
      const cols = days.map((d) => mine.filter((e) => entryCoversDay(e, d)));
      const runs = mergeRuns(cols, (es) =>
        es.length === 0 ? null : es.map((e) => e.id).sort().join("|"),
      );
      return { person: s, runs };
    });
  }, [entries, days, staff, staffById]);

  // ── Free aircraft techs per day ──
  const freeByDay = useMemo(
    () =>
      days.map((d) => {
        if (publicHoliday(d)?.official) return null;
        return staff
          .filter((s) => s.aircraftTech && onListOn(s, d))
          .filter(
            (s) =>
              !entries.some((e) => e.staffId === s.id && isAwayAllDay(e) && entryCoversDay(e, d)) &&
              bookingsForPersonOnDay(s.id, bookings, d).length === 0,
          )
          .sort(compareStaff);
      }),
    [days, staff, entries, bookings],
  );

  const gridTemplateColumns = `${LABEL_COL} repeat(${days.length}, minmax(0, 1fr))`;
  let row = 1;
  const nextRow = () => ++row;

  // Clickable empty day cells behind a row's blocks.
  const dayCells = (
    r: number,
    onClick: ((d: Date) => void) | null,
    hint: string,
    first: boolean,
  ) =>
    days.map((d, i) => (
      <button
        key={`bg-${r}-${i}`}
        type="button"
        disabled={readOnly || !onClick}
        onClick={() => onClick?.(d)}
        aria-label={`${hint} on ${format(d, "PP")}`}
        style={{ gridRow: r, gridColumn: i + 2 }}
        className={cn(
          "group/cell flex min-h-[30px] items-center justify-end border-l border-foreground/[0.07] pr-1 transition-colors",
          first ? "border-t border-t-foreground/20" : "border-t border-t-foreground/[0.06]",
          isToday(d) && "bg-accent/10",
          publicHoliday(d)?.official && "bg-foreground/[0.04]",
          !readOnly && onClick ? "hover:bg-accent/15" : "cursor-default",
        )}
      >
        {!readOnly && onClick && (
          <Plus className="h-3 w-3 text-muted-foreground opacity-0 group-hover/cell:opacity-100" />
        )}
      </button>
    ));

  const span = (r: number, start: number, end: number) => ({
    gridRow: r,
    gridColumn: `${start + 2} / ${end + 2}`,
  });

  return (
    <div className="border border-foreground/20 bg-card">
      <div className="grid" style={{ gridTemplateColumns }}>
        {/* Header */}
        <div
          className="border-b border-foreground/15 bg-foreground/[0.04]"
          style={{ gridRow: 1, gridColumn: 1 }}
        />
        {days.map((d, i) => {
          const hol = publicHoliday(d);
          const today = isToday(d);
          return (
            <div
              key={`h-${i}`}
              style={{ gridRow: 1, gridColumn: i + 2 }}
              className={cn(
                "flex items-baseline gap-2 border-b border-l border-foreground/15 bg-foreground/[0.04] px-2 py-1.5",
                today && "bg-accent/25",
              )}
            >
              <span className="text-[10px] font-bold uppercase tracking-spec text-muted-foreground">
                {format(d, "EEE")}
              </span>
              <span className={cn("font-mono text-sm tabular-nums", today ? "font-bold" : "font-semibold")}>
                {format(d, "dd.MM")}
              </span>
              {today && (
                <span className="text-[9px] font-bold uppercase tracking-spec text-accent-foreground">
                  Today
                </span>
              )}
              {hol && (
                <span
                  className={cn(
                    "ml-auto truncate text-[10px]",
                    hol.official ? "font-semibold text-foreground/70" : "text-muted-foreground",
                  )}
                  title={hol.official ? "Public holiday" : "Often a day off"}
                >
                  {hol.name}
                </span>
              )}
            </div>
          );
        })}

        {/* ─── Department ─── */}
        {deptLanes.map((lane, li) => {
          const r = nextRow();
          return (
            <Fragment key={`dept-${li}`}>
              <SectionLabel row={r} first={li === 0} label="Department" />
              {dayCells(r, onCreateDept, "Add department event", li === 0)}
              {lane.map(({ e, start, end }) => {
                const clock = deptEventClock(e);
                const who = e.attendeeIds
                  .map((id) => staffById.get(id)?.initials)
                  .filter(Boolean)
                  .join(" ");
                return (
                  <button
                    key={e.id}
                    type="button"
                    onClick={() => onSelectDeptEvent(e)}
                    style={span(r, start, end)}
                    title={[e.title, clock, who].filter(Boolean).join(" · ")}
                    className={cn(
                      "z-10 m-1 flex min-w-0 items-center gap-1.5 border px-1.5 py-0.5 text-left text-xs transition-colors",
                      DEPT_BLOCK_CLASS,
                    )}
                  >
                    {clock && <span className="shrink-0 font-mono text-[10px] font-semibold">{clock}</span>}
                    <span className="truncate font-medium">{e.title}</span>
                    {who && <span className="ml-auto shrink-0 font-mono text-[10px] opacity-75">{who}</span>}
                  </button>
                );
              })}
            </Fragment>
          );
        })}

        {/* ─── In hangar ─── */}
        {hangarRows.length === 0 ? (
          (() => {
            const r = nextRow();
            return (
              <Fragment key="hangar-empty">
                <SectionLabel row={r} first label="In hangar" />
                <div
                  style={{ gridRow: r, gridColumn: `2 / ${days.length + 2}` }}
                  className="flex items-center border-t border-foreground/20 px-3 py-1.5 text-xs italic text-muted-foreground"
                >
                  No aircraft in the hangar this week.
                </div>
              </Fragment>
            );
          })()
        ) : (
          hangarRows.map(({ tail, aircraft, runs }, ti) => {
            const r = nextRow();
            const external = !!aircraft && isExternal(aircraft);
            return (
              <Fragment key={`hangar-${tail}`}>
                <SectionLabel
                  row={r}
                  first={ti === 0}
                  label="In hangar"
                  aside={
                    <span
                      className={cn(
                        "font-mono text-xs font-bold tracking-stamp",
                        external && "text-ext-fg",
                      )}
                    >
                      {tail}
                    </span>
                  }
                />
                {dayCells(r, (d) => onCreateBooking(tail, d), `Book ${tail}`, ti === 0)}
                {runs.map((run) => {
                  const dayBookings = run.first.bs;
                  return (
                    <div key={`${tail}-${run.start}`} style={span(r, run.start, run.end)} className="z-10 m-1 flex min-w-0 gap-1">
                      {dayBookings.map((b) => {
                        const crew = crewIdsOnDay(b, run.first.day)
                          .map((id) => staffById.get(id))
                          .filter((s): s is Staff => !!s)
                          .sort(compareStaff);
                        const groups = buildBookingGroups(
                          b.eventIds.map((id) => eventsById.get(id)).filter((e): e is MaintenanceEvent => !!e),
                          b.defectIds.map((id) => defectsById.get(id)).filter((d): d is Defect => !!d),
                          b,
                        );
                        const notes = b.notes?.trim() || null;
                        const over = isBookingOver(b, now);
                        return (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => onSelectBooking(b)}
                            title={[
                              tail,
                              b.option ? "Option (may still change)" : null,
                              describeGroups(groups),
                              notes,
                              crew.length > 0 ? `Crew: ${crew.map((s) => s.name).join(", ")}` : "No crew yet",
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                            className={cn(
                              "flex min-w-0 flex-1 items-center gap-1 border px-1.5 py-0.5 text-left text-xs transition-colors",
                              over
                                ? "border-hangar-past-edge bg-hangar-past-bg text-hangar-past-fg hover:bg-hangar-past-bg/70"
                                : "border-hangar-edge bg-hangar-bg text-hangar-fg hover:bg-hangar-bg/75",
                              b.option && OPTION_EDGE,
                            )}
                          >
                            {/* Crew first, then what's booked (WO +
                                events/defects + notes), cut off when short. */}
                            <span className="flex shrink-0 items-center gap-1 pr-0.5">
                              {crew.length === 0 ? (
                                <span className="italic opacity-60">no crew yet</span>
                              ) : (
                                crew.map((s) => (
                                  <span key={s.id} className="bg-hangar-fg/10 px-1 font-mono text-[11px] font-bold">
                                    {s.initials}
                                  </span>
                                ))
                              )}
                            </span>
                            <span className="h-3 w-px shrink-0 bg-hangar-fg/25" aria-hidden />
                            {b.option && <OptionTag />}
                            <BookedWork groups={groups} notes={notes} />
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </Fragment>
            );
          })
        )}

        {/* ─── Away & notes ─── */}
        {awayRows.map(({ person, runs }, pi) => {
          const r = nextRow();
          return (
            <Fragment key={`away-${person.id}`}>
              <SectionLabel
                row={r}
                first={pi === 0}
                label="Away & notes"
                aside={
                  <span className="flex min-w-0 items-baseline gap-1.5" title={person.name}>
                    <span className="font-mono text-xs font-bold tracking-stamp">{person.initials}</span>
                    <span className="truncate text-xs text-muted-foreground">{firstName(person)}</span>
                  </span>
                }
              />
              {dayCells(r, (d) => onCreatePerson(person.id, d), `Add for ${person.initials}`, pi === 0)}
              {runs.map((run) => (
                <div key={`${person.id}-${run.start}`} style={span(r, run.start, run.end)} className="z-10 m-1 flex min-w-0 gap-1">
                  {run.first.map((e) => (
                    <button
                      key={e.id}
                      type="button"
                      onClick={() => onSelectEntry(e)}
                      title={`${person.name} · ${entryLabel(e)}`}
                      className={cn(
                        "min-w-0 flex-1 truncate border px-1.5 py-0.5 text-left text-xs transition-colors",
                        entryBlockClass(e),
                      )}
                    >
                      <EntryText entry={e} label={entryLabel(e)} />
                    </button>
                  ))}
                </div>
              ))}
            </Fragment>
          );
        })}
        {!readOnly &&
          (() => {
            const r = nextRow();
            return (
              <Fragment key="away-add">
                <SectionLabel
                  row={r}
                  first={awayRows.length === 0}
                  label="Away & notes"
                  aside={
                    <span className="text-[11px] text-muted-foreground">
                      {awayRows.length === 0 ? "Nobody away" : "+ Someone else"}
                    </span>
                  }
                />
                {dayCells(
                  r,
                  (d) => onCreatePerson(null, d),
                  "Add someone away or a note",
                  awayRows.length === 0,
                )}
              </Fragment>
            );
          })()}

        {/* ─── Free ─── */}
        {(() => {
          const r = nextRow();
          return (
            <Fragment key="free">
              <SectionLabel
                row={r}
                first
                label="Free"
                aside={<span className="text-[11px] text-muted-foreground">on no aircraft</span>}
              />
              {freeByDay.map((people, i) => (
                <div
                  key={`free-${i}`}
                  style={{ gridRow: r, gridColumn: i + 2 }}
                  className={cn(
                    "flex min-h-[30px] flex-wrap content-center items-center gap-1 border-l border-t border-l-foreground/[0.07] border-t-foreground/20 px-1.5 py-1",
                    isToday(days[i]) && "bg-accent/10",
                  )}
                >
                  {people === null ? (
                    <span className="text-[11px] italic text-muted-foreground">holiday</span>
                  ) : people.length === 0 ? (
                    <span className="text-[11px] text-muted-foreground">—</span>
                  ) : (
                    people.map((s) => (
                      <span
                        key={s.id}
                        title={s.name}
                        className="border border-foreground/20 bg-card px-1 font-mono text-[11px] font-semibold"
                      >
                        {s.initials}
                      </span>
                    ))
                  )}
                </div>
              ))}
            </Fragment>
          );
        })()}
      </div>
      {staff.length === 0 && (
        <p className="border-t border-foreground/15 px-3 py-2 text-xs text-muted-foreground">
          No people on the list yet — open the People tab and use{" "}
          <span className="font-semibold text-foreground">Manage people</span> to add them
          or import the Excel list.
        </p>
      )}
    </div>
  );
}

// "WO 1234 · 100 h inspection · Oil leak | Pitot heater" — the whole of what's
// booked, in the same groups as the Aircraft tab's blocks.
function describeGroups(groups: BookingGroup[]): string {
  return groups
    .map((g) =>
      [g.wo ? `WO ${g.wo}` : null, ...g.items.map((it) => it.label)].filter(Boolean).join(" · "),
    )
    .join(" | ");
}

function BookedWork({ groups, notes }: { groups: BookingGroup[]; notes: string | null }) {
  if (groups.length === 0) {
    return <span className="min-w-0 truncate">{notes ?? "Booking"}</span>;
  }
  return (
    <span className="flex min-w-0 items-center gap-1 overflow-hidden whitespace-nowrap">
      {groups.map((g, gi) => (
        <Fragment key={gi}>
          {gi > 0 && <span className="shrink-0 opacity-50">|</span>}
          {g.wo && (
            <span className="shrink-0 bg-hangar-fg/10 px-1 font-mono text-[10px] font-bold">
              WO {g.wo}
            </span>
          )}
          <span className="min-w-0 truncate">
            {g.items.map((it, ii) => (
              <span key={ii} className={cn(it.resolved && "line-through opacity-60")}>
                {ii > 0 ? " · " : ""}
                {it.label}
              </span>
            ))}
          </span>
        </Fragment>
      ))}
      {notes && <span className="min-w-0 truncate italic opacity-80">· {notes}</span>}
    </span>
  );
}

// Left-hand label cell. The section name only shows on its first row; every
// row can carry its own tag (tail, initials).
function SectionLabel({
  row,
  first,
  label,
  aside,
}: {
  row: number;
  first: boolean;
  label: string;
  aside?: ReactNode;
}) {
  return (
    <div
      style={{ gridRow: row, gridColumn: 1 }}
      className={cn(
        "flex min-w-0 flex-col justify-center px-2 py-1",
        first ? "border-t border-foreground/20" : "border-t border-foreground/[0.06]",
      )}
    >
      {first && (
        <span className="text-[9px] font-bold uppercase tracking-spec text-muted-foreground">
          {label}
        </span>
      )}
      {aside}
    </div>
  );
}
