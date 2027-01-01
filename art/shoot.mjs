// Photographs the cards for sharing and the icon into site/public. Needs Chrome and a build:  pnpm build && pnpm cards
import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

process.chdir(resolve(import.meta.dirname, ".."));
const chrome = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const page = readFileSync("dist/site/index.html", "utf8");
const hook = page.match(/<svg class="hook"[\s\S]*?<\/svg>/)[0];
const inks = page.match(/<svg class="inks"[\s\S]*?<\/svg>/)[0];
const styles = pathToFileURL(
  resolve(
    "dist/site/assets",
    readdirSync("dist/site/assets").find((name) => /^all-.*\.css$/.test(name) && readFileSync(`dist/site/assets/${name}`, "utf8").includes(".hook")),
  ),
).href;

const shoot = (html, width, height, out) => {
  mkdirSync(".tmp", { recursive: true });
  writeFileSync(".tmp/card.html", html);
  const result = spawnSync(
    chrome,
    [
      "--headless=new",
      "--allow-file-access-from-files",
      "--hide-scrollbars",
      "--force-device-scale-factor=1",
      `--window-size=${width},${height}`,
      "--virtual-time-budget=4000",
      `--screenshot=${resolve(out)}`,
      pathToFileURL(resolve(".tmp/card.html")).href,
    ],
    { encoding: "utf8" },
  );
  if (result.status) throw new Error(result.stderr);
  console.log(out);
};

const card = (first) => `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="${styles}">
<style>
  body { width: 1200px; height: 630px; overflow: hidden; }
  h1 { position: absolute; left: 60px; top: 130px; font-size: 158px; line-height: 1.1; }
  p { position: absolute; left: 64px; bottom: 52px; font: 500 30px/1 var(--cond); letter-spacing: .03em; }
  .hook { position: absolute; right: 24px; top: 0; width: 436px; margin: 0; }
  .slip { animation: none; }
</style>${inks}${hook}<h1 class="poster">${first}<br><mark>webhook</mark></h1><p>hookbox.nicodelatam.com</p>`;

shoot(card("Catch every"), 1200, 630, "site/public/card.png");
shoot(card("Atrapa cada"), 1200, 630, "site/public/card-es.png");
shoot(
  `<!doctype html><style>body{margin:0}svg{display:block;width:180px;height:180px}</style>${readFileSync("site/public/favicon.svg", "utf8")}`,
  180,
  180,
  "site/public/icon-180.png",
);
