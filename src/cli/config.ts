import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const PUBLIC_SITE = "https://hookbox.nicodelatam.com";

export interface Saved {
  /** Your own Hookbox. */
  url?: string;
  key?: string;
  /** The temporary box in use when there is no Hookbox of your own. */
  temp?: { site: string; id: string; token: string; expires: number };
}

export const folder = process.env.HOOKBOX_CONFIG_DIR || join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "hookbox");
const file = join(folder, "config.json");

export function load(): Saved {
  const saved: Saved = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  if (process.env.HOOKBOX_URL) saved.url = origin(process.env.HOOKBOX_URL);
  if (process.env.HOOKBOX_KEY) saved.key = process.env.HOOKBOX_KEY;
  return saved;
}

export function save(changes: Saved) {
  const before: Saved = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  mkdirSync(folder, { recursive: true });
  writeFileSync(file, `${JSON.stringify({ ...before, ...changes }, null, 2)}\n`, { mode: 0o600 });
  chmodSync(file, 0o600);
}

export class Stop extends Error {}

export function origin(text: string): string {
  const url = /^https?:\/\//.test(text) ? text : `https://${text}`;
  if (!URL.canParse(url)) throw new Stop(`"${text}" is not an address.`);
  return new URL(url).origin;
}
