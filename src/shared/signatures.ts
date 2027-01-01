import type { HeaderList, Provider, SignedProvider, Verdict } from "./types.ts";

/** Stripe's libraries reject signatures older than this. */
export const STRIPE_TOLERANCE = 300;

const encoder = new TextEncoder();

async function hmac(secret: string, ...parts: (string | Uint8Array)[]): Promise<Uint8Array> {
  const chunks = parts.map((part) => (typeof part === "string" ? encoder.encode(part) : part));
  const message = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    message.set(chunk, offset);
    offset += chunk.length;
  }
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, message));
}

const hex = (bytes: Uint8Array) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));

/** Compares without revealing where the first difference is. */
export function sameText(a: string, b: string): boolean {
  let difference = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i % (b.length || 1));
  return difference === 0;
}

export const header = (headers: HeaderList, name: string) => headers.find(([key]) => key.toLowerCase() === name)?.[1];

/** Header that carries each provider's signature. */
export const SIGNATURE_HEADER: Record<SignedProvider, string> = {
  stripe: "stripe-signature",
  github: "x-hub-signature-256",
  shopify: "x-shopify-hmac-sha256",
  meta: "x-hub-signature-256",
};

export function detectProvider(headers: HeaderList): Provider {
  if (header(headers, "stripe-signature")) return "stripe";
  if (header(headers, "x-github-event")) return "github";
  if (header(headers, "x-shopify-topic") || header(headers, "x-shopify-hmac-sha256")) return "shopify";
  if (header(headers, "x-hub-signature-256")) return "meta";
  return "any";
}

function parseStripe(value: string) {
  let time = "";
  const signatures: string[] = [];
  for (const part of value.split(",")) {
    const cut = part.indexOf("=");
    const key = part.slice(0, cut).trim();
    if (key === "t") time = part.slice(cut + 1).trim();
    if (key === "v1") signatures.push(part.slice(cut + 1).trim());
  }
  return { time, signatures };
}

/** `now` is when the webhook arrived, in seconds. */
export async function verify(provider: Provider, secret: string, headers: HeaderList, body: Uint8Array, now: number): Promise<Verdict> {
  if (!secret) return { state: "unchecked" };
  const actual = provider === "any" ? detectProvider(headers) : provider;
  if (actual === "any") return { state: "missing" };
  const value = header(headers, SIGNATURE_HEADER[actual]);
  if (!value) return { state: "missing" };

  if (actual === "stripe") {
    const { time, signatures } = parseStripe(value);
    if (!/^\d+$/.test(time) || signatures.length === 0) return { state: "invalid", reason: "malformed" };
    const expected = hex(await hmac(secret, `${time}.`, body));
    if (!signatures.some((signature) => sameText(expected, signature))) return { state: "invalid", reason: "mismatch" };
    return Math.abs(now - Number(time)) > STRIPE_TOLERANCE ? { state: "invalid", reason: "expired" } : { state: "valid" };
  }
  if (actual === "shopify") {
    return sameText(base64(await hmac(secret, body)), value) ? { state: "valid" } : { state: "invalid", reason: "mismatch" };
  }
  if (!value.startsWith("sha256=")) return { state: "invalid", reason: "malformed" };
  return sameText(`sha256=${hex(await hmac(secret, body))}`, value) ? { state: "valid" } : { state: "invalid", reason: "mismatch" };
}

/** `now` is in seconds and only Stripe uses it. */
export async function sign(provider: SignedProvider, secret: string, body: Uint8Array, now: number): Promise<[string, string]> {
  const name = SIGNATURE_HEADER[provider];
  if (provider === "stripe") return [name, `t=${now},v1=${hex(await hmac(secret, `${now}.`, body))}`];
  if (provider === "shopify") return [name, base64(await hmac(secret, body))];
  return [name, `sha256=${hex(await hmac(secret, body))}`];
}

/** A short name for the list: `checkout.session.completed`, `pull_request.opened`, `orders/create`, `messages`. */
export function labelOf(headers: HeaderList, body: Uint8Array): string {
  const github = header(headers, "x-github-event");
  const topic = header(headers, "x-shopify-topic");
  if (topic) return topic.slice(0, 120);
  if (body.length > 1024 * 1024) return github?.slice(0, 120) ?? "";
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder().decode(body));
  } catch {
    return github?.slice(0, 120) ?? "";
  }
  const at = (value: unknown, ...path: (string | number)[]) =>
    path.reduce<unknown>((current, key) => (current && typeof current === "object" ? (current as Record<string | number, unknown>)[key] : undefined), value);
  const text = (value: unknown) => (typeof value === "string" ? value.slice(0, 120) : "");
  if (github) return [github, text(at(json, "action"))].filter(Boolean).join(".").slice(0, 120);
  const change = at(json, "entry", 0, "changes", 0);
  if (change)
    return text(at(change, "value", "statuses", 0, "status")) ? `messages.${text(at(change, "value", "statuses", 0, "status"))}` : text(at(change, "field"));
  return text(at(json, "type")) || text(at(json, "event")) || text(at(json, "event_type")) || text(at(json, "topic")) || text(at(json, "action"));
}
