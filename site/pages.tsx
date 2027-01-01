import type { ComponentChildren, VNode } from "preact";
import { render } from "preact-render-to-string";
import type { Lang } from "../src/panel/words.ts";
import { Copy, Icon, Inks, Mark } from "../src/ui/bits.tsx";
import { GUIDES, type Guide, guidePath } from "./guides.ts";
import { Landing } from "./landing.tsx";
import { CLI, MAIL, ORIGIN, REPO, SITE } from "./words.ts";

/** Names of the built files, with their hash. */
export interface Assets {
  css: string;
  js: string;
  fonts: string[];
}

interface PageProps {
  lang: Lang;
  title: string;
  description: string;
  /** Path of this page in each language. */
  paths: Record<Lang, string>;
  assets: Assets;
  data: unknown[];
  article?: boolean;
  children: ComponentChildren;
}

const PULSO = "https://pulso.nicodelatam.com/p.js";
const author = { "@type": "Organization", name: "Ni.CO", url: "https://nicodelatam.com", email: MAIL };

function Page({ lang, title, description, paths, assets, data, article, children }: PageProps) {
  const words = SITE[lang];
  const url = ORIGIN + paths[lang];
  const card = `${ORIGIN}/card${lang === "es" ? "-es" : ""}.png`;
  return (
    <html lang={lang}>
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{title}</title>
        <meta name="description" content={description} />
        <meta name="theme-color" content="#0a0a0a" />
        <link rel="canonical" href={url} />
        <link rel="alternate" hreflang="en" href={ORIGIN + paths.en} />
        <link rel="alternate" hreflang="es" href={ORIGIN + paths.es} />
        <link rel="alternate" hreflang="x-default" href={ORIGIN + paths.en} />
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        <link rel="apple-touch-icon" href="/icon-180.png" />
        {assets.fonts.map((font) => (
          <link key={font} rel="preload" href={font} as="font" type="font/woff2" crossorigin="" />
        ))}
        <link rel="stylesheet" href={assets.css} />
        <meta property="og:type" content={article ? "article" : "website"} />
        <meta property="og:site_name" content="Hookbox" />
        <meta property="og:locale" content={lang === "es" ? "es_CO" : "en_US"} />
        <meta property="og:title" content={title} />
        <meta property="og:description" content={description} />
        <meta property="og:url" content={url} />
        <meta property="og:image" content={card} />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta property="og:image:alt" content={words.card} />
        <meta name="twitter:card" content="summary_large_image" />
        {data.map((item, index) => (
          <script key={String(index)} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(item).replaceAll("<", "\\u003c") }} />
        ))}
        <script type="module" src={assets.js} />
        <script defer src={PULSO} />
      </head>
      <body class="site">
        <Inks />
        <header class="top">
          <a class="brand" href={lang === "es" ? "/es/" : "/"}>
            <Mark />
            Hookbox
          </a>
          <nav class="corner">
            <a class="quiet" href={REPO}>
              GitHub
            </a>
            <div class="langs">
              <a href={paths.en} hreflang="en" aria-label="English" aria-current={lang === "en" ? "page" : undefined}>
                EN
              </a>
              <a href={paths.es} hreflang="es" aria-label="Español" aria-current={lang === "es" ? "page" : undefined}>
                ES
              </a>
            </div>
          </nav>
        </header>
        {children}
        <footer>
          <span>
            {words.footer}{" "}
            <a class="link" href={lang === "es" ? "https://nicodelatam.com" : "https://nicodelatam.com/en/"}>
              Ni.CO
            </a>
          </span>
          <a class="link" href={`mailto:${MAIL}`}>
            {MAIL}
          </a>
          <a class="link" href={REPO}>
            GitHub
          </a>
          <a class="link" href="/panel/">
            {words.panel}
          </a>
        </footer>
      </body>
    </html>
  );
}

function GuidePage({ guide, lang }: { guide: Guide; lang: Lang }) {
  const words = SITE[lang];
  const article = guide[lang];
  return (
    <main class="guide">
      <h1 class="poster">{article.heading}</h1>
      <p class="intro">{article.intro}</p>
      <dl class="guide-facts">
        {article.facts.map(([name, value]) => (
          <div key={name}>
            <dt class="soft">{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {article.sections.map((section) => (
        <section key={section.title}>
          <h2>{section.title}</h2>
          {section.text?.map((text) => (
            <p key={text}>{text}</p>
          ))}
          {section.steps && (
            <ol>
              {section.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          )}
          {section.command && <Copy text={section.command} label={words.copy} done={words.copied} />}
          {section.code && (
            <figure class="listing">
              <pre>
                <code>{section.code}</code>
              </pre>
              <button type="button" class="button bare" data-copy={section.code} data-done={words.copied}>
                <Icon name="copy" />
                <span>{words.copy}</span>
              </button>
            </figure>
          )}
        </section>
      ))}
      <div class="start">
        <a class="button stamp" href={lang === "es" ? "/try/?lang=es" : "/try/"}>
          {words.try}
          <Icon name="arrow" />
        </a>
        <a class="button bare" href={lang === "es" ? "/es/#install" : "/#install"}>
          {words.install}
        </a>
      </div>
      <nav class="more" aria-label={words.guides}>
        <h2>{words.guides}</h2>
        <ul class="guides">
          {GUIDES.filter((other) => other !== guide).map((other) => (
            <li key={other.id}>
              <a href={guidePath(other, lang)}>
                <span>{other[lang].name}</span>
                <Icon name="arrow" />
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </main>
  );
}

const html = (page: VNode) => `<!doctype html>\n${render(page)}\n`;

/** Every file of the public site that is written by hand nowhere else: path and content. */
export function pages(assets: Assets, changed: string): Record<string, string> {
  const files: Record<string, string> = {};
  const home: Record<Lang, string> = { en: "/", es: "/es/" };
  const urls: Record<Lang, string>[] = [home];

  for (const lang of ["en", "es"] as const) {
    const words = SITE[lang];
    const software = {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: "Hookbox",
      url: ORIGIN + home[lang],
      description: words.description,
      applicationCategory: "DeveloperApplication",
      operatingSystem: "Cloudflare Workers, Windows, macOS, Linux",
      inLanguage: lang,
      image: `${ORIGIN}/card${lang === "es" ? "-es" : ""}.png`,
      license: "https://opensource.org/licenses/MIT",
      isAccessibleForFree: true,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      sameAs: [REPO],
      author,
    };
    files[`${home[lang].slice(1)}index.html`] = html(
      <Page lang={lang} title={words.title} description={words.description} paths={home} assets={assets} data={[software]}>
        <Landing lang={lang} />
      </Page>,
    );
  }

  for (const guide of GUIDES) {
    const paths = { en: guidePath(guide, "en"), es: guidePath(guide, "es") };
    urls.push(paths);
    for (const lang of ["en", "es"] as const) {
      const article = guide[lang];
      const data = [
        {
          "@context": "https://schema.org",
          "@type": "TechArticle",
          headline: article.heading,
          description: article.description,
          url: ORIGIN + paths[lang],
          inLanguage: lang,
          image: `${ORIGIN}/card${lang === "es" ? "-es" : ""}.png`,
          dateModified: changed,
          citation: guide.source,
          author,
          publisher: author,
        },
        {
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Hookbox", item: ORIGIN + home[lang] },
            { "@type": "ListItem", position: 2, name: article.name, item: ORIGIN + paths[lang] },
          ],
        },
      ];
      files[`${paths[lang].slice(1)}index.html`] = html(
        <Page lang={lang} title={article.title} description={article.description} paths={paths} assets={assets} data={data} article>
          <GuidePage guide={guide} lang={lang} />
        </Page>,
      );
    }
  }

  files["sitemap.xml"] = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls
  .flatMap((paths) =>
    (["en", "es"] as const).map(
      (lang) => `  <url>
    <loc>${ORIGIN}${paths[lang]}</loc>
    <lastmod>${changed}</lastmod>
    <xhtml:link rel="alternate" hreflang="en" href="${ORIGIN}${paths.en}"/>
    <xhtml:link rel="alternate" hreflang="es" href="${ORIGIN}${paths.es}"/>
    <xhtml:link rel="alternate" hreflang="x-default" href="${ORIGIN}${paths.en}"/>
  </url>`,
    ),
  )
  .join("\n")}
</urlset>
`;
  files["robots.txt"] = `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /in/\nDisallow: /t/\n\nSitemap: ${ORIGIN}/sitemap.xml\n`;
  files["llms.txt"] = `# Hookbox

> Open source, self-hosted webhook inbox. It runs on one Cloudflare Worker with Durable Objects in your own account, with no database to create. Each box has a fixed address that stores every webhook; the panel shows headers and body, verifies Stripe, GitHub, Shopify and Meta (WhatsApp) signatures and resends. A CLI delivers them live to localhost. MIT license.

- Try it: \`${CLI} forward 3000\` borrows a temporary address for 24 hours and forwards to http://localhost:3000.
- Install: \`${CLI} deploy\` publishes the worker in your Cloudflare account and prints the key.
- Commands: forward, deploy, login, boxes, new, list, show, resend. All the reading ones accept \`--json\`.
- API: \`GET /api/boxes\`, \`GET /api/boxes/{id}/events\`, \`POST /api/boxes/{id}/events/{n}/send\`, with \`Authorization: Bearer <key>\`.
- Late Stripe webhooks are signed again before resending, because Stripe's libraries reject signatures older than five minutes.
- Limits: the last 1,000 webhooks of each box, bodies up to 10 MB.

## Guides

${GUIDES.map((guide) => `- [${guide.en.name}](${ORIGIN}${guidePath(guide, "en")})`).join("\n")}

## Links

- [Source and documentation](${REPO})
- [Español](${ORIGIN}/es/)
- [Ni.CO](https://nicodelatam.com): ${MAIL}
`;
  return files;
}
