// Builds everything into dist/:
//   cli.js, worker.js   what the npm package carries
//   public/             the panel, for anyone's installation
//   site/               the panel plus the landing and the guides, only for hookbox.nicodelatam.com
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

process.chdir(resolve(import.meta.dirname, ".."));
const { version } = JSON.parse(readFileSync("package.json", "utf8"));
const jsx = { jsx: "automatic", jsxImportSource: "preact" };
const write = (path, text) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
};
rmSync("dist", { recursive: true, force: true });

await build({
  entryPoints: { cli: "src/cli/index.ts" },
  outdir: "dist",
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  define: { VERSION: JSON.stringify(version) },
  banner: { js: "#!/usr/bin/env node" },
});
await build({
  entryPoints: { worker: "src/worker/index.ts" },
  outdir: "dist",
  bundle: true,
  format: "esm",
  target: "es2024",
  external: ["cloudflare:workers"],
  legalComments: "none",
});

/** Bundles for the browser and returns the public name of each entry. */
async function browser(entryPoints, outdir) {
  const { metafile } = await build({
    entryPoints,
    outdir: `${outdir}/assets`,
    bundle: true,
    splitting: true,
    format: "esm",
    minify: true,
    target: ["es2022", "safari17.5", "firefox129", "chrome123"],
    entryNames: "[name]-[hash]",
    chunkNames: "[name]-[hash]",
    assetNames: "[name]-[hash]",
    loader: { ".woff2": "file" },
    metafile: true,
    legalComments: "none",
    ...jsx,
  });
  const names = {};
  for (const [path, { entryPoint }] of Object.entries(metafile.outputs)) {
    const name = path.slice(outdir.length);
    if (entryPoint) names[entryPoint] = name;
    if (path.endsWith(".woff2")) names[name.match(/Delatam\w+/)[0]] = name;
  }
  return names;
}

const headers = (extra = "") => `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  X-Frame-Options: DENY
  Content-Security-Policy: default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'${extra}
/assets/*
  Cache-Control: public, max-age=31536000, immutable
`;
const shell = (names, mode) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Hookbox</title>
<meta name="robots" content="noindex">
<meta name="theme-color" content="#0a0a0a">
<meta name="hookbox-cli" content="npx @nicodelatam/hookbox">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="preload" href="${names.DelatamMono}" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${names["src/panel/all.css"]}">
<script type="module" src="${names["src/panel/main.tsx"]}"></script>
</head>
<body>
<svg class="inks" aria-hidden="true">${INKS}</svg>
<div id="app" data-mode="${mode}"></div>
</body>
</html>
`;
const INKS = [
  ["ink-1", 7],
  ["ink-2", 19],
  ["ink-3", 31],
]
  .map(
    ([id, seed]) =>
      `<filter id="${id}" x="-8%" y="-25%" width="116%" height="150%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="0.055 0.085" numOctaves="2" seed="${seed}" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="3.6" xChannelSelector="R" yChannelSelector="G"/></filter>`,
  )
  .join("");
const lost = (names) =>
  shell(names, "")
    .replace(/<script.*\n/, "")
    .replace('<div id="app" data-mode=""></div>', '<main class="waiting lost"><h1 class="title">404</h1><p><a class="link" href="/">Hookbox</a></p></main>');

const panel = ["src/panel/main.tsx", "src/panel/all.css"];
const names = await browser(panel, "dist/public");
write("dist/public/panel/index.html", shell(names, "panel"));
write("dist/public/404.html", lost(names));
write("dist/public/_headers", headers());
write("dist/public/robots.txt", "User-agent: *\nDisallow: /\n");
cpSync("site/public/favicon.svg", "dist/public/favicon.svg");
cpSync("src/ui/fonts/OFL.txt", "dist/public/assets/OFL.txt");

const own = await browser([...panel, "site/client.tsx", "site/all.css"], "dist/site");
write("dist/site/panel/index.html", shell(own, "panel"));
write("dist/site/try/index.html", shell(own, "try"));
write("dist/site/404.html", lost(own));
write("dist/site/_headers", headers("; script-src 'self' https://pulso.nicodelatam.com; connect-src 'self' https://pulso.nicodelatam.com"));
cpSync("site/public", "dist/site", { recursive: true });
cpSync("src/ui/fonts/OFL.txt", "dist/site/assets/OFL.txt");

// The pages are drawn with the same components as the panel.
const draft = ".tmp/pages.mjs";
await build({ entryPoints: ["site/pages.tsx"], outfile: draft, bundle: true, platform: "node", format: "esm", ...jsx });
const { pages } = await import(pathToFileURL(draft).href);
let changed = new Date().toISOString().slice(0, 10);
try {
  changed = execFileSync("git", ["log", "-1", "--format=%cs", "--", "site"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() || changed;
} catch {
  // Outside a repository: today.
}
const assets = { css: own["site/all.css"], js: own["site/client.tsx"], fonts: [own.DelatamCartel, own.DelatamMono, own.DelatamSansCond] };
for (const [path, text] of Object.entries(pages(assets, changed))) write(join("dist/site", path), text);

// The site also serves the package, so the CLI can be used without npm.
if (process.argv.includes("--pack")) {
  execFileSync("pnpm", ["pack", "--config.ignore-scripts=true", "--pack-destination", ".tmp"], { shell: true, stdio: "inherit" });
  cpSync(`.tmp/nicodelatam-hookbox-${version}.tgz`, "dist/site/cli.tgz");
}
if (!existsSync("dist/site/index.html")) throw new Error("The landing was not built");
console.log(`hookbox ${version} is in dist/`);
