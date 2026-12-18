# Manpower planning: project log and hand-over

Multi-session project. Read this first, and keep **Status** current at the end of every session that touches it.

## Status

- **2026-12-11: planning only.** Plan agreed with SEP in one session; decisions below.
- **2026-12-14: round 1 built** (not yet deployed / tested by SEP). Calendar tabs Week · Aircraft · People, people list + Excel import, person entries, department events, crew on bookings (whole visit or some days), crew initials on the Aircraft tab, the card's booking chips and the booking view. See "Built (round 1)" below.
  - **Needs the Firestore rules published** (`staff`, `staffEntries`, `deptEvents` are new, members only) before anything shows.
  - **Seeding:** SEP's list (`temp/staff.xlsx`, 17 people, gitignored) loads via Calendar → People → Manage people → Import from Excel. Not loaded by Claude.
  - **Next:** SEP tries it; then the mechanics' access (see decision 8, corrected); then the Outlook import once SEP can get an export (SEP isn't the Outlook calendar's owner).
- **2026-12-14 (later): first feedback round done.** SEP tested on dev (rules published, people imported) and asked for: everything booked visible on the Week board's aircraft blocks; last day following the first; "+ New" asking for the day first; real colours on people/department blocks; a Birthday entry with a Danish flag. All built (see "Feedback round 1"). SEP is deploying to production next.
- **2026-12-14 (evening): second feedback round done** (see "Feedback round 2"): crew back on the left of the Week board's aircraft blocks; a click on a person entry or department event opens an overview with Edit (like bookings); crew shown on the Overview's event/defect rows + a crew button there; a Day view on the People tab. Phone link dropped — mechanics use laptops (decision 8 corrected).
  - Mechanics' access decided the same evening: one shared view-only login (decision 26).
- **2026-12-14 (late): repeats, AOG duty and the shared view-only login built** (see "Round 3"). Outlook export done via Outlook classic (`sample/calendartest2.CSV`); import decisions recorded under open question 2.
- **2026-12-14 (night): round 4 built** (see "Round 4"): department events on each attendee's row; Option bookings; the anonymous "View only" button and self sign-up removed (login page says who to ask); "Holiday" shown as "Off"; the Outlook import (cleaned file + an import screen in the People manager).
  - **Next:** SEP does the set-up steps (open question 1) and runs the import (open question 2).
- **2026-12-15: "Off" → "Off work", drawn grey.** SEP's last correction before showing it to colleagues — next feedback comes from production use.
- **2026-12-18: crew picker's "who's busy" info made readable.** SEP found the run-on "Away: … / On other aircraft: …" text too dense. It is now one line per person with tags in date order (see the Availability rule).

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
8. **The mechanics must be able to see the plan themselves.** This is the feature that fixes the current setup; treat it as core, not an extra. **Corrected 2026-12-14:** "on their own phones" was Claude's assumption, never SEP's request. Mechanics use **laptops** — small ThinkPads (~1280 px wide) at work tables with their own dual external monitors (~1920 px), which they almost always use. Everything they see must work at **1280 and 1920**. How they get in (a read-only login vs a link) is open — see open questions.
9. **Repeating entries** (weekly meetings, regular late starts) exist. Look at them during seeding.

## Decisions (SEP, 2026-12-14)

10. **One calendar, three tabs — not several calendars.** Week (default landing) · Aircraft · People. Same entries everywhere; you plan in the Calendar and everything else shows it. SEP: "good approach … start the build from this and adjust from there."
11. **Who's on the list: the maintenance department only**, but including office staff (CAMO, planning, logistics, management, facility) — absence planning concerns everyone. **"Works on aircraft"** marks who may go on a crew ("so I can't put our facility keeper in charge of replacing an engine").
12. **Only the ~3 logged-in planners write.** Everyone else views.
13. **The calendar records holidays; approval is irrelevant here.**
14. **Crews can change during a visit** → partial allocation, but **layered**: ticking a person = whole visit; "Only some days" opens day buttons for that person. No date/time fields for it.
15. **People can be added in-app** — contractors, erhvervspraktik students, temps. "Only with us for a period" (first/last day): outside it they drop off rows and pickers by themselves. The same last day is how someone leaves.
16. **Sick = just "Sick"**, never a reason (health data, and more people will see the plan than today). Claude's proposal, not objected to.
17. **Working from home** is its own shortcut and counts as **at work** (sand block, not away). Only office staff do it: "Mechanics never work from home" — the rare exception gets entered as a course or similar, so no special handling for aircraft techs.
18. **"+ New" assumes no day** — each dialog asks for it first (SEP: "this should be the first thing to enter"). A click in the grid still fills the day in.
19. **Every block gets a light colour**, like the booking blocks: transparent/grey blocks "don't catch the eye".
20. **A click shows before it edits:** person entries and department events open an overview with an Edit button, like hangar bookings (SEP asked for person entries; department events follow for consistency).
21. **Crew shows on the Overview too**, on the event and defect rows, and can be changed there (an Actions button). The crew still belongs to the hangar visit — the Overview is a shortcut into the same thing.
22. **The People tab has a Day view** (like the Aircraft tab): hours across, one row per person.
23. **Repeating entries are built now**, not at seeding (SEP: "a solid repetitive feature"). Example: the weekly production meeting, Fridays 09:30–11:00 with HOX, JKN, TAU, HUB, SEP.
24. **AOG duty** ("AOG vagt") is Logistics' weekend phone duty, repeating by default: KAK and ACL take alternate weekends. Its own entry type, at work.
25. **Interns and temporary apprentices are entered as they are** (SEP doesn't know the agreements); people who've left or passed away aren't imported.
26. **One shared, company-wide view-only login** instead of personal logins or a link (SEP: "I do not want to be the user-manager for all our non-techy colleagues"). It sees what members see, people data included, and changes nothing.
27. **A department event shows on each involved person's row** on the People tab (as well as in the department lane).
28. **"Option" bookings** (SEP): a visit planned with OPS at the production meeting that may still change. It counts as booked like any other; it only carries an *Option* tag (dashed edge on the block).
29. **The shared login replaces the anonymous "View only" button**, and there's no self sign-up: the login page says to ask sep@aircat.dk (SEP hands out the shared password, and makes member logins).
30. **Ferie / fri / afspadsering are one thing: "Off work"** (SEP doesn't know the difference; the note can say more). Stored type stays `holiday`. Drawn **mid grey** with white text (SEP, 2026-12-15: plain "Off" in heather was confusing); a lighter grey once it's over.
32. **Weekends stay off the People grid and Week board for now** (SEP, 2026-12-15: month view is already dense). Weekend entries may be wanted later — nothing stored stops that (see "Weekends later").
31. **The import cleans up as it goes** (SEP): spelling, wrong times and other human errors are corrected; Danish/English mixing is fine. Interns came in as department events (as they were in Outlook) — Claude's choice, SEP may prefer people.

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

## Built (round 1, 2026-12-14)

- **Data** (all members-only in `firestore.rules`):
  - `staff`: name, initials (unique), team (free text), `aircraftTech`, optional `label` tag, optional `firstDay`/`lastDay`. Delete only if never used; otherwise set a last day.
  - `staffEntries`: `type` (holiday / sick / course / wfh / late / early / birthday / other), `away`, whole days `from`/`to`, optional `startTime`/`endTime` on single days. Late start stores the arrival as `endTime`, leaves early the leaving time as `startTime`. Sick never stores text.
  - `deptEvents`: title, days, optional times, optional `attendeeIds`.
  - `Booking.crew: { staffId, days: string[] | null }[]` — `null` = whole visit; else "YYYY-MM-DD" keys. Absent = none, no migration. Saving tidies it (`finaliseCrew`): days outside the visit drop, a full set becomes whole visit.
- **Logic:** `src/lib/manpower.ts` (who's on what on a day, away-all-day vs part-day, labels, lane packing) and `src/lib/workdays.ts` (day keys, Mon–Fri, Danish holidays incl. Grundlovsdag/Juleaften/Nytårsaften shown lighter). Use them, don't re-derive.
- **Availability rule:** away for the whole day = not available. Part-day absences (late start, dentist 10–12) and at-work notes leave the person available. Never a warning — under its chips the crew picker lists, one line per person who has something on, their other commitments during the visit as tags in date order (green = another aircraft, grey/heather = away, "whole visit" when it covers every day; initials in navy when that person is on this visit too). Plain information.
- **Calendar tabs** (`?view=aircraft|people`; Week is the default; at the time view-only accounts only got Aircraft — since round 4 everyone signed in sees all three):
  - **Week** (`WeekBoard`): Mon–Fri columns; rows grouped Department · In hangar (one row per tail, crew initials per day) · Away & notes (one row per person with something on) · Free (aircraft techs on no aircraft and not away). Click a day in any row to add to it; a "+ Someone else" row for people not yet listed.
  - **Aircraft** (`CalendarGrid`): as before, plus crew initials on the green blocks (faded = some days only) and a Department row on top (toggle).
  - **People** (`PeopleGrid`): Week / Month, Mon–Fri, grouped by team (teams with aircraft techs first). Grey = away (dashed = at work / part-day), green = the aircraft they're on. Click a day or **drag across several** → the "what's happening" dialog for that person and those days.
- **Dialogs:** `PersonEntryDialog` (shortcuts Holiday / Sick / Course / Late start / Leaves early / Other, plus "On aircraft" chips for hangar visits on those days), `DeptEventDialog`, `NewEntryChooser` (the one "+ New": three big choices), `StaffManagerDialog` (list, add/edit, import from Excel), `CrewPicker` inside `BookingDialog` (Calendar and Overview).
- **Propagation:** overview card booking chips show crew initials (members only); `BookingViewDialog` has a Crew box.

## Feedback round 1 (2026-12-14)

- **Week board aircraft blocks show everything booked:** WO chips + event/defect titles + notes (same groups as the Aircraft tab), crew initials on the right, "no crew yet" faint. Never an empty block.
- **Last day follows the first day** (`followFirstDay` in `lib/workdays.ts`): a single-day range moves along; a longer one keeps its last day unless it would end up before the first. Used in the person, department and booking dialogs; the people period just clamps.
- **"+ New" → person:** day fields first and empty (first day focused), then Who, then what. "+ New" → department event: day empty too.
- **Colours** (tokens in `index.css`): `away-*` heather = away all day; `atwork-*` sand = at work but worth knowing (home, late start, leaves early, birthday, notes); `dept-*` slate = department events. Past entries at 60 % opacity. Amber stays "today".
- **Birthday** (`type: "birthday"`): at work, one day, **repeats every year** from the year entered (`entryCoversDay`), drawn Danish flag (`DanishFlag` SVG — the flag emoji shows as "DK" on Windows).
- Labels tidied: "Leaves early · 14:30", "Late start · 10:00".

## Feedback round 2 (2026-12-14, evening)

- **Week board aircraft blocks:** crew initials back on the **left**, then a thin divider, then the booked work. (SEP's note was cut off after "…appears on the right side of the"; Claude read it as "move it back". Confirm with SEP.)
- **View first** (`components/calendar/EntryViewDialogs.tsx`): `PersonEntryViewDialog` (what + away/at work, when, length or "every year" for birthdays, note, added by) and `DeptEventViewDialog` (when, clock, who's involved, added by). Close / Edit. Used from every tab.
- **Overview crew:** `CrewTag` (initials at the right end of the title cell, fainter = some days) and `CrewButton` in the Actions strip (`components/overview/CrewMarks.tsx`), on event and defect rows, from the item's current/upcoming visits (`upcomingBookingsForTail`, same as the card's chips). Actions column widened 144 → 168 px. `CrewDialog` opens the crew picker for each visit the item is booked into; with no visit it offers **Book a hangar visit** with the item already ticked (`BookingDialog` prefill now takes `eventIds` / `defectIds`). Members with a people list only.
- **People Day view** (`PeopleDayGrid.tsx`): 06–22, widening like the Aircraft day view; late start drawn from the start of the day to the arrival, leaving early from the departure to the end; timed course/notes exact; crew blocks at the visit's hours; department lane with hour clicks; now line. Prev/next step over weekends. A date click in the People week/month view opens the People day (not the Aircraft day any more).
- `PersonLabel` moved to `manpowerUi.tsx` (shared by both People views).

## Round 3 (2026-12-14, late)

- **Repeats** (`lib/repeat.ts`, `RepeatField.tsx`): person entries and department events get `repeat: { everyWeeks 1–4, weekdays, until, skip }` — the stored doc is the series and its days are the first time. Single-day items can repeat on several weekdays; multi-day ones on their first day's weekday. No end, or an end date. `expandSeries` spells a series out for the days on screen (occurrence id `<id>@<YYYY-MM-DD>`, `seriesId`, `occurrenceKey`); the Calendar page expands for its window, the crew pickers for a year back / two ahead (`planningWindow`). Birthdays keep their own yearly rule and never take a repeat.
- **One date or the series**, like Outlook: the view dialog of a repeating item offers *Edit this one* and *Edit the series*. Changing one date saves a separate one-off and adds the date to `skip` (one batch); deleting one date only adds it to `skip`. A small repeat mark shows on person blocks.
- **Person can be changed when editing** (a swap: "Andreas takes this weekend" = edit this one, pick ACL).
- **AOG duty** type (`aog`, at work, sand): picking it on a new entry turns on *every 2 weeks*, and a single Friday stretches to the Monday.
- **Shared view-only login** (`lib/access.ts` + `firestore.rules`): `isViewer` now also covers it (every screen read-only, no profile, no name gate, no background writes); new `seesPeople` (members + shared login) opens the Week / People tabs, crew and people data. Rules: `isSharedViewer()` is a token-only check (no document reads, so batches are unaffected); `isMember()` excludes it; staff / staffEntries / deptEvents read with `seesPeople()`.

## Round 4 (2026-12-14, night)

- **Department events on people's rows** (`PeopleGrid`, `PeopleDayGrid`): a `dept` block kind for events the person is involved in, slate like the lane; follows the Department toggle.
- **Option bookings:** `Booking.option` (absent = false; `BookingInput.option`, omitted on update = unchanged; in the audit text). Tick box in the booking dialog; `OptionTag` + `OPTION_EDGE` (dashed) in `components/calendar/OptionTag.tsx`, shown on the Aircraft calendar, Week board, booking view, card chips (an OPTION cell), and as a dashed edge on People blocks.
- **Login:** `LoginPage` is sign-in only, with "No login, or forgot it? Ask sep@aircat.dk" (`ACCESS_CONTACT_EMAIL` in `lib/access.ts`). `AuthContext` lost `signUp` / `signInAsViewer`; a leftover anonymous session is signed out on load. `isViewer` = the shared login; `seesPeople` = anyone signed in. Rules: `signedIn()` now refuses anonymous sessions, so they read nothing.
- **Outlook import:** `lib/outlookImport.ts` (file format `outlook-import-1`, `parseImportFile`, `planImport` against live data — new / update / already there / problem) and `components/calendar/OutlookImport.tsx` (preview with tick boxes, Outlook original + what was cleaned per row, "Left out" list, writes one by one, stops on the first error). Opened from the People manager (`StaffManagerDialog` → *Import Outlook calendar*, members only).

## Weekends later

Stored data already covers weekends: entries and bookings are day ranges (holidays and AOG duty span Sat/Sun), and repeats are whole weeks. Only the screens leave Sat/Sun out. Showing them later is a display change — narrow weekend columns, or weekends shown only when something is on them. Things to revisit then: `crewOnDay` (crew count Mon–Fri only), `weekdaysBetween` (the "Length" in view dialogs), the People tab's day stepping, and the repeat picker's Mon–Fri weekday chips.

## Phases

- **Phase 1: switch off Outlook.**
  - staff list, People view, person blocks, department lane, Week plan, public holidays
  - **the mechanics' access** (laptops — decision 8)
  - one-off import of the Outlook entries. Same approach as AD/SB seeding: Claude sorts them, SEP only gets the doubts.
- **Phase 2: allocation.** Crew on bookings, "who's free", initials on blocks.

  Once this is built, crew allocation also has to show wherever the mechanics look. It's their main question: "which aircraft am I on?".

## Technical notes for the builder

- **If the mechanics get a link rather than a login**, it needs a server-side route. Every Firestore read today requires sign-in (`firestore.rules`). The likely way is a Vercel function, same pattern as `api/flightlogger-*.ts`:
  - It reads with a service account (new Vercel env secret) and returns only calendar data.
  - It needs a secret key in the URL that can be **rotated** to kill a leaked link.
  - It returns no WO numbers or details beyond what the plan needs.
- **Booking gets a staff list.** Absent means none, so no migration. The calendar and overlap logic keep using `lib/bookingTime.ts`.

## Open questions / next steps

1. **SEP's set-up steps** (round 4): publish `firestore.rules` and deploy; in the Firebase console turn **off** the *Anonymous* sign-in provider and, under Authentication → Settings → User actions, untick *Enable create (sign-up)*; create `visning@aircat.dk` (Authentication → Users → Add user) with a strong password; check the Users list for accounts nobody recognises and delete them. New member logins are made the same way (console → Add user). The shared address is fixed in `src/lib/access.ts` **and** `firestore.rules` (`isSharedViewer`) — change both together.
2. **Outlook import — ready to run** (People manager → *Import Outlook calendar*, load `temp/outlook-import.json`). Built from `sample/calendartest2.CSV` with `temp/outlook-build.py` (both gitignored: names). For a fresher export: `python -I temp/outlook-build.py <export.CSV> temp/staff.xlsx <first day> temp/outlook-import.json`. Export via **Outlook classic** (File → Open & Export → Import/Export → CSV, *Map Custom Fields → Default Map*, a date range starting well before today).
   - What the build does: Outlook **categories** sort the rows — Arbejde / Line maint. / Option → hangar visits (crew from the brackets); Ferie / Afspadsering / "fri" → Off; Syg → sick (never a reason); Arbejde Hjemme → WFH; Kursus → course (interns → department events); Fødselsdag → birthday (all of them, yearly, no birth year); AOG → the two rota series; Møde → a timed note. All-day ends are exclusive (Outlook's way); junk clock times are dropped (whole days). Initials typos fixed (SCA → CSA, JWR → JRW). Only what's still running on the first day comes over; the past stays in Outlook.
   - **AOG duty:** KAK from Fri 11 Dec and ACL from Fri 18 Dec, each every 2 weeks, Fri–Mon, with the backup as the note ("Assisteret af Rune" / "Sebastian"). The series reproduce all six of KAK's Outlook weekends and fill ACL's five missing ones (18 Dec – 12 Feb). Swaps or extra duties still running would come over as one-offs.
   - The app matches each visit to the booking on the same tail with the most overlap and only **adds** crew / marks it an option — dates and notes of existing bookings stay as they are; unmatched visits become new all-day bookings. Anything already there is skipped (safe to re-run); aircraft not in the app are flagged, not guessed.
   - **Left for SEP:** SE-JJG (option 16–18 Dec) — add it if it isn't in the app; ACL's first AOG weekend (18 Dec) starts on his day off — kept by the rule, swap if wrong; THE's school block 4–11 Jan ends on a Monday — kept as entered.
- **Seed list doubt:** "Christan Strøhøj Andersen" (CSA) — Christian? Fix in Manage people if it's a typo.
- **Working hours** aren't modelled (no hours, per decision 5). Late start / leaves early are just a clock time on the day.
