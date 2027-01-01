import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { fromBase64 } from "../shared/bytes.ts";
import type { Delivery, DeliveryResult } from "../shared/types.ts";
import { type BoxClient, findBox, reasonOf } from "./client.ts";
import { Stop } from "./config.ts";
import { bold, clock, dim, pad, red, status, title, verdict } from "./print.ts";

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
const ANSWER_TIMEOUT = 30_000;

/** `3000`, `3000/api/webhooks`, `localhost:3000/x` or a full address. */
export function readTarget(text: string): URL {
  const full = /^\d+(\/|$)/.test(text) ? `http://localhost:${text}` : /^https?:\/\//.test(text) ? text : `http://${text}`;
  if (!URL.canParse(full)) throw new Stop(`"${text}" is not a port or an address. Try: hookbox forward 3000/api/webhooks`);
  const port = /^\d+/.exec(text)?.[0];
  if (port && (Number(port) < 1 || Number(port) > 65535)) throw new Stop(`${port} is not a port.`);
  return new URL(full);
}

export function destination(target: URL, path: string, query: string): URL {
  const url = new URL(target);
  if (path) url.pathname = url.pathname.replace(/\/$/, "") + path;
  if (query) url.search = url.search ? `${url.search}&${query}` : query;
  return url;
}

/** Plain node:http, because fetch changes headers and refuses a GET with a body. */
function post(url: URL, delivery: Delivery, body: Uint8Array): Promise<{ status: number; reply: string }> {
  return new Promise((resolve, reject) => {
    const headers: Record<string, string | string[]> = {};
    for (const [name, value] of delivery.headers) if (!HOP.has(name.toLowerCase())) headers[name] = value;
    headers["content-length"] = String(body.length);
    const open = url.protocol === "https:" ? httpsRequest : httpRequest;
    const outgoing = open(url, { method: delivery.method, headers, timeout: ANSWER_TIMEOUT }, (answer) => {
      let reply = "";
      answer.setEncoding("utf8");
      answer.on("data", (text: string) => {
        if (reply.length < 4096) reply += text;
      });
      answer.on("end", () => resolve({ status: answer.statusCode ?? 0, reply: reply.slice(0, 4096) }));
      answer.on("error", reject);
    });
    outgoing.on("timeout", () => outgoing.destroy(new Error(`no answer in ${ANSWER_TIMEOUT / 1000} s`)));
    outgoing.on("error", reject);
    outgoing.end(body);
  });
}

function report(delivery: Delivery, url: URL, code: number, reply: string, ms: number) {
  const name = delivery.label || `${delivery.method} ${delivery.path || "/"}`;
  const note = code === 0 ? red(reply === "ECONNREFUSED" ? `nothing is listening on ${url.host}` : reply) : dim(`${ms} ms`);
  const extra = delivery.resigned ? dim("new signature") : "";
  const columns = [dim(clock(Date.now())), dim(pad(`#${delivery.n}`, 5)), pad(bold(name), 34), pad(verdict(delivery.signature), 11), status(code), note, extra];
  console.log(columns.join("  ").trimEnd());
}

async function deliver(box: BoxClient, target: URL, delivery: Delivery, silent = false): Promise<DeliveryResult> {
  const url = destination(target, delivery.path, delivery.query);
  const started = performance.now();
  let code = 0;
  let reply: string;
  try {
    const body = delivery.body === null ? await box.body(delivery.n) : fromBase64(delivery.body);
    ({ status: code, reply } = await post(url, delivery, body));
  } catch (error) {
    reply = reasonOf(error);
  }
  const ms = Math.round(performance.now() - started);
  if (!silent) report(delivery, url, code, reply, ms);
  return { t: "result", n: delivery.n, target: url.href, status: code, ms, reply, resigned: delivery.resigned };
}

export async function forward(targetText: string, options: { box?: string; missed: boolean }) {
  const target = readTarget(targetText);
  const box = await findBox(options.box);

  console.log(`\n${title()}\n`);
  console.log(`  ${dim("receives")}  ${bold(box.info.url)}`);
  console.log(`  ${dim("sends to")}  ${target.href}`);
  if (box.temporary) {
    const { site } = box;
    console.log(`  ${dim("see them")}  ${site}/try/#${box.info.id}.${box.token}`);
    console.log(
      `\n  ${dim(`Temporary address: it is deleted on ${new Date(box.info.expires as number).toLocaleString()}. For one of your own, run hookbox deploy.`)}`,
    );
  } else {
    console.log(`  ${dim("see them")}  ${box.site}/panel/#/${box.info.id}`);
  }
  console.log("");

  let wait = 1000;
  let missed = options.missed;
  let warned = false;
  for (;;) {
    const ended = await listen(box, target, missed, () => {
      if (warned) console.log(dim(`${clock(Date.now())}  connected again`));
      wait = 1000;
      warned = false;
      // Whatever arrives during a cut is delivered on reconnecting.
      missed = true;
    });
    if (ended === 4404) throw new Stop("This box no longer exists.");
    // A rejected connection hides its reason, so the address is asked: it stops here if the key or the box are gone.
    await box.events().catch((error: unknown) => {
      if (error instanceof Stop && !/does not answer|answered 5|failed on the server/.test(error.message)) throw error;
    });
    if (!warned) console.log(dim(`${clock(Date.now())}  connection lost, trying again`));
    warned = true;
    await new Promise((resolve) => setTimeout(resolve, wait));
    wait = Math.min(wait * 2, 30_000);
  }
}

/** Delivers one stored webhook from this computer. */
export async function resend(box: BoxClient, n: number, targetText: string): Promise<DeliveryResult> {
  const target = readTarget(targetText);
  return new Promise((resolve, reject) => {
    const socket = box.listen({ only: n });
    let result: DeliveryResult | undefined;
    socket.addEventListener("error", () => reject(new Stop(`${box.site} does not answer.`)));
    socket.addEventListener("close", (event) => {
      // The box closes once it has saved the result.
      if (result) resolve(result);
      else reject(new Stop(event.reason || "The connection was closed."));
    });
    socket.addEventListener("message", async (event) => {
      result = await deliver(box, target, JSON.parse(String(event.data)), true);
      socket.send(JSON.stringify(result));
    });
  });
}

/** Resolves with the closing code when the connection ends. */
function listen(box: BoxClient, target: URL, missed: boolean, opened: () => void): Promise<number> {
  return new Promise((resolve) => {
    const socket = box.listen({ missed });
    let alive = true;
    const pulse = setInterval(() => {
      if (!alive) return end(1006);
      alive = false;
      if (socket.readyState === WebSocket.OPEN) socket.send("ping");
    }, 25_000);
    const end = (code: number) => {
      clearInterval(pulse);
      socket.close();
      resolve(code);
    };
    socket.addEventListener("open", opened);
    socket.addEventListener("error", () => end(1006));
    socket.addEventListener("close", (event) => end(event.code));
    let line = Promise.resolve();
    socket.addEventListener("message", (event) => {
      alive = true;
      if (event.data === "pong") return;
      const message: Delivery = JSON.parse(String(event.data));
      if (message.t !== "deliver") return;
      const run = async () => {
        const result = await deliver(box, target, message);
        if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(result));
      };
      if (message.waited) line = line.then(run);
      else void run();
    });
  });
}
