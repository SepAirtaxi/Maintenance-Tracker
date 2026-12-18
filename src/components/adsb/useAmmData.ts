import { useEffect, useMemo, useState } from "react";
import { subscribeAmmAnswers, subscribeAmmItems, subscribeAmmManuals } from "@/services/amm";
import { compareAmmItems, type AmmAnswer, type AmmItem, type AmmManual } from "@/adsb/amm";

export type AmmData = {
  loading: boolean;
  error: string | null;
  manuals: AmmManual[];
  items: AmmItem[];
  itemsByManual: Map<string, AmmItem[]>; // all rows, removed included, in manual order
  answers: Map<string, AmmAnswer>;
  answerCountByItem: Map<string, number>;
  answerCountByManual: Map<string, number>;
};

export function useAmmData(): AmmData {
  const [manuals, setManuals] = useState<AmmManual[] | null>(null);
  const [items, setItems] = useState<AmmItem[] | null>(null);
  const [answerList, setAnswerList] = useState<AmmAnswer[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fail = (err: Error) =>
      setError(
        /permission/i.test(err.message)
          ? "No access to the AMM data. The Firestore rules for the AMM part of the Compliance module may not be deployed yet."
          : err.message || "Couldn't load the AMM data.",
      );
    const unsubs = [
      subscribeAmmManuals(setManuals, fail),
      subscribeAmmItems(setItems, fail),
      subscribeAmmAnswers(setAnswerList, fail),
    ];
    return () => unsubs.forEach((u) => u());
  }, []);

  return useMemo(() => {
    const ms = [...(manuals ?? [])].sort((a, b) => a.title.localeCompare(b.title));
    const its = [...(items ?? [])].sort(compareAmmItems);
    const itemsByManual = new Map<string, AmmItem[]>();
    for (const i of its) {
      const list = itemsByManual.get(i.manualId) ?? [];
      list.push(i);
      itemsByManual.set(i.manualId, list);
    }
    const answers = new Map((answerList ?? []).map((a) => [a.id, a]));
    const answerCountByItem = new Map<string, number>();
    const answerCountByManual = new Map<string, number>();
    for (const a of answers.values()) {
      answerCountByItem.set(a.itemId, (answerCountByItem.get(a.itemId) ?? 0) + 1);
      answerCountByManual.set(a.manualId, (answerCountByManual.get(a.manualId) ?? 0) + 1);
    }
    return {
      loading: !error && (manuals === null || items === null || answerList === null),
      error,
      manuals: ms,
      items: its,
      itemsByManual,
      answers,
      answerCountByItem,
      answerCountByManual,
    };
  }, [manuals, items, answerList, error]);
}
