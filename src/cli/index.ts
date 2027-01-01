import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { parseArgs } from "node:util";
import { fromBase64 } from "../shared/bytes.ts";
import { PROVIDERS, type Provider } from "../shared/types.ts";
import { createBox, findBox, listBoxes, owner } from "./client.ts";
import { origin, Stop, save } from "./config.ts";
import { deploy } from "./deploy.ts";
import { forward, resend } from "./forward.ts";
import { bold, clock, dim, red, status, table, title, verdict } from "./print.ts";

declare const VERSION: string;

const HELP = `
${title()}  ${VERSION}

  ${bold("hookbox forward")} 3000                 deliver every webhook to your localhost
  ${bold("hookbox forward")} 3000/api/webhooks    to a path
  ${bold("hookbox forward")} 3000 --missed        with what arrived while you were away

  ${bold("hookbox deploy")}                       install or update your own Hookbox on Cloudflare
  ${bold("hookbox login")} <address>              use one that is already installed

  ${bold("hookbox boxes")}                        your boxes and their addresses
  ${bold("hookbox new")} <name>                   create a box
  ${bold("hookbox list")} [text]                  the latest webhooks, or the ones that contain a text
  ${bold("hookbox show")} <number>                one webhook whole
  ${bold("hookbox resend")} <number> 3000       send it again, to a port or an address

${dim("options")}
  --box <name>        which box, when you have several
  --provider <name>   new: stripe, github, shopify or meta
  --secret <text>     new: the signing secret
  --domain <domain>   deploy: an address of yours, such as hooks.example.com
  --workers-dev       deploy: a free workers.dev address
  --name <name>       deploy: the name of the worker
  --json              boxes, new, list, show, resend: for scripts and agents

${dim("Without your own Hookbox, forward borrows a temporary address at hookbox.nicodelatam.com for 24 hours.")}
`;

const { values, positionals } = (() => {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        box: { type: "string", short: "b" },
        missed: { type: "boolean", default: false },
        provider: { type: "string" },
        secret: { type: "string" },
        domain: { type: "string" },
        "workers-dev": { type: "boolean", default: false },
        name: { type: "string" },
        key: { type: "string" },
        json: { type: "boolean", default: false },
        help: { type: "boolean", short: "h", default: false },
        version: { type: "boolean", short: "v", default: false },
      },
    });
  } catch (error) {
    console.error(`${red((error as Error).message)}\nRun hookbox --help to see the options.`);
    process.exit(2);
  }
})();

const need = (value: string | undefined, usage: string) => {
  if (!value) throw new Stop(`Usage: hookbox ${usage}`);
  return value;
};
const numberOf = (text: string) => {
  const n = Number(text.replace(/^#/, ""));
  if (!Number.isInteger(n) || n < 1) throw new Stop(`"${text}" is not the number of a webhook. See them with: hookbox list`);
  return n;
};
const mine = () => {
  const found = owner();
  if (!found) throw new Stop("Connect this computer to your Hookbox with hookbox login <address>, or install one with hookbox deploy.");
  return found;
};
const asJson = (value: unknown) => console.log(JSON.stringify(value, null, 2));

/** Reads the key without showing it. */
async function askKey(): Promise<string> {
  if (!process.stdin.isTTY) throw new Stop("Pass the key in the HOOKBOX_KEY variable.");
  process.stdout.write("Key: ");
  const ask = createInterface({ input: process.stdin, output: new Writable({ write: (_, __, done) => done() }), terminal: true });
  const key = await ask.question("");
  ask.close();
  process.stdout.write("\n");
  return key.trim();
}

async function login(address: string) {
  const url = origin(address);
  const key = values.key ?? process.env.HOOKBOX_KEY ?? (await askKey());
  const boxes = await listBoxes({ url, key });
  save({ url, key });
  console.log(`Connected to ${bold(url)}, with ${boxes.length} ${boxes.length === 1 ? "box" : "boxes"}.`);
}

async function run(command: string | undefined, [first, second]: string[]) {
  if (values.version) return console.log(VERSION);
  if (values.help || !command || command === "help") return console.log(HELP);
  switch (command) {
    case "forward":
      return forward(need(first, "forward <port or address>"), { ...(values.box ? { box: values.box } : {}), missed: values.missed });
    case "deploy":
      return deploy({
        "workers-dev": values["workers-dev"],
        ...(values.domain ? { domain: values.domain } : {}),
        ...(values.name ? { name: values.name } : {}),
      });
    case "login":
      return login(need(first, "login <address>"));
    case "boxes": {
      const boxes = await listBoxes(mine());
      if (values.json) return asJson(boxes);
      if (boxes.length === 0) return console.log("There are no boxes yet. Create one with: hookbox new stripe --provider stripe");
      return console.log(table(boxes.map((box) => [bold(box.name), box.url, dim(box.events === 1000 ? "1000, full" : String(box.events))])));
    }
    case "new": {
      const name = need(first, "new <name> [--provider stripe] [--secret whsec_…]");
      const known = PROVIDERS.find((provider) => provider === name.toLowerCase());
      if (values.provider && !PROVIDERS.includes(values.provider as Provider)) throw new Stop(`--provider is one of ${PROVIDERS.join(", ")}.`);
      const box = await createBox(mine(), name, (values.provider as Provider | undefined) ?? known ?? "any", values.secret);
      return values.json ? asJson(box) : console.log(`${bold(box.name)}  ${box.url}`);
    }
    case "list": {
      const box = await findBox(values.box);
      const { events } = await box.events(first);
      if (values.json) return asJson(events);
      if (events.length === 0) return console.log(first ? `No webhook contains "${first}".` : `Nothing has arrived yet at ${box.info.url}`);
      return console.log(
        table(
          events.map((event) => [
            dim(`#${event.n}`),
            dim(`${new Date(event.at).toLocaleDateString("en-CA")} ${clock(event.at)}`),
            bold(event.label || `${event.method} ${event.path || "/"}`),
            verdict(event.signature),
            event.lastSend === undefined ? dim("not sent") : status(event.lastSend),
          ]),
        ),
      );
    }
    case "show": {
      const event = await (await findBox(values.box)).event(numberOf(need(first, "show <number>")));
      const text = event.body === null ? null : new TextDecoder().decode(fromBase64(event.body));
      if (values.json) return asJson({ ...event, body: text });
      console.log(`${bold(event.label || event.method)}  ${dim(`#${event.n}`)}  ${verdict(event.signature)}\n`);
      console.log(`${event.method} ${event.path || "/"}${event.query ? `?${event.query}` : ""}`);
      for (const [name, value] of event.headers) console.log(`${dim(`${name}:`)} ${value}`);
      let pretty = text ?? dim(`${event.size} bytes, too large to show here`);
      try {
        pretty = JSON.stringify(JSON.parse(pretty), null, 2);
      } catch {
        // It is not JSON: shown as it came.
      }
      return console.log(`\n${pretty}`);
    }
    case "resend": {
      const usage = "resend <number> <port or address>";
      const box = await findBox(values.box);
      const n = numberOf(need(first, usage));
      const to = need(second, usage);
      // Your localhost only exists here, so those leave from this computer; the rest leave from your Hookbox.
      const local = box.temporary || !/^https?:\/\//.test(to) || /^https?:\/\/(localhost|127\.|10\.|192\.168\.|\[::1\])/.test(to);
      const send = local ? await resend(box, n, to) : await box.send(n, to);
      if (values.json) return asJson(send);
      console.log(`${status(send.status)}  ${dim(`${send.ms} ms`)}  ${send.target}${send.resigned ? dim("  new signature") : ""}\n${send.reply}`);
      if (send.status === 0 || send.status >= 400) process.exitCode = 1;
      return;
    }
    default:
      throw new Stop(`There is no "${command}" command. Run hookbox --help to see them.`);
  }
}

process.on("SIGINT", () => {
  console.log("");
  process.exit(0);
});

run(positionals[0], positionals.slice(1)).catch((error: unknown) => {
  console.error(error instanceof Stop ? red(error.message) : error);
  process.exit(1);
});
