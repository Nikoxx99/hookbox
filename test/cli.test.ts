import assert from "node:assert/strict";
import { test } from "node:test";
import { readDomain, workerConfig } from "../src/cli/deploy.ts";
import { destination, readTarget } from "../src/cli/forward.ts";
import { indent } from "../src/panel/indent.ts";
import { WORDS } from "../src/panel/words.ts";

test("understands a port, a path and an address", () => {
  assert.equal(readTarget("3000").href, "http://localhost:3000/");
  assert.equal(readTarget("3000/api/webhooks").href, "http://localhost:3000/api/webhooks");
  assert.equal(readTarget("localhost:8080/x").href, "http://localhost:8080/x");
  assert.equal(readTarget("https://dev.example.com/x?a=1").href, "https://dev.example.com/x?a=1");
  assert.throws(() => readTarget("99999"), /not a port/);
  assert.throws(() => readTarget("http://"), /not a port or an address/);
});

test("adds the path and the query that the webhook brought", () => {
  assert.equal(destination(readTarget("3000/api/"), "/orders", "a=1").href, "http://localhost:3000/api/orders?a=1");
  assert.equal(destination(readTarget("http://x.test/h?k=v"), "", "a=1").href, "http://x.test/h?k=v&a=1");
});

test("reads the domain as people paste it", () => {
  assert.equal(readDomain(" https://Hooks.Example.com/panel "), "hooks.example.com");
  assert.equal(readDomain(""), "");
  assert.throws(() => readDomain("hooks"), /not a domain/);
});

test("publishes on workers.dev only without a domain", () => {
  assert.equal(workerConfig("hookbox", "", "/x").workers_dev, true);
  const own = workerConfig("hookbox", "hooks.example.com", "/x");
  assert.equal(own.workers_dev, false);
  assert.deepEqual(own.routes, [{ pattern: "hooks.example.com", custom_domain: true }]);
});

test("indents JSON without touching its values", () => {
  assert.equal(
    indent('{"id":820982911946154508,"a":[],"b":{"c":"{x}: \\"1\\""}}'),
    '{\n  "id": 820982911946154508,\n  "a": [],\n  "b": {\n    "c": "{x}: \\"1\\""\n  }\n}',
  );
  assert.equal(indent("a=1"), null);
  const value = { a: [1, [2, {}], null, true, -1.5e3], "": "ñ\n" };
  assert.equal(indent(JSON.stringify(value)), JSON.stringify(value, null, 2));
});

test("the panel says the same things in both languages", () => {
  const shape = (value: unknown): unknown =>
    value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([key, each]) => [key, shape(each)])) : typeof value;
  assert.deepEqual(shape(WORDS.es), shape(WORDS.en));
});
