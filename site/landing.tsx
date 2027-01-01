import { type Lang, LangContext } from "../src/panel/words.ts";
import { Sends } from "../src/panel/workbench.tsx";
import { Copy, Icon } from "../src/ui/bits.tsx";
import { Demo, RESENT } from "./demo.tsx";
import { GUIDES, guidePath } from "./guides.ts";
import { Hook } from "./hook.tsx";
import { CLI, MAIL, REPO, SITE } from "./words.ts";

function Lead({ lang }: { lang: Lang }) {
  if (lang === "es") {
    return (
      <p class="lead">
        Una bandeja de webhooks en <span class="stamp">tu propio Cloudflare</span>. Léelos completos, mira <span class="stamp">quién los envió</span> y{" "}
        <span class="stamp">reenvíalos</span> cuando quieras.
      </p>
    );
  }
  return (
    <p class="lead">
      A webhook inbox on <span class="stamp">your own Cloudflare</span>. Read them whole, see <span class="stamp">who sent them</span> and{" "}
      <span class="stamp">send them again</span> whenever you want.
    </p>
  );
}

function Terminal({ lang }: { lang: Lang }) {
  const lines: [string, string, string, string, string][] = [
    ["09:00:02", "#39", "invoice.paid", "200", "18 ms"],
    ["09:00:02", "#40", "checkout.session.completed", "200", "31 ms"],
    ["09:14:40", "#41", "customer.subscription.updated", "500", "12 ms"],
    ["09:15:26", "#41", "customer.subscription.updated", "200", "22 ms"],
  ];
  return (
    <figure class="terminal">
      <pre>
        <span class="soft">$ </span>hookbox forward 3000 --missed
        <span class="soft wide"> # {SITE[lang].missed}</span>
        {"\n\n"}
        {lines.map(([time, number, name, code, ms]) => (
          <span key={time + number + code}>
            <span class="soft wide">{`${time}  `}</span>
            <span class="soft">{`${number}  `}</span>
            {name.padEnd(31)}
            <span class="good wide">{"✓  "}</span>
            <b class={code === "200" ? "good" : "bad"}>{code}</b>
            <span class="soft wide">{`  ${ms}`}</span>
            {"\n"}
          </span>
        ))}
      </pre>
    </figure>
  );
}

export function Landing({ lang }: { lang: Lang }) {
  const words = SITE[lang];
  const services = [
    ["Stripe", "Stripe-Signature", words.checks.stripe],
    ["GitHub", "X-Hub-Signature-256", words.checks.hex],
    ["Meta, WhatsApp", "X-Hub-Signature-256", words.checks.hex],
    ["Shopify", "X-Shopify-Hmac-Sha256", words.checks.base64],
  ] as const;
  return (
    <LangContext.Provider value={lang}>
      <main class="landing">
        <section class="hero">
          <div class="hero-text">
            <h1 class="poster">
              {lang === "es" ? "Atrapa cada " : "Catch every "}
              <mark>webhook</mark>
            </h1>
            <Lead lang={lang} />
            <div class="start">
              <a class="button stamp" href={lang === "es" ? "/try/?lang=es" : "/try/"}>
                {words.try}
                <Icon name="arrow" />
              </a>
              <a class="button bare" href="#install">
                {words.install}
              </a>
            </div>
            <Copy text={`${CLI} forward 3000`} label={words.copy} done={words.copied} />
          </div>
          <Hook />
        </section>

        <section class="sample" aria-label={words.demo}>
          <div id="demo">
            <Demo lang={lang} />
          </div>
          <p class="soft note">{words.sample}</p>
        </section>

        <section class="pair">
          <div>
            <h2>{words.signedTitle}</h2>
            <p>{words.signed}</p>
          </div>
          <table>
            <thead>
              <tr>
                <th>{words.service}</th>
                <th>{words.header}</th>
                <th>{words.check}</th>
              </tr>
            </thead>
            <tbody>
              {services.map(([name, header, check]) => (
                <tr key={name}>
                  <th scope="row">{name}</th>
                  <td>{header}</td>
                  <td class="soft">{check}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section class="pair">
          <div>
            <h2>{words.againTitle}</h2>
            <p>{words.again}</p>
          </div>
          <div class="resent">
            <Sends sends={RESENT} zone="UTC" />
          </div>
        </section>

        <section class="pair">
          <div>
            <h2>{words.localTitle}</h2>
            <p>{words.local.split(/(--missed)/).map((part) => (part === "--missed" ? <b key={part}>{part}</b> : part))}</p>
          </div>
          <Terminal lang={lang} />
        </section>

        <section class="pair" id="install">
          <div>
            <h2>{words.ownTitle}</h2>
            <p>{words.own}</p>
          </div>
          <div class="own">
            <Copy text={`${CLI} deploy`} label={words.copy} done={words.copied} />
            <dl>
              {words.facts.map(([name, value]) => (
                <div key={name}>
                  <dt class="soft">{name}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            <p>
              <a class="link" href={lang === "es" ? `${REPO}/blob/main/README.es.md` : `${REPO}#readme`}>
                {words.docs}
              </a>
            </p>
            <p class="soft">
              {words.team}{" "}
              <a class="link" href={`mailto:${MAIL}`}>
                {MAIL}
              </a>
            </p>
          </div>
        </section>

        <section class="pair">
          <div>
            <h2>{words.guides}</h2>
          </div>
          <ul class="guides">
            {GUIDES.map((guide) => (
              <li key={guide.id}>
                <a href={guidePath(guide, lang)}>
                  <span>{guide[lang].name}</span>
                  <Icon name="arrow" />
                </a>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </LangContext.Provider>
  );
}
