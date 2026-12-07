# AD/SB Manager — project log and hand-over

Living document for the multi-session AD/SB Manager project (nav **08 AD/SB**,
route `/adsb`). **Read this first when picking the work up in a new session.**
Newest status at the top of "Status"; decisions are kept with their dates.

## Status

- **2026-12-07 (later) — Round 1 approved by SEP.** Rules deployed, fleet
  sheet loaded into the register, tracking switched on for OY-CDJ. SEP is
  entering a few simple ADs to get a feel for it. SEP has some **minor UI
  comments** still to raise (not yet specified) — ask for them at the start
  of the next session. **Next session focus: seeding the known AD/SBs for
  OY-CDJ** (see "Next: seeding phase"; step 1 is done).
- **2026-12-07 — Round 1 built.** Typecheck and
  production build pass; S/N-range logic and the fleet-sheet read/write were
  tested against the real `fleet_sheet.xlsx` (all 19 tails read; export →
  re-import identical). **Not yet clicked through in a browser.** Before it
  works live: deploy the Firestore rules (`firebase deploy --only
  firestore:rules`), then load the fleet sheet (Aircraft tab → Load fleet
  sheet) and switch tracking on for OY-CDJ.
- **Next session: seeding OY-CDJ** — see "Next: seeding phase" below.

## Why this module exists

The CAMO today only acts on ADs/SBs it already knows apply. Done properly,
every AD issued against the fleet's types gets a recorded disposition —
including the ones that do **not** apply ("10 read, 3 applicable" must show
all 10). That shows the authority nothing slipped past the CAMO. The AMC to
M.A.305 asks for exactly this: where an AD applies to the type but not to the
particular aircraft/component, the AD status should say so.

The goal is overview and a library, **not automation**. The system narrows
down (which aircraft/components a record reaches, S/N in or out of range);
a person always makes the call, stamped with initials + date.

## Decisions (SEP, 2026-12-07)

1. **No "last complied" / next-due tracking.** AMS is the compliance truth for
   done/due dates and hours. The manager states the *disposition* only. SEP
   will not update anything when a 50 h inspection closes. The printed list
   says compliance dates/hours are held in AMS.
2. **Pistons only.** PC-12s (OY-GSB, OY-TWM) and the King Air (OY-CVW) are in
   CAMP aviation software — out of scope. They stay in the component register
   (the fleet sheet covers them) but their tracking switch is disabled.
3. **The Corridor/ERP "Aircraft Status" reports are not used** (they reverted
   to AMS). Ignore them as a source.
4. **SBs carry no manufacturer category label** (Mandatory/Recommended…). SBs
   are never legally mandatory unless an AD calls them up. SBs are rarely done
   unless AD-called, but some recurring Lycoming SBs (e.g. every 50 h) are
   adopted into the AMP.
5. **Access stays open** — 4 users, 2 of them CAMO; every answer is stamped.
6. **Pilot = OY-CDJ** (TB-9 Tampico Club), under an AMP review now. Tails are
   switched on one at a time ("AD/SB tracking" switch per aircraft).
7. **The maintenance tracker replaces the Excel fleet sheet.** Components are
   maintained in the app (configuration board per tail); **Download fleet
   sheet (.xlsx)** produces the sheet in the original column layout for other
   uses. `fleet_sheet.xlsx` in the repo root is only the one-time import source
   (untracked — SEP decides whether to keep it; it holds MSNs/S/Ns, not secrets).
8. **Linking:** an AD with initial / repetitive / terminating actions is
   entered as **separate records** (one per action, each with its own answer
   per aircraft), linked as parts of the same AD. Links also cover AD → SB
   ("calls up"), supersession, and a generic "related".
9. SEP does **not** receive EASA's fortnightly AD publication email (the boss
   does). Setting that up + a "library check log" is wanted later, out of
   scope for now.

## How it works (as built in round 1)

**Library record** = one action of one AD/SB: number, revision, part /
paragraph (e.g. "(g)(1)"), action type (one-time / initial / repetitive /
terminating / on findings / other), compliance time as written, short
corrective action, authority (EASA, FAA, Transport Canada, pre-2003 DGAC /
ENAC / LBA, UK CAA, other) or issuer (SB), issue/effective dates, ATA, status
in force / superseded / cancelled, link to the official document, remarks.

**Applicability** on each record:
- *Written against*: airframe / engine / propeller / rotor / appliance.
- *Affected type designations*: prefix match with spaces, dots, hyphens and
  slashes ignored ("TB 9" covers "TB-9 Tampico Club"; "O-320" covers every
  O-320 model but not IO-320; "P.68" covers P.68B/C/Observer); `*` = anything.
  Components answer to their model, blade model and as-marked P/N. The form
  shows the designations present in the fleet as tick-chips and a live
  "Reaches now" preview (tracked vs not tracked).
- *S/N ranges*, one per line: `1271`, `1000 to 1500`, `1600-1700`,
  `2000 and subsequent` / `2000+`, `up to 999`. Only the numbers that differ
  between the two ends are compared; prefix and series suffix must match
  exactly (so L-15000-51A is *outside* L-10000-39A to L-20000-39A). Different
  notation → "can't check". Outside range → one-click "Set N/A".
- *Other conditions*: free text, one per line — shown as a checklist when
  answering (overhaul dates, mods embodied, equipment fitted…).
- *Applicability as written*: pasted/summarised paragraph.

**Lines**: every *tracked* aircraft (airframe records) or installed
component (engine/prop/rotor/appliance records) a record matches. Appliance
records also put a "Fitted?" line on every tracked aircraft with no matching
appliance registered (empty affected types = ask every tracked aircraft).

**Answer per line** (no answer = *Not assessed*): Not applicable (reason from
a list: S/N outside range, P/N not installed, model not affected, mod/SB
already embodied, not fitted, other — "other" needs text) · Open (applies,
neither in AMP nor complied) · Active in AMP · Complied (optional WO/date
ref) · Not adopted (SBs only, reason required). Each answer stores the
record's revision; a later revision makes the line **Re-assess**. Changing an
answer keeps the old one in the answer's history. Answers are never deleted.
Many lines can be ticked and answered at once; an N/A answer can be applied to
the linked parts of the same AD in one go.

**Component ADs belong to the component** (answers are keyed to the component
record), so an engine swap carries its answers. Removing a component =
"Not installed" (kept, listed in the Aircraft tab); delete only works for a
component with no answers. Answers whose line disappears (tracking off,
component moved, types changed) are kept and shown on the record page under
"Answers no longer on a line".

**Links** (stored on the record they start from, shown on both ends): same
AD/SB · terminates / terminated by · calls up / called up by · supersedes /
superseded by · related. Linking "supersedes" marks the older record
superseded. Lines show hints: "Terminated by … — complied", "Called up by AD …
— active in AMP here". The record page offers "Add another part", "Add an SB
this AD calls up", "Add the record that supersedes this one" (prefilled from
the current record) and "Link existing". Editing a record can copy the shared
details (number, revision, dates, subject, status, applicability) to its
linked parts.

**Screens**: Library (grouped per AD/SB number, one row per action with a
fleet strip of tail chips coloured by answer) · Aircraft (picker: tracked /
not tracked / not installed; masthead with tracking switch and Print list;
configuration board — plan-view drawing with numbered markers, engine /
propeller / rotor tiles at #1 LH / #2 RH, appliance tiles; the aircraft's
lines grouped per target) · Review (not assessed / re-assess / open, per tail)
· Record page (details, links, fleet lines, orphaned answers).

**Print**: Aircraft tab → Print list (or Ctrl+P there): AD/SB disposition list
of the in-force records reaching that aircraft, grouped airframe / each
component / fitted?, with snapshot time and the issuer's display name.
Landscape. Contents to be refined after the OY-CDJ review.

**Fleet sheet**: Load (preview per tail before saving; tails already in the
register stay unticked; components matched on kind + position so answers stay
attached) and Download (same columns as SEP's sheet; TC holder goes back into
Remarks; appliances and rotors go in the "AD-relevant components" column as
`ELT: Kannad 406 AF-Compact · P/N … · S/N …`; rebuilt engines keep the
`Lycoming RENPL-… (rebuilt O-320-D2A)` notation).

**History**: register and component changes (and the tracking switch) are
written to the aircraft's existing history log as "Components".

## Where things live (code)

- `src/adsb/` — pure logic: `types.ts`, `matching.ts` (designations, S/N
  ranges, lines, line state), `links.ts`, `labels.ts`, `hints.ts`,
  `fleetSheet.ts` (Excel read/write via `exceljs`, loaded only on demand).
- `src/services/adsb.ts` — records, links, answers.
  `src/services/fleetRegister.ts` — airframe details, components, import.
- `src/pages/AdsbPage.tsx`, `src/pages/AdsbItemPage.tsx` (`/adsb/item/:id`),
  `src/components/adsb/*` (`useAdsbData` loads everything and derives lines).
- Firestore (members only, see `firestore.rules`): `adsbItems`,
  `adsbAssessments` (no delete), `fleetRegister/{tail}`, `fleetComponents`.

## Next: seeding phase (OY-CDJ)

1. Deploy the rules, load the fleet sheet, switch tracking on for OY-CDJ.
   Check its configuration: airframe TB-9 Tampico Club MSN 1271 (consider
   entering the model as the TC designation, "TB 9 Tampico Club", or just
   use "TB 9" in records — both match); engine Lycoming O-320-D2A S/N
   L-14697-39A; prop Sensenich 74DM6S8-0-54 S/N A55854. Add appliances as
   ADs require (magnetos, ELT, …).
2. SEP extracts OY-CDJ's sheet from the big per-aircraft compliance overview.
   Claude helps turn it into draft records (one per action, linked), SEP
   reviews and enters/approves them.
3. Complete the library for OY-CDJ's types — *all* ADs ever issued, not only
   the adopted ones: EASA AD tool for TB 9 (incl. pre-2003 DGAC France ADs),
   FAA for Lycoming O-320-D2A and Sensenich props, plus appliance ADs — and
   answer every line (most will be N/A with a reason).
4. Use the review to refine the printed list.
5. Then switch on the next tails (OY-CDL, CDP, CDU — the other TB-9s get the
   same records automatically; mostly S/N checks).

## Open items / later

- SB refinements once ADs feel right (round 1 already supports SB records).
- EASA AD notification subscription for SEP + a library check log.
- Printed list contents — refine after the OY-CDJ review.
- OY-CAT model conflict (fleet list BN2B-26 vs oy-reg.dk BN-2A-26) — check the
  data plate before its ADs are assessed.
- Manual "add line" for an aircraft/component the matching misses (not built;
  for now widen the record's affected types).
- Bulk entry / import of records for seeding (decide in the seeding session).
