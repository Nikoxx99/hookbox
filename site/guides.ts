import type { Lang } from "../src/panel/words.ts";
import { CLI } from "./words.ts";

export interface Section {
  title: string;
  text?: string[];
  steps?: string[];
  code?: string;
  /** Commands get a button to copy them. */
  command?: string;
}

interface Article {
  slug: string;
  name: string;
  title: string;
  description: string;
  heading: string;
  intro: string;
  facts: [string, string][];
  sections: Section[];
}

export interface Guide {
  id: string;
  source: string;
  en: Article;
  es: Article;
}

export const guidePath = (guide: Guide, lang: Lang) => (lang === "es" ? `/es/guias/${guide.es.slug}/` : `/guides/${guide.en.slug}/`);

const STRIPE_CODE = `import Stripe from "stripe";
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

export async function POST(request) {
  const body = await request.text(); // the raw text, not request.json()
  const signature = request.headers.get("stripe-signature");
  let event;
  try {
    event = stripe.webhooks.constructEvent(body, signature, process.env.STRIPE_WEBHOOK_SECRET);
  } catch {
    return new Response("Invalid signature", { status: 400 });
  }
  if (event.type === "checkout.session.completed") {
    // deliver what was bought
  }
  return Response.json({ received: true });
}`;

const GITHUB_CODE = `import { createHmac, timingSafeEqual } from "node:crypto";

export async function POST(request) {
  const body = await request.text();
  const expected = "sha256=" + createHmac("sha256", process.env.GITHUB_WEBHOOK_SECRET).update(body).digest("hex");
  const received = request.headers.get("x-hub-signature-256") ?? "";
  if (received.length !== expected.length || !timingSafeEqual(Buffer.from(received), Buffer.from(expected))) {
    return new Response("Invalid signature", { status: 401 });
  }
  const event = request.headers.get("x-github-event"); // push, pull_request, issues…
  const payload = JSON.parse(body);
  return new Response("ok");
}`;

const SHOPIFY_CODE = `import { createHmac, timingSafeEqual } from "node:crypto";

export async function POST(request) {
  const body = Buffer.from(await request.arrayBuffer()); // the raw bytes
  const expected = createHmac("sha256", process.env.SHOPIFY_CLIENT_SECRET).update(body).digest();
  const received = Buffer.from(request.headers.get("x-shopify-hmac-sha256") ?? "", "base64");
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
    return new Response("Invalid signature", { status: 401 });
  }
  const topic = request.headers.get("x-shopify-topic"); // orders/create
  // queue the work and answer: Shopify waits five seconds
  return new Response("ok");
}`;

const META_CODE = `import { createHmac, timingSafeEqual } from "node:crypto";

// Meta calls this once, when you save the address
export async function GET(request) {
  const query = new URL(request.url).searchParams;
  const known = query.get("hub.verify_token") === process.env.META_VERIFY_TOKEN;
  return known ? new Response(query.get("hub.challenge")) : new Response(null, { status: 403 });
}

export async function POST(request) {
  const body = await request.text();
  const expected = "sha256=" + createHmac("sha256", process.env.META_APP_SECRET).update(body).digest("hex");
  const received = request.headers.get("x-hub-signature-256") ?? "";
  if (received.length !== expected.length || !timingSafeEqual(Buffer.from(received), Buffer.from(expected))) {
    return new Response(null, { status: 401 });
  }
  const change = JSON.parse(body).entry?.[0]?.changes?.[0]?.value;
  const message = change?.messages?.[0]; // empty when it is a delivery status
  return new Response("ok");
}`;

const forward = `${CLI} forward 3000/api/webhooks`;

export const GUIDES: Guide[] = [
  {
    id: "stripe",
    source: "https://docs.stripe.com/webhooks",
    en: {
      slug: "stripe-webhook-localhost",
      name: "Stripe webhooks on localhost",
      title: "How to test Stripe webhooks on localhost | Hookbox",
      description:
        "Receive Stripe webhooks on your local server without a tunnel, verify the Stripe-Signature header and replay an old event without the timestamp error.",
      heading: "Test Stripe webhooks on localhost",
      intro:
        "Stripe needs a public address and your server lives on port 3000. This puts an inbox in between: Stripe writes to it, and your terminal brings each event to your code.",
      facts: [
        ["Header", "Stripe-Signature"],
        ["Signature", "HMAC SHA-256 of the time, a dot and the raw body"],
        ["Tolerance", "5 minutes in Stripe's libraries"],
        ["Retries", "up to 3 days in live mode"],
      ],
      sections: [
        { title: "Get an address", text: ["Run this with the path of your endpoint. It prints an address that starts receiving at once."], command: forward },
        {
          title: "Register it in Stripe",
          steps: [
            "In the Stripe Dashboard, with test mode or a sandbox active, open Webhooks and add a destination.",
            "Paste the address and choose the events, such as checkout.session.completed.",
            "Copy the signing secret, which starts with whsec_, and save it in two places: the variable your code reads and the settings of the inbox.",
          ],
        },
        {
          title: "Verify the signature in your code",
          text: ["The signature covers the exact text that Stripe sent. If a framework parses the body first, the check fails even with the right secret."],
          code: STRIPE_CODE,
        },
        {
          title: "Replay an event from yesterday",
          text: [
            "Save a webhook with curl, send it again tomorrow and Stripe's library answers that the timestamp is outside the tolerance zone. It is a protection against replays, and it also gets in the way when you are fixing a bug.",
            "With the secret saved, Hookbox signs the event again with the current time before resending it, so your code runs the same check it runs in production.",
          ],
        },
        {
          title: "When to use the Stripe CLI",
          text: [
            "If you only work with Stripe and nobody else needs to see the events, stripe listen does the job. Hookbox is for when the address must not change, the events have to wait for you, or GitHub, Shopify and WhatsApp write to you too.",
          ],
        },
      ],
    },
    es: {
      slug: "webhook-stripe-localhost",
      name: "Webhooks de Stripe en localhost",
      title: "Cómo probar webhooks de Stripe en localhost | Hookbox",
      description:
        "Recibe los webhooks de Stripe en tu servidor local sin túnel, verifica la cabecera Stripe-Signature y repite un evento viejo sin el error de la hora.",
      heading: "Prueba webhooks de Stripe en localhost",
      intro:
        "Stripe necesita una dirección pública y tu servidor vive en el puerto 3000. Esto pone una bandeja en medio: Stripe le escribe y tu terminal le lleva cada evento a tu código.",
      facts: [
        ["Cabecera", "Stripe-Signature"],
        ["Firma", "HMAC SHA-256 de la hora, un punto y el cuerpo sin procesar"],
        ["Tolerancia", "5 minutos en las librerías de Stripe"],
        ["Reintentos", "hasta 3 días en modo real"],
      ],
      sections: [
        {
          title: "Consigue una dirección",
          text: ["Corre esto con la ruta de tu endpoint. Muestra una dirección que empieza a recibir de inmediato."],
          command: forward,
        },
        {
          title: "Regístrala en Stripe",
          steps: [
            "En el Dashboard de Stripe, con el modo de prueba o un sandbox activo, abre Webhooks y agrega un destino.",
            "Pega la dirección y elige los eventos, como checkout.session.completed.",
            "Copia el secreto de firma, que empieza por whsec_, y guárdalo en dos lugares: la variable que lee tu código y los ajustes de la bandeja.",
          ],
        },
        {
          title: "Verifica la firma en tu código",
          text: [
            "La firma cubre el texto exacto que envió Stripe. Si un framework interpreta el cuerpo antes, la revisión falla aunque el secreto sea el correcto.",
          ],
          code: STRIPE_CODE,
        },
        {
          title: "Repite un evento de ayer",
          text: [
            "Guarda un webhook con curl, envíalo de nuevo mañana y la librería de Stripe responde que la hora está fuera de la tolerancia. Es una protección contra repeticiones, y también estorba cuando corriges un error.",
            "Con el secreto guardado, Hookbox vuelve a firmar el evento con la hora actual antes de reenviarlo, y tu código hace la misma revisión que hace en producción.",
          ],
        },
        {
          title: "Cuándo usar el CLI de Stripe",
          text: [
            "Si solo trabajas con Stripe y nadie más necesita ver los eventos, stripe listen alcanza. Hookbox sirve cuando la dirección no debe cambiar, los eventos tienen que esperarte o también te escriben GitHub, Shopify y WhatsApp.",
          ],
        },
      ],
    },
  },
  {
    id: "github",
    source: "https://docs.github.com/en/webhooks/using-webhooks/validating-webhook-deliveries",
    en: {
      slug: "github-webhook-localhost",
      name: "GitHub webhooks on localhost",
      title: "How to test GitHub webhooks on localhost | Hookbox",
      description:
        "Forward GitHub webhooks to your local server, validate X-Hub-Signature-256 and redeliver the ones that failed, which GitHub does not retry.",
      heading: "Test GitHub webhooks on localhost",
      intro:
        "GitHub sends each webhook once. If your server was off or took too long, that delivery failed and nobody tries again on its own, so it helps to have something that is always on.",
      facts: [
        ["Header", "X-Hub-Signature-256"],
        ["Signature", "sha256= and the HMAC SHA-256 of the body, in hexadecimal"],
        ["Time to answer", "10 seconds"],
        ["Retries", "none on their own"],
      ],
      sections: [
        { title: "Get an address", text: ["Run this with the path of your endpoint. It prints an address that starts receiving at once."], command: forward },
        {
          title: "Register it in GitHub",
          steps: [
            "In your repository or organization, open Settings, Webhooks, Add webhook.",
            "Paste the address and choose application/json as the content type.",
            "Write a long random text as the secret and save the same one in your code and in the settings of the inbox.",
            "Choose the events. On saving, GitHub sends a ping and you see it arrive.",
          ],
        },
        {
          title: "Validate the signature in your code",
          text: [
            "Compare with timingSafeEqual and not with ===, which takes longer the more characters match. The old X-Hub-Signature header uses SHA-1 and is only kept for compatibility.",
          ],
          code: GITHUB_CODE,
        },
        {
          title: "Recover what was lost",
          text: ["The inbox answers GitHub at once and keeps the webhook. When you come back, --missed delivers what never reached your code, in order."],
          command: `${forward} --missed`,
        },
      ],
    },
    es: {
      slug: "webhook-github-localhost",
      name: "Webhooks de GitHub en localhost",
      title: "Cómo probar webhooks de GitHub en localhost | Hookbox",
      description: "Recibe webhooks de GitHub en tu servidor local, valida X-Hub-Signature-256 y recupera los que fallaron, que GitHub no reintenta.",
      heading: "Prueba webhooks de GitHub en localhost",
      intro:
        "GitHub envía cada webhook una sola vez. Si tu servidor estaba apagado o tardó demasiado, esa entrega falló y nadie vuelve a intentarlo por su cuenta. Por eso conviene tener algo que siempre esté encendido.",
      facts: [
        ["Cabecera", "X-Hub-Signature-256"],
        ["Firma", "sha256= y el HMAC SHA-256 del cuerpo, en hexadecimal"],
        ["Tiempo para responder", "10 segundos"],
        ["Reintentos", "ninguno automático"],
      ],
      sections: [
        {
          title: "Consigue una dirección",
          text: ["Corre esto con la ruta de tu endpoint. Muestra una dirección que empieza a recibir de inmediato."],
          command: forward,
        },
        {
          title: "Regístrala en GitHub",
          steps: [
            "En tu repositorio u organización, abre Settings, Webhooks, Add webhook.",
            "Pega la dirección y elige application/json como tipo de contenido.",
            "Escribe un texto largo al azar como secreto y guarda el mismo en tu código y en los ajustes de la bandeja.",
            "Elige los eventos. Al guardar, GitHub envía un ping y lo ves llegar.",
          ],
        },
        {
          title: "Valida la firma en tu código",
          text: [
            "Compara con timingSafeEqual y no con ===, que tarda más cuantos más caracteres coinciden. La cabecera antigua X-Hub-Signature usa SHA-1 y solo se conserva por compatibilidad.",
          ],
          code: GITHUB_CODE,
        },
        {
          title: "Recupera lo que se perdió",
          text: [
            "La bandeja le responde a GitHub en el momento y guarda el webhook. Cuando vuelves, --missed entrega en orden lo que nunca llegó a tu código.",
          ],
          command: `${forward} --missed`,
        },
      ],
    },
  },
  {
    id: "shopify",
    source: "https://shopify.dev/docs/apps/build/webhooks",
    en: {
      slug: "shopify-webhook-localhost",
      name: "Shopify webhooks on localhost",
      title: "How to test Shopify webhooks on localhost | Hookbox",
      description:
        "Receive Shopify webhooks on your local server, verify X-Shopify-Hmac-Sha256 and keep your subscription from being removed after eight failures.",
      heading: "Test Shopify webhooks on localhost",
      intro:
        "Shopify waits five seconds for an answer. After eight failures in a row it deletes the subscriptions created through the Admin API, so an endpoint that is off half the day ends up without webhooks.",
      facts: [
        ["Header", "X-Shopify-Hmac-Sha256"],
        ["Signature", "HMAC SHA-256 of the raw body, in Base64"],
        ["Time to answer", "5 seconds"],
        ["Retries", "8 in the next 4 hours"],
      ],
      sections: [
        {
          title: "Get an address",
          text: ["Run this with the path of your endpoint. It prints an address that answers Shopify even when your computer is off."],
          command: forward,
        },
        {
          title: "Register it in Shopify",
          steps: [
            "For a store, open Settings, Notifications, Webhooks and create one with the address and the JSON format.",
            "For an app, use the address as the uri of the subscription in shopify.app.toml or in the Admin API.",
            "Save the secret in the settings of the inbox: the one shown on that same page for a store, or the client secret for an app.",
          ],
        },
        {
          title: "Verify the signature in your code",
          text: [
            "Shopify signs in Base64, not in hexadecimal like GitHub. It is the most common reason for a check that never matches, followed by a body that was already parsed.",
          ],
          code: SHOPIFY_CODE,
        },
        {
          title: "Test with the same order twice",
          text: [
            "Retries arrive with the same X-Shopify-Webhook-Id. Resend an order from the inbox a couple of times: if your code creates it twice, save that identifier and ignore the ones you already have.",
          ],
        },
      ],
    },
    es: {
      slug: "webhook-shopify-localhost",
      name: "Webhooks de Shopify en localhost",
      title: "Cómo probar webhooks de Shopify en localhost | Hookbox",
      description: "Recibe webhooks de Shopify en tu servidor local, verifica X-Shopify-Hmac-Sha256 y evita que borren tu suscripción después de ocho fallos.",
      heading: "Prueba webhooks de Shopify en localhost",
      intro:
        "Shopify espera la respuesta cinco segundos. Después de ocho fallos seguidos borra las suscripciones creadas con la Admin API, así que un endpoint apagado medio día termina sin webhooks.",
      facts: [
        ["Cabecera", "X-Shopify-Hmac-Sha256"],
        ["Firma", "HMAC SHA-256 del cuerpo sin procesar, en Base64"],
        ["Tiempo para responder", "5 segundos"],
        ["Reintentos", "8 en las 4 horas siguientes"],
      ],
      sections: [
        {
          title: "Consigue una dirección",
          text: ["Corre esto con la ruta de tu endpoint. Muestra una dirección que le responde a Shopify aunque tu computador esté apagado."],
          command: forward,
        },
        {
          title: "Regístrala en Shopify",
          steps: [
            "Para una tienda, abre Configuración, Notificaciones, Webhooks y crea uno con la dirección y el formato JSON.",
            "Para una app, usa la dirección como uri de la suscripción en shopify.app.toml o en la Admin API.",
            "Guarda el secreto en los ajustes de la bandeja: el que aparece en esa misma página para una tienda, o el client secret para una app.",
          ],
        },
        {
          title: "Verifica la firma en tu código",
          text: [
            "Shopify firma en Base64, no en hexadecimal como GitHub. Es la causa más común de una revisión que nunca coincide, seguida de un cuerpo que ya se había interpretado.",
          ],
          code: SHOPIFY_CODE,
        },
        {
          title: "Prueba dos veces con el mismo pedido",
          text: [
            "Los reintentos llegan con el mismo X-Shopify-Webhook-Id. Reenvía un pedido desde la bandeja un par de veces: si tu código lo crea dos veces, guarda ese identificador e ignora los que ya tienes.",
          ],
        },
      ],
    },
  },
  {
    id: "whatsapp",
    source: "https://developers.facebook.com/docs/graph-api/webhooks/getting-started",
    en: {
      slug: "whatsapp-webhook-localhost",
      name: "WhatsApp webhooks on localhost",
      title: "How to test WhatsApp Cloud API webhooks on localhost | Hookbox",
      description:
        "Pass Meta's hub.challenge verification, receive WhatsApp Cloud API messages on your local server and validate X-Hub-Signature-256 with the app secret.",
      heading: "Test WhatsApp webhooks on localhost",
      intro:
        "Before sending the first message, Meta opens your address and expects its challenge back. The inbox passes that check for you, and from then on every message reaches your computer.",
      facts: [
        ["Header", "X-Hub-Signature-256"],
        ["Signature", "sha256= and the HMAC SHA-256 of the body, with the app secret"],
        ["Verification", "GET with hub.mode, hub.verify_token and hub.challenge"],
        ["Retries", "over 36 hours"],
      ],
      sections: [
        { title: "Get an address", text: ["Run this with the path of your endpoint. It prints the address and a link to see what arrives."], command: forward },
        {
          title: "Register it in Meta",
          steps: [
            "Open the link and go to settings: there is the verify token. Save the App secret there too, which Meta shows under App settings, Basic.",
            "In your app at developers.facebook.com, open WhatsApp, Configuration, and paste the address and the verify token.",
            "Save. Meta makes the verification request and the inbox answers it.",
            "Subscribe to the messages field and write to your test number.",
          ],
        },
        {
          title: "Write the real endpoint",
          text: [
            "In production your code needs both parts: the GET that returns the challenge and the POST that validates the signature. The secret is the app's, not the access token.",
          ],
          code: META_CODE,
        },
        {
          title: "A message is not always a message",
          text: [
            "The same address receives texts, images and delivery statuses (sent, delivered, read). The list names them apart, as messages and messages.delivered, and you can resend each kind to your code without writing again from your phone.",
          ],
        },
      ],
    },
    es: {
      slug: "webhook-whatsapp-localhost",
      name: "Webhooks de WhatsApp en localhost",
      title: "Cómo probar webhooks de WhatsApp Cloud API en localhost | Hookbox",
      description:
        "Pasa la verificación hub.challenge de Meta, recibe los mensajes de WhatsApp Cloud API en tu servidor local y valida X-Hub-Signature-256 con la clave de la app.",
      heading: "Prueba webhooks de WhatsApp en localhost",
      intro:
        "Antes de enviar el primer mensaje, Meta abre tu dirección y espera que le devuelvas su reto. La bandeja pasa esa revisión por ti y desde ahí cada mensaje llega a tu computador.",
      facts: [
        ["Cabecera", "X-Hub-Signature-256"],
        ["Firma", "sha256= y el HMAC SHA-256 del cuerpo, con la clave secreta de la app"],
        ["Verificación", "GET con hub.mode, hub.verify_token y hub.challenge"],
        ["Reintentos", "durante 36 horas"],
      ],
      sections: [
        {
          title: "Consigue una dirección",
          text: ["Corre esto con la ruta de tu endpoint. Muestra la dirección y un enlace para ver lo que llega."],
          command: forward,
        },
        {
          title: "Regístrala en Meta",
          steps: [
            "Abre el enlace y entra a los ajustes: ahí está el token de verificación. Guarda ahí también la clave secreta de la app, que Meta muestra en Configuración de la app, Básica.",
            "En tu app de developers.facebook.com, abre WhatsApp, Configuración, y pega la dirección y el token de verificación.",
            "Guarda. Meta hace la petición de verificación y la bandeja la responde.",
            "Suscríbete al campo messages y escríbele a tu número de prueba.",
          ],
        },
        {
          title: "Escribe el endpoint real",
          text: [
            "En producción tu código necesita las dos partes: el GET que devuelve el reto y el POST que valida la firma. El secreto es el de la app, no el token de acceso.",
          ],
          code: META_CODE,
        },
        {
          title: "Un mensaje no siempre es un mensaje",
          text: [
            "La misma dirección recibe textos, imágenes y estados de entrega (enviado, entregado, leído). La lista los nombra aparte, como messages y messages.delivered, y puedes reenviar cada tipo a tu código sin volver a escribir desde el celular.",
          ],
        },
      ],
    },
  },
];
