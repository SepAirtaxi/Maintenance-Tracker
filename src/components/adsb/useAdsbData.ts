import { useEffect, useMemo, useState } from "react";
import { subscribeAircraft } from "@/services/aircraft";
import { subscribeAdsbItems, subscribeAssessments } from "@/services/adsb";
import {
  emptyRegisterEntry,
  subscribeFleetComponents,
  subscribeFleetRegister,
} from "@/services/fleetRegister";
import { isOwnFleet } from "@/lib/fleet";
import {
  compareComponents,
  computeLines,
  lineState,
  naturalCompare,
  type FleetContext,
  type Line,
  type LineState,
} from "@/adsb/matching";
import type {
  AdsbItem,
  Assessment,
  FleetComponent,
  FleetRegisterEntry,
} from "@/adsb/types";
import type { Aircraft } from "@/types";

export type LineView = Line & { state: LineState; answer: Assessment | undefined };

export type AdsbData = {
  loading: boolean;
  error: string | null;
  ownFleet: Aircraft[];
  register: Map<string, FleetRegisterEntry>; // stored entries only
  registerFor: (tail: string) => FleetRegisterEntry; // stored or empty default
  components: FleetComponent[];
  items: AdsbItem[];
  itemsById: Map<string, AdsbItem>;
  answers: Map<string, Assessment>;
  ctx: FleetContext;
  linesByItem: Map<string, LineView[]>;
  allLines: LineView[];
  // Answers whose line no longer exists (target not tracked / no longer
  // matching / component removed) — kept and shown, never silently lost.
  orphansByItem: Map<string, Assessment[]>;
};

export function useAdsbData(): AdsbData {
  const [aircraft, setAircraft] = useState<Aircraft[] | null>(null);
  const [register, setRegister] = useState<Map<string, FleetRegisterEntry> | null>(null);
  const [components, setComponents] = useState<FleetComponent[] | null>(null);
  const [items, setItems] = useState<AdsbItem[] | null>(null);
  const [answerList, setAnswerList] = useState<Assessment[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fail = (err: Error) =>
      setError(
        /permission/i.test(err.message)
          ? "No access to the AD/SB data. The Firestore rules for the Compliance module may not be deployed yet."
          : err.message || "Couldn't load the AD/SB data.",
      );
    const unsubs = [
      subscribeAircraft(setAircraft),
      subscribeFleetRegister(setRegister, fail),
      subscribeFleetComponents(setComponents, fail),
      subscribeAdsbItems(setItems, fail),
      subscribeAssessments(setAnswerList, fail),
    ];
    return () => unsubs.forEach((u) => u());
  }, []);

  return useMemo(() => {
    const ownFleet = (aircraft ?? [])
      .filter(isOwnFleet)
      .sort((a, b) => a.tailNumber.localeCompare(b.tailNumber));
    const modelByTail = new Map(ownFleet.map((a) => [a.tailNumber, a.model]));
    // A register entry without a model (e.g. tracking switched on before the
    // airframe details were filled in) falls back to the aircraft's model,
    // so airframe records still reach it.
    const reg = new Map<string, FleetRegisterEntry>();
    for (const [t, e] of register ?? []) {
      reg.set(t, e.model ? e : { ...e, model: modelByTail.get(t) ?? "" });
    }
    const registerFor = (tail: string) =>
      reg.get(tail) ?? emptyRegisterEntry(tail, modelByTail.get(tail) ?? "");
    const comps = components ?? [];
    const its = [...(items ?? [])].sort(
      (a, b) =>
        naturalCompare(b.number, a.number) ||
        a.kind.localeCompare(b.kind) ||
        naturalCompare(a.part, b.part),
    );
    const itemsById = new Map(its.map((i) => [i.id, i]));
    const answers = new Map((answerList ?? []).map((a) => [a.id, a]));

    const trackedTails = ownFleet
      .map((a) => a.tailNumber)
      .filter((t) => reg.get(t)?.adTracking === true);
    const componentsByTail = new Map<string, FleetComponent[]>();
    for (const c of [...comps].sort(compareComponents)) {
      if (!c.aircraftId) continue;
      const list = componentsByTail.get(c.aircraftId) ?? [];
      list.push(c);
      componentsByTail.set(c.aircraftId, list);
    }
    const ctx: FleetContext = {
      trackedTails,
      register: reg,
      componentsByTail,
      componentsById: new Map(comps.map((c) => [c.id, c])),
    };

    const linesByItem = new Map<string, LineView[]>();
    const allLines: LineView[] = [];
    const lineKeys = new Set<string>();
    for (const item of its) {
      const lines = computeLines(item, ctx).map((l) => {
        const answer = answers.get(l.key);
        lineKeys.add(l.key);
        return { ...l, answer, state: lineState(item, answer) };
      });
      linesByItem.set(item.id, lines);
      allLines.push(...lines);
    }
    const orphansByItem = new Map<string, Assessment[]>();
    for (const a of answers.values()) {
      if (lineKeys.has(a.id) || !itemsById.has(a.itemId)) continue;
      const list = orphansByItem.get(a.itemId) ?? [];
      list.push(a);
      orphansByItem.set(a.itemId, list);
    }

    return {
      loading:
        !error &&
        (aircraft === null ||
          register === null ||
          components === null ||
          items === null ||
          answerList === null),
      error,
      ownFleet,
      register: reg,
      registerFor,
      components: comps,
      items: its,
      itemsById,
      answers,
      ctx,
      linesByItem,
      allLines,
      orphansByItem,
    };
  }, [aircraft, register, components, items, answerList, error]);
}
