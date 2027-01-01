import { DurableObject } from "cloudflare:workers";
import { toBase64 } from "../shared/bytes.ts";
import { makeSample } from "../shared/samples.ts";
import { detectProvider, labelOf, SIGNATURE_HEADER, STRIPE_TOLERANCE, sameText, sign, verify } from "../shared/signatures.ts";
import {
  type BoxInfo,
  type BoxSettings,
  type Delivery,
  type DeliveryResult,
  type EventDetail,
  type EventSummary,
  type HeaderList,
  INLINE_BODY,
  type Provider,
  type Send,
  type SignatureReason,
  type SignatureState,
  type SignedProvider,
  type ViewerMessage,
} from "../shared/types.ts";
import type { Env } from "./env.ts";

const CHUNK = 1024 * 1024;
const PAGE = 50;
const LIMITS = {
  own: { events: 1000, bytes: 500 * 1024 * 1024 },
  temp: { events: 50, bytes: 10 * 1024 * 1024 },
};
/** How many stored webhooks are checked again when the secret changes. */
const RECHECK = 200;
const SEND_TIMEOUT = 30_000;
/** Headers that belong to one connection and not to the webhook. */
const HOP = new Set([
  "host",
  "content-length",
  "connection",
  "keep-alive",
  "transfer-encoding",
  "te",
  "trailer",
  "upgrade",
  "expect",
  "accept-encoding",
  "proxy-connection",
]);

interface Config extends BoxSettings {
  id: string;
  url: string;
  created: number;
  secret: string;
  verifyToken: string;
  /** Temporary boxes: what opens them and when they are deleted. */
  token?: string;
  expires?: number;
}

export interface Incoming {
  method: string;
  path: string;
  query: string;
  headers: HeaderList;
  body: Uint8Array;
}

export type NewBox = Pick<Config, "id" | "url" | "name" | "provider"> & Partial<Pick<Config, "secret" | "token" | "expires">>;
export type BoxChanges = Partial<BoxSettings & { secret: string; verifyToken: string }>;

type Row = {
  n: number;
  at: number;
  method: string;
  path: string;
  query: string;
  headers: string;
  label: string;
  provider: Provider;
  size: number;
  state: SignatureState;
  reason: SignatureReason | null;
  last_send: number | null;
};

type SendRow = { id: number; n: number; at: number; target: string; via: "url" | "cli"; status: number; ms: number; reply: string; resigned: number };

const summary = (row: Row): EventSummary => ({
  n: row.n,
  at: row.at,
  method: row.method,
  path: row.path,
  query: row.query,
  label: row.label,
  provider: row.provider,
  size: row.size,
  signature: row.reason ? { state: row.state, reason: row.reason } : { state: row.state },
  ...(row.last_send === null ? {} : { lastSend: row.last_send }),
});

/** One inbox: its settings, its webhooks and whoever is watching them. */
export class Box extends DurableObject<Env> {
  private sql = this.ctx.storage.sql;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  private get config() {
    return this.ctx.storage.kv.get<Config>("config");
  }

  private need(): Config {
    const config = this.config;
    if (!config) throw new Error("This box does not exist");
    return config;
  }

  async create(box: NewBox) {
    this.sql.exec(`
      CREATE TABLE events (
        n INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, method TEXT NOT NULL, path TEXT NOT NULL, query TEXT NOT NULL,
        headers TEXT NOT NULL, label TEXT NOT NULL, provider TEXT NOT NULL, size INTEGER NOT NULL,
        state TEXT NOT NULL, reason TEXT, last_send INTEGER);
      CREATE TABLE chunks (n INTEGER NOT NULL, i INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY (n, i)) WITHOUT ROWID;
      CREATE TABLE sends (
        id INTEGER PRIMARY KEY AUTOINCREMENT, n INTEGER NOT NULL, at INTEGER NOT NULL, target TEXT NOT NULL, via TEXT NOT NULL,
        status INTEGER NOT NULL, ms INTEGER NOT NULL, reply TEXT NOT NULL, resigned INTEGER NOT NULL);
      CREATE INDEX sends_by_event ON sends (n);
    `);
    const config: Config = {
      status: 200,
      reply: "ok",
      secret: "",
      verifyToken: crypto.randomUUID().replaceAll("-", "").slice(0, 20),
      created: Date.now(),
      ...box,
    };
    this.ctx.storage.kv.put("config", config);
    if (config.expires) await this.ctx.storage.setAlarm(config.expires);
  }

  /** Temporary boxes disappear whole. */
  override async alarm() {
    await this.destroy();
  }

  async destroy() {
    this.tell({ t: "gone" });
    for (const socket of this.ctx.getWebSockets()) socket.close(4404, "This box no longer exists");
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  opens(token: string): boolean {
    const config = this.config;
    return Boolean(config?.token && sameText(config.token, token));
  }

  info(): BoxInfo | null {
    const config = this.config;
    if (!config) return null;
    const { secret, token, ...open } = config;
    const count = this.sql.exec<{ events: number; last: number | null }>("SELECT COUNT(*) AS events, MAX(at) AS last FROM events").one();
    return { ...open, hasSecret: secret !== "", events: count.events, ...(count.last ? { last: count.last } : {}), listeners: this.listeners() };
  }

  async change(changes: BoxChanges): Promise<BoxInfo | null> {
    const before = this.need();
    const after = { ...before, ...changes };
    this.ctx.storage.kv.put("config", after);
    if (after.secret !== before.secret || after.provider !== before.provider) await this.recheck(after);
    return this.info();
  }

  private async recheck(config: Config) {
    for (const row of this.sql.exec<Row>("SELECT * FROM events ORDER BY n DESC LIMIT ?", RECHECK).toArray()) {
      const headers: HeaderList = JSON.parse(row.headers);
      const verdict = await verify(config.provider, config.secret, headers, this.body(row.n), Math.floor(row.at / 1000));
      const provider = config.provider === "any" ? detectProvider(headers) : config.provider;
      this.sql.exec("UPDATE events SET state = ?, reason = ?, provider = ? WHERE n = ?", verdict.state, verdict.reason ?? null, provider, row.n);
    }
  }

  /** Stores a webhook and says what to answer. Null when the box does not exist. */
  async receive(incoming: Incoming): Promise<{ status: number; reply: string } | null> {
    const config = this.config;
    if (!config) return null;

    // Meta opens the address once before sending anything, and expects its challenge back.
    const query = new URLSearchParams(incoming.query);
    if (incoming.method === "GET" && query.get("hub.mode") === "subscribe") {
      return sameText(query.get("hub.verify_token") ?? "", config.verifyToken)
        ? { status: 200, reply: query.get("hub.challenge") ?? "" }
        : { status: 403, reply: "The verify token does not match" };
    }

    const at = Date.now();
    const { headers, body } = incoming;
    const verdict = await verify(config.provider, config.secret, headers, body, Math.floor(at / 1000));
    const provider = config.provider === "any" ? detectProvider(headers) : config.provider;
    const row = this.sql
      .exec<Row>(
        `INSERT INTO events (at, method, path, query, headers, label, provider, size, state, reason)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`,
        at,
        incoming.method,
        incoming.path,
        incoming.query,
        JSON.stringify(headers),
        labelOf(headers, body),
        provider,
        body.length,
        verdict.state,
        verdict.reason ?? null,
      )
      .one();
    for (let i = 0; i * CHUNK < body.length; i++) {
      this.sql.exec("INSERT INTO chunks (n, i, data) VALUES (?, ?, ?)", row.n, i, body.slice(i * CHUNK, (i + 1) * CHUNK));
    }
    this.trim(config, row);
    this.tell({ t: "event", event: summary(row) });
    for (const socket of this.ctx.getWebSockets("forward")) socket.send(JSON.stringify(this.delivery(row, headers, body, false)));
    return { status: config.status, reply: config.reply };
  }

  /** Deletes the oldest webhooks once the box is full. */
  private trim(config: Config, newest: Row) {
    const limit = config.token ? LIMITS.temp : LIMITS.own;
    let bytes = (this.ctx.storage.kv.get<number>("bytes") ?? 0) + newest.size;
    const count = this.sql.exec<{ count: number }>("SELECT COUNT(*) AS count FROM events").one().count;
    if (count > limit.events || bytes > limit.bytes) {
      let left = count;
      for (const old of this.sql.exec<{ n: number; size: number }>("SELECT n, size FROM events WHERE n < ? ORDER BY n", newest.n).toArray()) {
        if (left <= limit.events && bytes <= limit.bytes) break;
        this.erase(old.n);
        bytes -= old.size;
        left--;
      }
    }
    this.ctx.storage.kv.put("bytes", bytes);
  }

  private erase(n: number) {
    this.sql.exec("DELETE FROM chunks WHERE n = ?", n);
    this.sql.exec("DELETE FROM sends WHERE n = ?", n);
    this.sql.exec("DELETE FROM events WHERE n = ?", n);
  }

  list(before: number | null, search: string): { events: EventSummary[]; more: boolean } {
    this.need();
    const text = search.trim().toLowerCase();
    const rows = this.sql
      .exec<Row>(
        `SELECT * FROM events WHERE n < ?1 AND (?2 = '' OR instr(lower(label || ' ' || path || ' ' || query || ' ' || headers), ?2)
           OR EXISTS (SELECT 1 FROM chunks WHERE chunks.n = events.n AND instr(lower(CAST(data AS TEXT)), ?2)))
         ORDER BY n DESC LIMIT ?3`,
        before ?? Number.MAX_SAFE_INTEGER,
        text,
        PAGE + 1,
      )
      .toArray();
    return { events: rows.slice(0, PAGE).map(summary), more: rows.length > PAGE };
  }

  private row(n: number): Row | undefined {
    this.need();
    return this.sql.exec<Row>("SELECT * FROM events WHERE n = ?", n).toArray()[0];
  }

  body(n: number): Uint8Array {
    const chunks = this.sql.exec<{ data: ArrayBuffer }>("SELECT data FROM chunks WHERE n = ? ORDER BY i", n).toArray();
    const whole = new Uint8Array(chunks.reduce((total, { data }) => total + data.byteLength, 0));
    let offset = 0;
    for (const { data } of chunks) {
      whole.set(new Uint8Array(data), offset);
      offset += data.byteLength;
    }
    return whole;
  }

  detail(n: number): EventDetail | null {
    const row = this.row(n);
    if (!row) return null;
    const sends = this.sql.exec<SendRow>("SELECT * FROM sends WHERE n = ? ORDER BY id DESC LIMIT 50", n).toArray();
    return {
      ...summary(row),
      headers: JSON.parse(row.headers),
      body: row.size > INLINE_BODY ? null : toBase64(this.body(n)),
      sends: sends.map((send) => ({ ...send, resigned: send.resigned === 1 })),
    };
  }

  remove(n: number) {
    const row = this.row(n);
    if (!row) return;
    this.erase(n);
    this.ctx.storage.kv.put("bytes", Math.max(0, (this.ctx.storage.kv.get<number>("bytes") ?? 0) - row.size));
  }

  clear() {
    this.need();
    this.sql.exec("DELETE FROM chunks");
    this.sql.exec("DELETE FROM sends");
    this.sql.exec("DELETE FROM events");
    this.ctx.storage.kv.put("bytes", 0);
  }

  /** The stored headers, with a new signature when Stripe's would already be rejected. Only webhooks that Stripe did sign get one. */
  private async freshHeaders(row: Row): Promise<{ headers: HeaderList; resigned: boolean }> {
    const headers: HeaderList = JSON.parse(row.headers);
    const { secret } = this.need();
    const signed = row.state === "valid" || row.reason === "expired";
    const late = Date.now() - row.at > (STRIPE_TOLERANCE - 60) * 1000 || row.reason === "expired";
    if (row.provider !== "stripe" || !secret || !signed || !late) return { headers, resigned: false };
    const fresh = await sign("stripe", secret, this.body(row.n), Math.floor(Date.now() / 1000));
    return { headers: [...headers.filter(([name]) => name.toLowerCase() !== SIGNATURE_HEADER.stripe), fresh], resigned: true };
  }

  private delivery(row: Row, headers: HeaderList, body: Uint8Array, resigned: boolean): Delivery {
    const { n, at, label, signature, method, path, query } = summary(row);
    return { t: "deliver", n, at, label, signature, method, path, query, headers, body: body.length > INLINE_BODY ? null : toBase64(body), resigned };
  }

  /** Sends a stored webhook to an address. */
  async sendTo(n: number, target: string): Promise<Send | null> {
    const row = this.row(n);
    if (!row) return null;
    const { headers, resigned } = await this.freshHeaders(row);
    const url = new URL(target);
    if (row.path) url.pathname = url.pathname.replace(/\/$/, "") + row.path;
    if (row.query) url.search = url.search ? `${url.search}&${row.query}` : row.query;
    const body = this.body(n);
    const started = Date.now();
    let status = 0;
    let reply = "";
    try {
      const response = await fetch(url, {
        method: row.method,
        headers: headers.filter(([name]) => !HOP.has(name.toLowerCase())),
        body: row.method === "GET" || row.method === "HEAD" ? null : body,
        redirect: "manual",
        signal: AbortSignal.timeout(SEND_TIMEOUT),
      });
      status = response.status;
      reply = await firstText(response);
    } catch (error) {
      reply = error instanceof Error ? error.message : String(error);
    }
    return this.record({ n, target: url.href, via: "url", status, ms: Date.now() - started, reply, resigned });
  }

  /** Sends a stored webhook to the connected terminals. False when there are none. */
  async sendToTerminals(n: number): Promise<boolean> {
    const row = this.row(n);
    const sockets = this.ctx.getWebSockets("forward");
    if (!row || sockets.length === 0) return false;
    const { headers, resigned } = await this.freshHeaders(row);
    const message = JSON.stringify(this.delivery(row, headers, this.body(n), resigned));
    for (const socket of sockets) socket.send(message);
    return true;
  }

  private record(send: Omit<Send, "id" | "at">): Send {
    const at = Date.now();
    const { id } = this.sql
      .exec<{ id: number }>(
        "INSERT INTO sends (n, at, target, via, status, ms, reply, resigned) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id",
        send.n,
        at,
        send.target,
        send.via,
        send.status,
        send.ms,
        send.reply,
        send.resigned ? 1 : 0,
      )
      .one();
    this.sql.exec("UPDATE events SET last_send = ? WHERE n = ?", send.status, send.n);
    const saved = { id, at, ...send };
    this.tell({ t: "send", send: saved });
    return saved;
  }

  async sample(provider: SignedProvider) {
    const config = this.need();
    let { secret } = config;
    if (!secret && config.token) {
      // So that whoever is trying it sees a verified signature.
      secret = `whsec_test_${crypto.randomUUID().replaceAll("-", "")}`;
      this.ctx.storage.kv.put("config", { ...config, secret });
    }
    const made = await makeSample(provider, secret, Math.floor(Date.now() / 1000));
    await this.receive({ ...made, path: "", query: "" });
  }

  /** WebSocket of the panel (`view`), of a terminal (`forward`) or of a terminal that asks for a single webhook (`once`). */
  override async fetch(request: Request): Promise<Response> {
    this.need();
    const url = new URL(request.url);
    const only = Number(url.searchParams.get("only"));
    const role = url.searchParams.get("as") !== "forward" ? "view" : only ? "once" : "forward";
    const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
    this.ctx.acceptWebSocket(server, [role]);
    if (role === "once") {
      const row = this.row(only);
      if (row) await this.sendStored(server, row);
      else server.close(4004, "That webhook is not in this box");
    } else if (role === "forward") {
      this.tell({ t: "listeners", count: this.listeners() });
      if (url.searchParams.has("missed")) await this.sendMissed(server);
    } else {
      server.send(JSON.stringify({ t: "listeners", count: this.listeners() } satisfies ViewerMessage));
    }
    const protocol = request.headers.get("sec-websocket-protocol")?.split(",")[0]?.trim();
    return new Response(null, { status: 101, webSocket: client, headers: protocol ? { "sec-websocket-protocol": protocol } : {} });
  }

  /** What arrived and never reached a destination, oldest first. */
  private async sendMissed(socket: WebSocket) {
    const rows = this.sql
      .exec<Row>("SELECT * FROM (SELECT * FROM events WHERE last_send IS NULL OR last_send = 0 ORDER BY n DESC LIMIT 100) ORDER BY n")
      .toArray();
    for (const row of rows) await this.sendStored(socket, row, true);
  }

  private async sendStored(socket: WebSocket, row: Row, waited = false) {
    const { headers, resigned } = await this.freshHeaders(row);
    socket.send(JSON.stringify({ ...this.delivery(row, headers, this.body(row.n), resigned), waited }));
  }

  override webSocketMessage(socket: WebSocket, message: string | ArrayBuffer) {
    if (typeof message !== "string" || this.ctx.getTags(socket).includes("view")) return;
    let result: Partial<DeliveryResult>;
    try {
      result = JSON.parse(message);
    } catch {
      return;
    }
    if (result.t !== "result" || !Number.isInteger(result.n) || !this.row(result.n as number)) return;
    this.record({
      n: result.n as number,
      target: String(result.target ?? "").slice(0, 2000),
      via: "cli",
      status: Number.isInteger(result.status) ? (result.status as number) : 0,
      ms: Number.isFinite(result.ms) ? Math.round(result.ms as number) : 0,
      reply: String(result.reply ?? "").slice(0, 4096),
      resigned: result.resigned === true,
    });
    if (this.ctx.getTags(socket).includes("once")) socket.close(1000, "Saved");
  }

  override webSocketClose(socket: WebSocket) {
    if (this.config && this.ctx.getTags(socket).includes("forward")) this.tell({ t: "listeners", count: this.listeners(socket) });
  }

  private listeners(except?: WebSocket) {
    return this.ctx.getWebSockets("forward").filter((socket) => socket !== except && socket.readyState === WebSocket.OPEN).length;
  }

  private tell(message: ViewerMessage) {
    const text = JSON.stringify(message);
    for (const socket of this.ctx.getWebSockets("view")) socket.send(text);
  }
}

/** The beginning of an answer, without waiting for the rest. */
async function firstText(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let text = "";
  while (text.length < 4096) {
    const { done, value } = await reader.read();
    if (done) break;
    text += decoder.decode(value, { stream: true });
  }
  await reader.cancel();
  return text.slice(0, 4096);
}
