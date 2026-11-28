import en from "../../data/ui/en.json";

/** All user-facing text. English only for now; add other locales as more JSON files. */
export const t = en;

/** Fills "{name}" placeholders in a text from data/ui/. */
export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
}
