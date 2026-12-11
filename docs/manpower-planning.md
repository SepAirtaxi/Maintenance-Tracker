# Manpower planning: project log and hand-over

Multi-session project. Read this first, and keep **Status** current at the end of every session that touches it.

## Status

- **2026-12-11: planning only, nothing built.** Plan agreed with SEP in one session; decisions below. The next session starts with the Outlook export (see "Before building") and Phase 1.

## Why

After seeing the Flightlogger bookings on the Maintenance Calendar, SEP's boss asked to extend the calendar to manpower planning and **retire the maintenance department's Outlook calendar**. Today Outlook holds everything: "OY-CDL in Monday, John on holiday, Jim clocks in later, CAA audit 12.00–14.00". Staff allocation is "quite chaotic" today.

The mechanics' pain is the real driver. They aren't allowed shared access to the Outlook profile. They can only see the plan on the shared hangar screen, mounted ~3 m up, where they have to stand underneath it with mouse and keyboard.

## Decisions (SEP, 2026-12-11)

1. **Maintenance department only.** Pilots never use it.
2. **Writers:** anyone with a login. That's only admin/management, at most about 3 users. Mechanics don't log in, so **staff are a list of people separate from app logins**.
3. **No privacy split:** every user may see "Sick".
4. **Free-text blocks first**, with a few predefined types as shortcuts.
5. **No hours or labour.** The ERP does that. This is allocation and availability only.
6. **No weekend work.**
7. **The booking is the container.** WO or defect → hangar booking → staff put on the booking. Bookings already link `eventIds` + `defectIds`, so staff are just added to the booking. **No per-task allocation:** they don't care whether John does task A and Jim task B. They want to know **which aircraft someone is on, and whether they're free for the next booking.**
8. **A view-only link for the mechanics**, usable on their own phones when and where it suits them, without logging in. This is the feature that fixes the current setup; treat it as core, not an extra.
9. **Repeating entries** (weekly meetings, regular late starts) exist. Look at them during seeding.

## Agreed shape (proposed by Claude, SEP: "sounds like a good plan")

- **Three views on one time scale:**
  - **Aircraft:** today's calendar, unchanged. Weekends stay visible because the aircraft fly then.
  - **People:** one row per mechanic, Monday to Friday, Danish public holidays shaded.
  - **Week plan:** the Outlook-style glance and the proposed default landing view. Five day columns, each with the same fixed groups: Aircraft in · Away / late / early · Department events · Who's on what.

  Fixed groups per kind are the answer to SEP's fear of clutter: in Outlook everything is the same kind of block in one pile.
- **Department lane** (audits, meetings, visits) along the top of all views, with an on/off switch like the Flightlogger one. Entries are free text with optional times and optional attendees.
- **Person blocks:**
  - free text plus shortcuts (Holiday, Sick, Course, Late start, Leaves early);
  - each is either **away** or **at work, just a note**. That one distinction drives availability;
  - all day by default or timed, the same All day pattern as bookings.
  - Non-aircraft jobs ("Stores count") are probably just "at work" note blocks, with no separate concept. Confirm.
- **Allocation:**
  - Crew picker on the booking dialog. Anyone away on those days is greyed out with the reason: information, never a warning.
  - Aircraft blocks show the crew's initials.
  - On the People view, a person's allocation reads as a green block with the tail number.
  - People on nothing read as free.
- **Staff leave the list rather than being deleted**, like released external aircraft, so their history stays.
- **Keep the FL calendar rules:** calm colours (absences in one neutral style with the text on the block), no clash or discrepancy warnings.

## Phases

- **Phase 1: switch off Outlook.**
  - staff list, People view, person blocks, department lane, Week plan, public holidays
  - **the view-only link**
  - one-off import of the Outlook entries. Same approach as AD/SB seeding: Claude sorts them, SEP only gets the doubts.
- **Phase 2: allocation.** Crew on bookings, "who's free", initials on blocks.

  Once this is built, crew allocation also has to show on the view-only link. It's the mechanics' main question: "which aircraft am I on?".

## Technical notes for the builder

- **The view-only link needs a server-side route.** Every Firestore read today requires sign-in (`firestore.rules`). The likely way is a Vercel function, same pattern as `api/flightlogger-*.ts`:
  - It reads with a service account (new Vercel env secret) and returns only calendar data.
  - It needs a secret key in the URL that can be **rotated** to kill a leaked link.
  - It returns no WO numbers or details beyond what the plan needs.
- **The link page must be phone-first.** Probably the Week plan or a day list, not the wide grid.
- **Booking gets a staff list.** Absent means none, so no migration. The calendar and overlap logic keep using `lib/bookingTime.ts`.

## Before building / open questions

- **Homework for SEP:** export a month or two of the Outlook calendar, so the real contents shape the import and the block shortcuts.
- **One link for everyone, or a personal link per mechanic** ("my week")?
- **What the link shows:** is free text on sick days fine on phones outside the building? SEP said no privacy split for logged-in users; confirm the same holds for the link.
- **Repeating entries:** how to model them. Decide during seeding.
- **Aircraft entries in Outlook** probably duplicate hangar bookings already in the app. Check them during import rather than copying them blindly.
