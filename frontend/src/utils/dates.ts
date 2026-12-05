export const ranges = ["3M", "6M", "1Y", "All"] as const;
export type Range = (typeof ranges)[number];
function monthEnd(iso: string, offset: number) {
  const [year, month] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month + offset, 0)).toISOString().slice(0, 10);
}
export function inRange(date: string, last: string, range: Range) {
  return (
    range === "All" ||
    date >= monthEnd(last, 1 - { "3M": 3, "6M": 6, "1Y": 12 }[range])
  );
}
export function monthSeries<T extends { date: string }>(rows: T[]) {
  if (!rows.length) return [];
  const byDate = new Map(rows.map((row) => [row.date, row]));
  const dates = [...byDate.keys()].sort();
  const last = dates.at(-1)!;
  const result: { date: string; row: T | undefined }[] = [];
  for (let date = dates[0]; date <= last; date = monthEnd(date, 1))
    result.push({ date, row: byDate.get(date) });
  return result;
}
export const commonDates = (lists: string[][]) =>
  (lists[0] ?? [])
    .filter((date) => lists.every((list) => list.includes(date)))
    .sort()
    .reverse();
