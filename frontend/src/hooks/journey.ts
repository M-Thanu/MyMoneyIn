import { useSyncExternalStore } from "react";
const key = "mymoneyin-journey";
type Viewed = { id: string; name: string; date: string };
type Journey = { recent: Viewed[]; compare: string[] };
const empty: Journey = { recent: [], compare: [] };
function restore(): Journey {
  try {
    const saved = JSON.parse(
      localStorage.getItem(key) ?? "null",
    ) as Journey | null;
    return saved && Array.isArray(saved.recent) && Array.isArray(saved.compare)
      ? saved
      : empty;
  } catch {
    return empty;
  }
}
let current = restore();
const listeners = new Set<() => void>();
function update(next: Journey) {
  current = next;
  try {
    localStorage.setItem(key, JSON.stringify(next));
  } catch {
    /* storage is optional */
  }
  listeners.forEach((listener) => listener());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export const useJourney = () => useSyncExternalStore(subscribe, () => current);
export function visit(fund: Viewed) {
  if (
    current.recent[0]?.id === fund.id &&
    current.recent[0]?.date === fund.date
  )
    return;
  update({
    ...current,
    recent: [fund, ...current.recent.filter((row) => row.id !== fund.id)].slice(
      0,
      5,
    ),
  });
}
export function setComparison(compare: string[]) {
  update({ ...current, compare: [...new Set(compare)].slice(0, 5) });
}
export function toggleFund(id: string) {
  setComparison(
    current.compare.includes(id)
      ? current.compare.filter((value) => value !== id)
      : [...current.compare, id],
  );
}
export function intelligenceLink(id: string, date?: string, section?: string) {
  return (
    "/intelligence/" +
    encodeURIComponent(id) +
    (date ? "?date=" + encodeURIComponent(date) : "") +
    (section ? "#" + section : "")
  );
}
export function comparisonLink(ids: string[], date?: string) {
  const params = new URLSearchParams();
  ids.forEach((id) => params.append("fund", id));
  if (date) params.set("date", date);
  return "/compare?" + params.toString();
}
