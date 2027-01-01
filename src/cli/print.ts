import { stripVTControlCharacters, styleText } from "node:util";
import type { Verdict } from "../shared/types.ts";

type Style = Parameters<typeof styleText>[0];

/** Respects NO_COLOR and plain output when it goes to a file. */
export const paint = (style: Style, text: string) => styleText(style, text, { stream: process.stdout });

export const red = (text: string) => paint("red", text);
export const dim = (text: string) => paint("gray", text);
export const bold = (text: string) => paint("bold", text);

export const title = () => paint(["bgRed", "black", "bold"], " HOOKBOX ");

export function status(code: number): string {
  if (code === 0) return paint(["red", "bold"], "---");
  return paint(code < 300 ? "green" : code < 400 ? "yellow" : ["red", "bold"], String(code));
}

export function verdict({ state, reason }: Verdict): string {
  if (state === "valid") return paint("green", "✓ signed");
  if (state === "invalid") return paint("red", reason === "expired" ? "✗ expired" : "✗ forged?");
  return dim(state === "missing" ? "· unsigned" : "· no secret");
}

/** Pads what is seen, without counting the color codes. */
export function pad(text: string, width: number): string {
  const seen = stripVTControlCharacters(text).length;
  return text + " ".repeat(Math.max(0, width - seen));
}

export const clock = (at: number) => new Date(at).toLocaleTimeString("en-GB");

export function table(rows: string[][]): string {
  const widths = (rows[0] ?? []).map((_, column) => Math.max(...rows.map((row) => stripVTControlCharacters(row[column] ?? "").length)));
  return rows
    .map((row) =>
      row
        .map((cell, column) => pad(cell, widths[column] ?? 0))
        .join("   ")
        .trimEnd(),
    )
    .join("\n");
}
