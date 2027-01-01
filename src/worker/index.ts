import { SAMPLES } from "../shared/samples.ts";
import { type BoxInfo, type HeaderList, PROVIDERS, type Provider, type SignedProvider } from "../shared/types.ts";
import { bearer, closeSession, isKey, isOwner, openSession } from "./auth.ts";
import type { Box, BoxChanges } from "./box.ts";
import type { Env } from "./env.ts";
import { servePublicPage } from "./site.ts";

export { Box } from "./box.ts";
export { Directory } from "./directory.ts";

const MAX_BODY = { own: 10 * 1024 * 1024, temp: 256 * 1024 };
const TEMP_HOURS = 24;
const TEMP_PER_DAY = 1000;

class Refusal extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const json = (value: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(value, { status, headers: { "cache-control": "no-store", ...headers } });

const letters = "abcdefghijkmnpqrstuvwxyz23456789";
const random = (length: number) => Array.from(crypto.getRandomValues(new Uint8Array(length)), (byte) => letters[byte % 32]).join("");

const boxOf = (env: Env, kind: "in" | "t", id: string) => env.BOXES.get(env.BOXES.idFromName(`${kind}:${id}`));
const directoryOf = (env: Env) => env.DIRECTORY.get(env.DIRECTORY.idFromName("main"));

async function readBody(request: Request, limit: number): Promise<Uint8Array> {
  if (Number(request.headers.get("content-length") ?? 0) > limit) throw new Refusal(413, "The body is too large");
  const reader = request.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      throw new Refusal(413, "The body is too large");
    }
    chunks.push(value);
  }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.length;
  }
  return body;
}

/** What Cloudflare adds says nothing about the webhook, and it includes the address of whoever calls. */
const ADDED = /^(cf-|x-forwarded-|x-real-ip$|cdn-loop$|true-client-ip$)/;
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };

async function receive(request: Request, env: Env, kind: "in" | "t", id: string, path: string): Promise<Response> {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const url = new URL(request.url);
  const body = await readBody(request, kind === "t" ? MAX_BODY.temp : MAX_BODY.own);
  const headers: HeaderList = [...request.headers].filter(([name]) => !ADDED.test(name));
  const answer = await boxOf(env, kind, id).receive({ method: request.method, path, query: url.search.slice(1), headers, body });
  if (!answer) return json({ error: "There is no box at this address" }, 404, CORS);
  const isJson = /^\s*[[{]/.test(answer.reply);
  return new Response([204, 205, 304].includes(answer.status) ? null : answer.reply, {
    status: answer.status,
    headers: { ...CORS, "content-type": isJson ? "application/json" : "text/plain; charset=utf-8", "x-content-type-options": "nosniff" },
  });
}

async function input(request: Request): Promise<Record<string, unknown>> {
  try {
    const value = JSON.parse(new TextDecoder().decode(await readBody(request, 64 * 1024)) || "{}");
    if (value && typeof value === "object" && !Array.isArray(value)) return value;
  } catch (error) {
    if (error instanceof Refusal) throw error;
  }
  throw new Refusal(400, "Send a JSON object");
}

function readChanges(values: Record<string, unknown>): BoxChanges {
  const changes: BoxChanges = {};
  for (const [field, limit] of [
    ["name", 60],
    ["secret", 500],
    ["verifyToken", 200],
    ["reply", 2000],
  ] as const) {
    const value = values[field];
    if (value === undefined) continue;
    if (typeof value !== "string" || value.length > limit) throw new Refusal(400, `"${field}" has to be a text of up to ${limit} characters`);
    changes[field] = field === "reply" ? value : value.trim();
  }
  if (changes.name === "") throw new Refusal(400, "The box needs a name");
  if (changes.verifyToken === "") throw new Refusal(400, "The verify token cannot be empty");
  if (values.provider !== undefined) {
    if (!PROVIDERS.includes(values.provider as Provider)) throw new Refusal(400, `"provider" is one of ${PROVIDERS.join(", ")}`);
    changes.provider = values.provider as Provider;
  }
  if (values.status !== undefined) {
    if (!Number.isInteger(values.status) || (values.status as number) < 200 || (values.status as number) > 599)
      throw new Refusal(400, '"status" goes from 200 to 599');
    changes.status = values.status as number;
  }
  return changes;
}

const slug = (name: string) =>
  name
    .normalize("NFD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 30)
    .replace(/-$/, "");

async function createBox(request: Request, env: Env): Promise<BoxInfo | null> {
  const { name = "", provider = "any", ...rest } = readChanges(await input(request));
  if (!name) throw new Refusal(400, "The box needs a name");
  const id = [slug(name), random(10)].filter(Boolean).join("-");
  const box = boxOf(env, "in", id);
  await box.create({ id, name, provider, url: `${new URL(request.url).origin}/in/${id}`, ...rest });
  await directoryOf(env).add(id);
  return box.info();
}

async function lendBox(request: Request, env: Env): Promise<Response> {
  if (env.PUBLIC_SITE !== "1") throw new Refusal(404, "This Hookbox does not lend temporary boxes");
  const { success } = await env.TEMP.limit({ key: request.headers.get("cf-connecting-ip") ?? "local" });
  if (!success) throw new Refusal(429, "Too many boxes from your network. Try again in a minute");
  if (!(await directoryOf(env).lend(TEMP_PER_DAY))) throw new Refusal(429, "There are no temporary boxes left today. Install your own: it is free");
  const id = random(16);
  const token = random(32);
  const box = boxOf(env, "t", id);
  await box.create({
    id,
    token,
    name: "temporary",
    provider: "any",
    url: `${new URL(request.url).origin}/t/${id}`,
    expires: Date.now() + TEMP_HOURS * 3600_000,
  });
  return json({ token, box: await box.info() }, 201);
}

/** Everything that happens inside a box. It is the same for your own boxes and for temporary ones. */
async function insideBox(request: Request, box: DurableObjectStub<Box>, route: string[], temporary: boolean): Promise<Response> {
  const url = new URL(request.url);
  const { method } = request;
  const [section, number, action] = route;
  const info = await box.info();
  if (!info) throw new Refusal(404, "This box does not exist");

  if (!section) {
    if (method === "GET") return json(info);
    if (method === "PATCH") {
      const changes = readChanges(await input(request));
      // The answer of a borrowed address stays fixed: nobody should publish content on this domain.
      if (temporary && (changes.reply !== undefined || changes.status !== undefined)) throw new Refusal(403, "Temporary boxes always answer 200");
      return json(await box.change(changes));
    }
  }
  if (section === "live" && method === "GET") {
    if (request.headers.get("upgrade") !== "websocket") throw new Refusal(426, "This address speaks WebSocket");
    return box.fetch(request);
  }
  if (section === "sample" && method === "POST") {
    const { provider } = await input(request);
    if (typeof provider !== "string" || !Object.hasOwn(SAMPLES, provider)) throw new Refusal(400, `"provider" is one of ${Object.keys(SAMPLES).join(", ")}`);
    await box.sample(provider as SignedProvider);
    return json({ ok: true }, 201);
  }
  if (section === "events" && !number) {
    if (method === "GET") {
      const before = Number(url.searchParams.get("before"));
      return json(await box.list(before > 0 ? before : null, (url.searchParams.get("q") ?? "").slice(0, 200)));
    }
    if (method === "DELETE") {
      await box.clear();
      return json({ ok: true });
    }
  }
  if (section === "events" && number && /^\d{1,15}$/.test(number)) {
    const n = Number(number);
    if (!action && method === "DELETE") {
      await box.remove(n);
      return json({ ok: true });
    }
    if (!action && method === "GET") {
      const event = await box.detail(n);
      if (!event) throw new Refusal(404, `Webhook ${n} is not in this box`);
      return json(event);
    }
    if (action === "body" && method === "GET") {
      return new Response(await box.body(n), {
        headers: {
          "content-type": "application/octet-stream",
          "content-disposition": `attachment; filename="webhook-${n}"`,
          "x-content-type-options": "nosniff",
          "cache-control": "no-store",
        },
      });
    }
    if (action === "send" && method === "POST") {
      const { to } = await input(request);
      if (to === "cli") {
        if (!(await box.sendToTerminals(n))) throw new Refusal(409, "There is no terminal connected. Run hookbox forward first");
        return json({ ok: true }, 202);
      }
      if (temporary) throw new Refusal(403, "Temporary boxes only resend to your terminal");
      const target = typeof to === "string" && URL.canParse(to) ? new URL(to) : null;
      if (!target || !/^https?:$/.test(target.protocol)) throw new Refusal(400, "Write a full address, such as https://example.com/webhooks");
      const send = await box.sendTo(n, target.href);
      if (!send) throw new Refusal(404, `Webhook ${n} is not in this box`);
      return json(send);
    }
  }
  throw new Refusal(404, "There is nothing at this address");
}

/** Browsers cannot put headers on a WebSocket, so the token of a temporary box also travels as a subprotocol: `hookbox, <token>`. */
const tokenOf = (request: Request) => bearer(request) || (request.headers.get("sec-websocket-protocol")?.split(",")[1]?.trim() ?? "");

async function api(request: Request, env: Env, route: string[]): Promise<Response> {
  const [first, id, ...rest] = route;
  const url = new URL(request.url);

  if (first === "health") return json({ ok: true, ready: Boolean(env.HOOKBOX_KEY) });
  if (first === "login" && request.method === "POST") {
    const { success } = await env.LOGINS.limit({ key: request.headers.get("cf-connecting-ip") ?? "local" });
    if (!success) throw new Refusal(429, "Too many attempts. Wait a minute");
    const { key } = await input(request);
    if (typeof key !== "string" || !(await isKey(env, key))) throw new Refusal(401, "That is not the key");
    return json({ ok: true }, 200, { "set-cookie": await openSession(env.HOOKBOX_KEY as string, url.protocol === "https:") });
  }
  if (first === "logout" && request.method === "POST") return json({ ok: true }, 200, { "set-cookie": closeSession });

  if (first === "temp") {
    if (!id) {
      if (request.method !== "POST") throw new Refusal(405, "Use POST");
      return lendBox(request, env);
    }
    const box = boxOf(env, "t", id);
    if (!(await box.opens(tokenOf(request)))) throw new Refusal(404, "This temporary box no longer exists");
    return insideBox(request, box, rest, true);
  }

  if (!(await isOwner(request, env))) throw new Refusal(401, "Sign in with your key");
  if (first === "boxes" && !id) {
    if (request.method === "GET") {
      const ids = await directoryOf(env).ids();
      const boxes = await Promise.all(ids.map((each) => boxOf(env, "in", each).info()));
      return json({ boxes: boxes.filter((box) => box !== null) });
    }
    if (request.method === "POST") return json(await createBox(request, env), 201);
  }
  if (first === "boxes" && id) {
    const box = boxOf(env, "in", id);
    if (rest.length === 0 && request.method === "DELETE") {
      await directoryOf(env).remove(id);
      await box.destroy();
      return json({ ok: true });
    }
    return insideBox(request, box, rest, false);
  }
  throw new Refusal(404, "There is nothing at this address");
}

export default {
  async fetch(request, env, context): Promise<Response> {
    const url = new URL(request.url);
    const [first, ...route] = url.pathname.slice(1).split("/");
    try {
      if ((first === "in" || first === "t") && /^[a-z0-9-]{10,60}$/.test(route[0] ?? "")) {
        const path = route.slice(1).join("/");
        return await receive(request, env, first, route[0] as string, path ? `/${path}` : "");
      }
      // The key must not travel in the clear. Webhooks are taken either way: many senders do not follow redirects.
      if (request.headers.get("cf-visitor")?.includes('"http"')) return Response.redirect(url.href.replace(/^http:/, "https:"), 308);
      if (first === "api") return await api(request, env, route.filter(Boolean));
      if (env.PUBLIC_SITE === "1") return await servePublicPage(request, env, context);
      if (url.pathname === "/") return Response.redirect(`${url.origin}/panel/`, 302);
      return await env.ASSETS.fetch(request);
    } catch (error) {
      if (error instanceof Refusal) return json({ error: error.message }, error.status);
      console.error(error);
      return json({ error: "Something failed on the server" }, 500);
    }
  },
} satisfies ExportedHandler<Env>;
