import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { makeSample } from "../src/shared/samples.ts";
import { detectProvider, labelOf, sign, verify } from "../src/shared/signatures.ts";
import type { HeaderList, SignedProvider } from "../src/shared/types.ts";

const bytes = (text: string) => new TextEncoder().encode(text);
const NOW = 1_798_000_000;

test("GitHub: the example of its documentation", async () => {
  const headers: HeaderList = [
    ["X-GitHub-Event", "ping"],
    ["X-Hub-Signature-256", "sha256=757107ea0eb2509fc211221cce984b8a37570b6d7586c22c46f4379c8b043e17"],
  ];
  const secret = "It's a Secret to Everybody";
  assert.deepEqual(await verify("any", secret, headers, bytes("Hello, World!"), NOW), { state: "valid" });
  assert.deepEqual(await verify("github", secret, headers, bytes("Hello, World"), NOW), { state: "invalid", reason: "mismatch" });
});

test("Stripe: accepts any of its v1 signatures and watches the time", async () => {
  const body = '{"id":"evt_1"}';
  const good = createHmac("sha256", "whsec_x").update(`${NOW}.${body}`).digest("hex");
  const header = (value: string): HeaderList => [["stripe-signature", value]];
  const check = (value: string, now = NOW) => verify("stripe", "whsec_x", header(value), bytes(body), now);
  assert.deepEqual(await check(`t=${NOW},v1=${"0".repeat(64)},v1=${good},v0=zzz`), { state: "valid" });
  assert.deepEqual(await check(`t=${NOW},v1=${good}`, NOW + 300), { state: "valid" });
  assert.deepEqual(await check(`t=${NOW},v1=${good}`, NOW + 301), { state: "invalid", reason: "expired" });
  assert.deepEqual(await check(`t=${NOW + 1},v1=${good}`), { state: "invalid", reason: "mismatch" });
  assert.deepEqual(await check(`t=${NOW},v0=${good}`), { state: "invalid", reason: "malformed" });
});

test("Shopify signs in Base64", async () => {
  const signature = createHmac("sha256", "secreto ñ").update("{}").digest("base64");
  assert.deepEqual(await verify("any", "secreto ñ", [["x-shopify-hmac-sha256", signature]], bytes("{}"), NOW), { state: "valid" });
});

test("without a secret nothing is checked, and without a signature it is missing", async () => {
  assert.deepEqual(await verify("any", "", [["stripe-signature", "t=1,v1=a"]], bytes(""), NOW), { state: "unchecked" });
  assert.deepEqual(await verify("any", "s", [], bytes(""), NOW), { state: "missing" });
  assert.deepEqual(await verify("meta", "s", [["x-shopify-hmac-sha256", "a"]], bytes(""), NOW), { state: "missing" });
  assert.deepEqual(await verify("meta", "s", [["x-hub-signature-256", "md5=a"]], bytes(""), NOW), { state: "invalid", reason: "malformed" });
});

test("every sample passes its own check, binary bodies included", async () => {
  for (const provider of ["stripe", "github", "shopify", "meta"] satisfies SignedProvider[]) {
    const sample = await makeSample(provider, "s3cret", NOW);
    assert.equal(detectProvider(sample.headers), provider);
    assert.deepEqual(await verify("any", "s3cret", sample.headers, sample.body, NOW), { state: "valid" });
    const binary = new Uint8Array([0, 255, 128, 10]);
    assert.deepEqual(await verify(provider, "k", [await sign(provider, "k", binary, NOW)], binary, NOW), { state: "valid" });
  }
});

test("names each webhook", async () => {
  const label = async (provider: SignedProvider) => {
    const { headers, body } = await makeSample(provider, "", NOW);
    return labelOf(headers, body);
  };
  assert.equal(await label("stripe"), "checkout.session.completed");
  assert.equal(await label("github"), "pull_request.opened");
  assert.equal(await label("shopify"), "orders/create");
  assert.equal(await label("meta"), "messages");
  const status = { entry: [{ changes: [{ field: "messages", value: { statuses: [{ status: "delivered" }] } }] }] };
  assert.equal(labelOf([], bytes(JSON.stringify(status))), "messages.delivered");
  assert.equal(labelOf([], bytes("a=1&b=2")), "");
  assert.equal(labelOf([], bytes("null")), "");
});
