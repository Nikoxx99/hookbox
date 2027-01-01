import type { Lang } from "../src/panel/words.ts";

export const ORIGIN = "https://hookbox.nicodelatam.com";
export const REPO = "https://github.com/Nikoxx99/hookbox";
export const MAIL = "hola@nicodelatam.com";
export const CLI = "npx @nicodelatam/hookbox";

const en = {
  title: "Hookbox: self-hosted webhook tester and inbox",
  description:
    "Open source webhook inbox on your own Cloudflare account. Inspect every webhook, verify Stripe, GitHub, Shopify and WhatsApp signatures, resend it and forward it to localhost.",
  card: "A red hook holding two paper slips, webhooks from Stripe and Shopify, next to the words Catch every webhook",
  try: "Try it now",
  install: "install",
  panel: "panel",
  copy: "copy",
  copied: "copied",
  demo: "Sample inbox",
  sample: "sample data. open one and resend it.",
  signedTitle: "Signed or forged",
  signed: "Anyone who finds the address of a webhook can write to it. Save the signing secret once and every one arrives with its verdict.",
  service: "service",
  header: "header",
  check: "what is checked",
  checks: {
    stripe: "HMAC SHA-256 of the time and the body, five minutes at most",
    hex: "HMAC SHA-256 of the body, in hexadecimal",
    base64: "HMAC SHA-256 of the body, in Base64",
  },
  againTitle: "Fix it and send it again",
  again: "Same headers, same body, byte for byte. Stripe rejects signatures older than five minutes, so a late one leaves with a new signature.",
  localTitle: "Straight to your localhost",
  local: "No tunnel and no open ports. Each webhook reaches your terminal as it arrives, and --missed brings the ones that came while your laptop was closed.",
  missed: "with what arrived overnight",
  ownTitle: "Yours in one command",
  own: "Sign in to Cloudflare, choose a domain and keep the key. There is no database to create and no server to look after.",
  facts: [
    ["Cost", "Cloudflare's free plan, with 100,000 requests a day"],
    ["Keeps", "the last 1,000 webhooks of each box, up to 10 MB each"],
    ["Data", "only in your account"],
    ["License", "MIT"],
  ],
  docs: "Guide and API on GitHub",
  team: "Hosting or support for your team:",
  guides: "Guides",
  footer: "Made by",
  notFound: "There is nothing at this address",
  home: "Go to the start",
};

const es: typeof en = {
  title: "Hookbox: recibe, prueba y reenvía webhooks",
  description:
    "Bandeja de webhooks de código abierto en tu propia cuenta de Cloudflare. Mira cada webhook, verifica la firma de Stripe, GitHub, Shopify y WhatsApp, reenvíalo y recíbelo en localhost.",
  card: "Un anzuelo rojo con dos papeles que son webhooks de Stripe y Shopify, junto a las palabras Atrapa cada webhook",
  try: "Pruébalo ya",
  install: "instalar",
  panel: "panel",
  copy: "copiar",
  copied: "copiado",
  demo: "Bandeja de ejemplo",
  sample: "datos de ejemplo. abre uno y reenvíalo.",
  signedTitle: "Firmado o falso",
  signed: "Cualquiera que encuentre la dirección de un webhook puede escribirle. Guarda el secreto de firma una vez y cada uno llega con su veredicto.",
  service: "servicio",
  header: "cabecera",
  check: "qué se revisa",
  checks: {
    stripe: "HMAC SHA-256 de la hora y el cuerpo, cinco minutos como máximo",
    hex: "HMAC SHA-256 del cuerpo, en hexadecimal",
    base64: "HMAC SHA-256 del cuerpo, en Base64",
  },
  againTitle: "Corrige y vuelve a enviarlo",
  again: "Las mismas cabeceras y el mismo cuerpo, byte por byte. Stripe rechaza las firmas de más de cinco minutos, así que uno tardío sale con firma nueva.",
  localTitle: "Directo a tu localhost",
  local: "Sin túnel y sin abrir puertos. Cada webhook llega a tu terminal en el momento, y --missed trae los que entraron mientras tenías el portátil cerrado.",
  missed: "con lo que llegó en la noche",
  ownTitle: "Tuyo con un comando",
  own: "Entra a Cloudflare, elige un dominio y guarda la clave. No hay base de datos que crear ni servidor que cuidar.",
  facts: [
    ["Costo", "el plan gratis de Cloudflare, con 100.000 peticiones al día"],
    ["Guarda", "los últimos 1.000 webhooks de cada buzón, de hasta 10 MB cada uno"],
    ["Datos", "solo en tu cuenta"],
    ["Licencia", "MIT"],
  ],
  docs: "Guía y API en GitHub",
  team: "Alojamiento o soporte para tu equipo:",
  guides: "Guías",
  footer: "Hecho por",
  notFound: "No hay nada en esta dirección",
  home: "Ir al inicio",
};

export const SITE: Record<Lang, typeof en> = { en, es };
