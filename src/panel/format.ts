import type { EventSummary } from "../shared/types.ts";
import type { Lang } from "./words.ts";

export function when(at: number, lang: Lang, zone?: string): string {
  const options = zone ? { timeZone: zone } : {};
  const day = new Intl.DateTimeFormat("en-CA", options);
  const time = new Intl.DateTimeFormat("en-GB", { timeStyle: "medium", ...options }).format(at);
  if (zone || day.format(at) === day.format(Date.now())) return time;
  return `${new Intl.DateTimeFormat(lang, { day: "numeric", month: "short", ...options }).format(at)}, ${time.slice(0, 5)}`;
}

export function bytes(size: number, lang: Lang): string {
  const number = (value: number) => new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(value);
  if (size < 1000) return `${size} B`;
  return size < 1_000_000 ? `${number(size / 1000)} KB` : `${number(size / 1_000_000)} MB`;
}

export const nameOf = (event: Pick<EventSummary, "label" | "method" | "path">) => event.label || `${event.method} ${event.path || "/"}`;
