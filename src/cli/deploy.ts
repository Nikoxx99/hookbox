import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { folder, load, Stop, save } from "./config.ts";
import { bold, dim, title } from "./print.ts";

const home = join(folder, "worker");
const file = join(home, "wrangler.json");

interface Options {
  domain?: string;
  name?: string;
  "workers-dev": boolean;
}

/** Runs wrangler with the same package manager that runs this. */
function wrangler(command: string, options: { input?: string; quiet?: boolean } = {}) {
  const agent = process.env.npm_config_user_agent ?? "";
  const runner =
    process.env.HOOKBOX_WRANGLER || (agent.startsWith("pnpm") ? "pnpm dlx wrangler@4" : agent.startsWith("bun") ? "bunx wrangler@4" : "npx --yes wrangler@4");
  const result = spawnSync(`${runner} ${command}`, {
    shell: true,
    encoding: "utf8",
    cwd: home,
    input: options.input,
    stdio: [options.input === undefined && !options.quiet ? "inherit" : "pipe", "pipe", options.quiet ? "pipe" : "inherit"],
    env: { ...process.env, WRANGLER_SEND_METRICS: "false", WRANGLER_HIDE_BANNER: "true", ...(options.quiet ? { CI: "1" } : {}) },
  });
  if (result.error) throw new Stop(`Wrangler could not be run: ${result.error.message}`);
  return { ok: result.status === 0, out: result.stdout ?? "", err: result.stderr ?? "" };
}

export function readDomain(text: string): string {
  const domain = text
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "");
  if (domain && !/^([a-z0-9-]+\.)+[a-z0-9-]{2,}$/.test(domain)) throw new Stop(`"${text}" is not a domain.`);
  return domain;
}

/** What gets published in the account: one worker, its panel and two kinds of Durable Object. */
export function workerConfig(name: string, domain: string, dist: string) {
  return {
    name,
    main: join(dist, "worker.js"),
    no_bundle: true,
    compatibility_date: "2026-12-01",
    workers_dev: !domain,
    preview_urls: false,
    routes: domain ? [{ pattern: domain, custom_domain: true }] : [],
    assets: {
      directory: join(dist, "public"),
      binding: "ASSETS",
      html_handling: "auto-trailing-slash",
      not_found_handling: "404-page",
      run_worker_first: ["/", "/in/*", "/t/*", "/api/*"],
    },
    durable_objects: {
      bindings: [
        { name: "BOXES", class_name: "Box" },
        { name: "DIRECTORY", class_name: "Directory" },
      ],
    },
    migrations: [{ tag: "v1", new_sqlite_classes: ["Box", "Directory"] }],
    ratelimits: [
      { name: "LOGINS", namespace_id: "4501", simple: { limit: 10, period: 60 } },
      { name: "TEMP", namespace_id: "4502", simple: { limit: 5, period: 60 } },
    ],
    observability: { enabled: true, logs: { enabled: true, invocation_logs: false } },
  };
}

export async function deploy(options: Options) {
  const dist = fileURLToPath(new URL(".", import.meta.url));
  if (!existsSync(join(dist, "worker.js"))) throw new Stop("The worker is missing. In a clone of the repository, run pnpm build first.");
  const before: ReturnType<typeof workerConfig> | null = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;

  let domain = before?.routes[0]?.pattern ?? "";
  if (options.domain !== undefined) domain = readDomain(options.domain);
  else if (options["workers-dev"]) domain = "";
  else if (!before && process.stdin.isTTY) {
    console.log(`\n${title()}\n`);
    const ask = createInterface({ input: process.stdin, output: process.stdout });
    domain = readDomain(
      await ask.question("Domain, such as hooks.example.com. It has to be on your Cloudflare account.\nLeave it empty to use a free workers.dev address: "),
    );
    ask.close();
  }
  const name = options.name ?? before?.name ?? "hookbox";
  if (!/^[a-z0-9][a-z0-9-]{0,49}$/.test(name)) throw new Stop("The name takes lowercase letters, numbers and dashes.");

  mkdirSync(home, { recursive: true });
  if (/not authenticated/i.test(wrangler("whoami", { quiet: true }).out)) {
    console.log(dim("\nCloudflare opens in your browser to give permission.\n"));
    if (!wrangler("login").ok) throw new Stop("Cloudflare did not authorize the session.");
  }
  writeFileSync(file, `${JSON.stringify(workerConfig(name, domain, dist), null, 2)}\n`);

  console.log(dim("\nPublishing the worker…\n"));
  const published = wrangler(`deploy -c wrangler.json`);
  if (!published.ok) throw new Stop(`${published.out}\nThe worker was not published.`);
  const url = domain ? `https://${domain}` : published.out.match(/https:\/\/[\w.-]+\.workers\.dev/)?.[0];
  if (!url) throw new Stop(`${published.out}\nWrangler did not say the address of the worker.`);

  const wanted = process.env.HOOKBOX_KEY;
  const hasKey = wrangler("secret list -c wrangler.json", { quiet: true }).out.includes("HOOKBOX_KEY");
  let key = wanted;
  if (!hasKey || wanted) {
    key = wanted || randomBytes(18).toString("base64url");
    if (!wrangler("secret put HOOKBOX_KEY -c wrangler.json", { input: key, quiet: true }).ok)
      throw new Stop("The key was not saved. Run hookbox deploy again.");
    save({ url, key });
    await ready(url);
  }

  console.log(`\n${title()}\n\n  ${dim("panel")}  ${bold(`${url}/panel/`)}`);
  if (!hasKey && !wanted) console.log(`  ${dim("key")}    ${bold(key as string)}\n\n  Keep the key: it is not shown again. This computer already knows it.`);
  else if (load().url !== url) console.log(`\n  It was already installed. To use it from here: hookbox login ${url}`);
  console.log(`\n  ${dim("next")}   hookbox forward 3000\n`);
}

/** A new address takes a while to answer. */
async function ready(url: string) {
  for (let i = 0; i < 40; i++) {
    const answer = await fetch(`${url}/api/health`)
      .then(
        (response) => response.json() as Promise<{ ready?: boolean }>,
        () => null,
      )
      .catch(() => null);
    if (answer?.ready) return;
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
  console.log(dim("\nThe address does not answer yet. Cloudflare can take a few minutes with a new domain."));
}
