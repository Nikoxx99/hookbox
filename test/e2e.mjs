// Drives a running Hookbox with the built CLI:  node test/e2e.mjs [address]
// The key comes from HOOKBOX_KEY ("dev" by default, the one of pnpm dev). It creates its own box and deletes it.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

const site = (process.argv[2] ?? "http://127.0.0.1:4520").replace(/\/$/, "");
const key = process.env.HOOKBOX_KEY ?? "dev";
const config = mkdtempSync(join(tmpdir(), "hookbox-"));
const env = { ...process.env, HOOKBOX_CONFIG_DIR: config, HOOKBOX_SITE: site, NO_COLOR: "1" };
delete env.FORCE_COLOR;

const step = async (name, run) => {
  const started = performance.now();
  await run();
  console.log(`✓ ${name} (${Math.round(performance.now() - started)} ms)`);
};
const until = async (what, check) => {
  for (let i = 0; i < 100; i++) {
    const value = await check();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Waited too long for ${what}`);
};
const api = async (path, { method = "GET", body, token = key, headers = {} } = {}) => {
  const response = await fetch(`${site}/api/${path}`, {
    method,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: response.status, headers: response.headers, json: await response.json().catch(() => null) };
};
const running = new Set();
const cli = (args, { withKey = true } = {}) => {
  const child = spawn(process.execPath, ["dist/cli.js", ...args], { env: withKey ? { ...env, HOOKBOX_URL: site, HOOKBOX_KEY: key } : env });
  const result = { child, out: "", code: null };
  running.add(child);
  child.stdout.on("data", (data) => (result.out += data));
  child.stderr.on("data", (data) => (result.out += data));
  result.done = new Promise((resolve) =>
    child.on("close", (code) => {
      running.delete(child);
      result.code = code;
      resolve(result);
    }),
  );
  return result;
};

/** The application being developed: remembers what it receives. */
const received = [];
let answer = 200;
const app = createServer((request, response) => {
  const chunks = [];
  request.on("data", (chunk) => chunks.push(chunk));
  request.on("end", () => {
    received.push({ method: request.method, url: request.url, headers: request.headers, body: Buffer.concat(chunks) });
    response.writeHead(answer).end("seen");
  });
});
await new Promise((resolve) => app.listen(0, "127.0.0.1", resolve));
const port = app.address().port;

const secret = "whsec_e2e";
const stripe = (body, time) => ({
  "stripe-signature": `t=${time},v1=${createHmac("sha256", secret).update(`${time}.`).update(body).digest("hex")}`,
  "content-type": "application/json",
});
const seconds = () => Math.floor(Date.now() / 1000);
let box;

try {
  await step("the door is closed without the key", async () => {
    assert.equal((await api("boxes", { token: "" })).status, 401);
    assert.equal((await api("boxes", { token: "wrong" })).status, 401);
    assert.equal((await api("login", { method: "POST", token: "", body: { key: "wrong" } })).status, 401);
  });

  await step("the session cookie only works from its own site", async () => {
    const login = await api("login", { method: "POST", token: "", body: { key } });
    assert.equal(login.status, 200);
    const cookie = login.headers.get("set-cookie");
    assert.match(cookie, /HttpOnly; SameSite=Strict/);
    const session = { cookie: cookie.split(";")[0] };
    assert.equal((await api("boxes", { token: "", headers: session })).status, 200);
    const create = (origin) => api("boxes", { method: "POST", token: "", headers: { ...session, origin }, body: { name: "" } });
    assert.equal((await create("https://evil.example")).status, 401);
    assert.equal((await create(new URL(site).origin)).status, 400);
    assert.equal((await api("boxes", { token: "", headers: { cookie: "hookbox=9999999999.".padEnd(83, "0") } })).status, 401);
  });

  await step("hookbox new creates a box that hides its secret", async () => {
    const made = await cli(["new", `e2e ${randomUUID().slice(0, 8)}`, "--provider", "stripe", "--secret", secret, "--json"]).done;
    assert.equal(made.code, 0, made.out);
    box = JSON.parse(made.out);
    assert.equal(box.hasSecret, true);
    assert.ok(!made.out.includes(secret));
    box.local = site + new URL(box.url).pathname;
  });

  const post = (body, headers = {}, path = "") => fetch(box.local + path, { method: "POST", body, headers });
  const events = async (query = "") => (await api(`boxes/${box.id}/events${query}`)).json.events;

  await step("stores the exact bytes, the path and the query, and not the address of whoever calls", async () => {
    const body = Buffer.from([0, 255, 10, 13, 200]);
    const response = await post(body, { "x-forwarded-for": "203.0.113.9", "x-mine": "yes" }, "/orders/new?a=1&b=%20");
    assert.equal(response.status, 200);
    const [event] = await events();
    assert.equal(event.path, "/orders/new");
    assert.equal(event.query, "a=1&b=%20");
    assert.equal(event.signature.state, "missing");
    const detail = (await api(`boxes/${box.id}/events/${event.n}`)).json;
    assert.deepEqual(Buffer.from(detail.body, "base64"), body);
    const headers = Object.fromEntries(detail.headers);
    assert.equal(headers["x-mine"], "yes");
    assert.ok(!Object.keys(headers).some((name) => /^(cf-|x-forwarded|x-real-ip)/.test(name)));
  });

  await step("tells signed, forged and late apart, and finds text inside bodies", async () => {
    const body = JSON.stringify({ type: "invoice.paid", id: "evt_needle" });
    await post(body, stripe(body, seconds()));
    await post(body, { "stripe-signature": `t=${seconds()},v1=${"0".repeat(64)}` });
    await post(body, stripe(body, seconds() - 4000));
    const [late, forged, signed] = await events("?q=NEEDLE");
    assert.deepEqual(signed.signature, { state: "valid" });
    assert.deepEqual(forged.signature, { state: "invalid", reason: "mismatch" });
    assert.deepEqual(late.signature, { state: "invalid", reason: "expired" });
    assert.equal(signed.label, "invoice.paid");
    assert.equal((await events("?q=nothing-like-this")).length, 0);
  });

  await step("checks again what was stored when the secret changes", async () => {
    const change = (secret) => api(`boxes/${box.id}`, { method: "PATCH", body: { secret } });
    await change("another");
    assert.equal((await events("?q=needle"))[2].signature.reason, "mismatch");
    await change("");
    assert.equal((await events("?q=needle"))[2].signature.state, "unchecked");
    await change(secret);
    assert.equal((await events("?q=needle"))[2].signature.state, "valid");
  });

  await step("answers what the box says, and Meta's verification", async () => {
    const { json } = await api(`boxes/${box.id}`, { method: "PATCH", body: { status: 503, reply: '{"later":true}' } });
    const response = await post("x");
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("content-type"), "application/json");
    await api(`boxes/${box.id}`, { method: "PATCH", body: { status: 200, reply: "ok" } });
    const verify = (token) => fetch(`${box.local}?hub.mode=subscribe&hub.verify_token=${token}&hub.challenge=1158201444`);
    assert.equal(await (await verify(json.verifyToken)).text(), "1158201444");
    assert.equal((await verify("other")).status, 403);
    assert.equal((await api(`boxes/${box.id}`, { method: "PATCH", body: { status: 99 } })).status, 400);
  });

  await step("hookbox forward --missed delivers what was waiting and what arrives", async () => {
    received.length = 0;
    const waiting = (await events()).length;
    const terminal = cli(["forward", `${port}/hooks`, "--box", box.name, "--missed"]);
    await until("the missed ones", () => received.length === waiting);
    assert.equal(received[0].url, "/hooks/orders/new?a=1&b=%20");
    assert.deepEqual(received[0].body, Buffer.from([0, 255, 10, 13, 200]));

    received.length = 0;
    answer = 500;
    const body = JSON.stringify({ type: "live.one", text: "ñ".repeat(400_000) });
    const headers = stripe(body, seconds());
    await post(body, headers);
    const live = await until("the live one", () => received[0]);
    assert.equal(live.body.toString(), body);
    assert.equal(live.headers["stripe-signature"], headers["stripe-signature"]);
    const event = await until("its result", async () => (await events()).find((each) => each.label === "live.one" && each.lastSend === 500));
    answer = 200;

    assert.equal((await api(`boxes/${box.id}/events/${event.n}/send`, { method: "POST", body: { to: "cli" } })).status, 202);
    await until("the second delivery", () => received.length === 2);
    await until("the line in the terminal", () => /live\.one.*signed.*200/.test(terminal.out));
    terminal.child.kill();
    await terminal.done;
    await until("the disconnection", async () => (await api(`boxes/${box.id}`)).json.listeners === 0);
    assert.equal((await api(`boxes/${box.id}/events/${event.n}/send`, { method: "POST", body: { to: "cli" } })).status, 409);
  });

  await step("hookbox resend signs a late Stripe webhook again and leaves a forged one as it was", async () => {
    const [late, forged] = await events("?q=needle");
    received.length = 0;
    const sent = await cli(["resend", String(late.n), String(port), "--box", box.id, "--json"]).done;
    assert.equal(sent.code, 0, sent.out);
    assert.equal(JSON.parse(sent.out).resigned, true);
    const [, time, signature] = received[0].headers["stripe-signature"].match(/^t=(\d+),v1=(\w+)$/);
    assert.ok(seconds() - Number(time) < 30);
    assert.equal(signature, createHmac("sha256", secret).update(`${time}.`).update(received[0].body).digest("hex"));
    await cli(["resend", String(forged.n), String(port), "--box", box.id]).done;
    assert.match(received[1].headers["stripe-signature"], /v1=0{64}$/);
  });

  await step("resends from the server and reports a destination that does not answer", async () => {
    const [event] = await events("?q=needle");
    const health = (await api(`boxes/${box.id}/events/${event.n}/send`, { method: "POST", body: { to: "https://example.com/" } })).json;
    assert.ok(health.status > 0, JSON.stringify(health));
    const nobody = (await api(`boxes/${box.id}/events/${event.n}/send`, { method: "POST", body: { to: "https://nobody.invalid/" } })).json;
    assert.ok(nobody.status === 0 || nobody.status >= 500, JSON.stringify(nobody));
    assert.equal((await api(`boxes/${box.id}/events/${event.n}/send`, { method: "POST", body: { to: "file:///etc/passwd" } })).status, 400);
    const shown = await cli(["show", String(event.n), "--box", box.id]).done;
    assert.match(shown.out, /"id": "evt_needle"/);
  });

  await step("rejects what is too large", async () => {
    assert.equal((await post(Buffer.alloc(10 * 1024 * 1024 + 1))).status, 413);
    const big = Buffer.alloc(3 * 1024 * 1024, "a");
    assert.equal((await post(big)).status, 200);
    const [event] = await events();
    assert.equal((await api(`boxes/${box.id}/events/${event.n}`)).json.body, null);
    const whole = await fetch(`${site}/api/boxes/${box.id}/events/${event.n}/body`, { headers: { authorization: `Bearer ${key}` } });
    assert.ok(big.equals(Buffer.from(await whole.arrayBuffer())));
  });

  const lends = (await api("temp", { token: "" })).status === 405 && (await fetch(`${site}/try/`)).ok;
  if (lends) {
    await step("hookbox forward without a key borrows a temporary address", async () => {
      received.length = 0;
      const terminal = cli(["forward", String(port)], { withKey: false });
      const [, id] = await until("the address", () => terminal.out.match(/\/t\/([a-z0-9]+)/));
      const [, token] = terminal.out.match(/#[a-z0-9]+\.([a-z0-9]+)/);
      await until("the connection", async () => (await api(`temp/${id}`, { token })).json.listeners === 1);
      const hook = await fetch(`${site}/t/${id}`, { method: "POST", body: '{"type":"borrowed"}' });
      assert.equal(hook.status, 200);
      await until("the delivery", () => received.length === 1);

      assert.equal((await api(`temp/${id}`, { token: "x" })).status, 404);
      assert.equal((await api(`temp/${id}`, { token, method: "PATCH", body: { reply: "<h1>" } })).status, 403);
      assert.equal((await api(`temp/${id}/events/1/send`, { token, method: "POST", body: { to: "https://example.com" } })).status, 403);
      assert.equal((await api(`temp/${id}/sample`, { token, method: "POST", body: { provider: "github" } })).status, 201);
      await until("the sample", () => received.length === 2);
      const { events } = (await api(`temp/${id}/events`, { token })).json;
      assert.equal(events[0].signature.state, "valid");
      assert.equal((await fetch(`${site}/t/${id}`, { method: "POST", body: "a".repeat(256 * 1024 + 1) })).status, 413);
      terminal.child.kill();
      await terminal.done;
    });
  }

  await step("a deleted box stops receiving", async () => {
    assert.equal((await api(`boxes/${box.id}`, { method: "DELETE" })).status, 200);
    assert.equal((await post("x")).status, 404);
    assert.ok(!(await api("boxes")).json.boxes.some((each) => each.id === box.id));
    box = null;
  });
  console.log("\nAll good");
} finally {
  for (const child of running) child.kill();
  if (box) await api(`boxes/${box.id}`, { method: "DELETE" });
  app.close();
  app.closeAllConnections();
  rmSync(config, { recursive: true, force: true });
}
