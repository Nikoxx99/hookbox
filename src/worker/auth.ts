import { sameText } from "../shared/signatures.ts";
import type { Env } from "./env.ts";

const COOKIE = "hookbox";
const MONTH = 30 * 24 * 60 * 60;

async function digest(key: string, text: string): Promise<string> {
  const encoder = new TextEncoder();
  const secret = await crypto.subtle.importKey("raw", encoder.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", secret, encoder.encode(text)));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Compares digests, so the length of the key is not revealed either. */
export async function isKey(env: Env, candidate: string): Promise<boolean> {
  const key = env.HOOKBOX_KEY;
  if (!key) return false;
  return sameText(await digest(key, `key:${key}`), await digest(key, `key:${candidate}`));
}

export async function openSession(key: string, secure: boolean): Promise<string> {
  const until = Math.floor(Date.now() / 1000) + MONTH;
  return `${COOKIE}=${until}.${await digest(key, `session:${until}`)}; Path=/; Max-Age=${MONTH}; HttpOnly; SameSite=Strict${secure ? "; Secure" : ""}`;
}

export const closeSession = `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict`;

export const bearer = (request: Request) => request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1] ?? "";

/** The owner comes in with the key (terminal, API) or with the session cookie (panel). */
export async function isOwner(request: Request, env: Env): Promise<boolean> {
  if (!env.HOOKBOX_KEY) return false;
  const token = bearer(request);
  if (token) return isKey(env, token);
  const session = request.headers.get("cookie")?.match(/(?:^|;\s*)hookbox=(\d+)\.([0-9a-f]{64})/);
  if (!session?.[1] || !session[2] || Number(session[1]) < Date.now() / 1000) return false;
  if (!sameText(session[2], await digest(env.HOOKBOX_KEY, `session:${session[1]}`))) return false;
  // A cookie travels on its own: another site must not be able to use it to change something or to listen.
  const changes = request.method !== "GET" || request.headers.has("upgrade");
  return !changes || request.headers.get("origin") === new URL(request.url).origin;
}
