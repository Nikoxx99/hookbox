# Hookbox

Una bandeja de webhooks que alojas tú. Te da una dirección fija que guarda cada webhook, te dice si la firma es real y los vuelve a enviar a tu servidor o directo a tu localhost.

**[hookbox.nicodelatam.com/es](https://hookbox.nicodelatam.com/es/)** · [in English](README.md)

[![Hookbox](site/public/card-es.png)](https://hookbox.nicodelatam.com/es/)

- **Cabeceras y cuerpo completos**, byte por byte, con búsqueda dentro de ellos.
- **Firmas de Stripe, GitHub, Shopify y Meta (WhatsApp)** revisadas al llegar. El `hub.challenge` de Meta se responde solo.
- **Reenvío a cualquier dirección.** Stripe rechaza las firmas de más de cinco minutos, así que un webhook tardío sale con una nueva.
- **En vivo a tu localhost**, sin túnel. Lo que llegó con tu computador apagado te espera.
- **Un worker de Cloudflare con Durable Objects.** No hay base de datos que crear. Cabe en el plan gratis.

## Probar

```sh
npx @nicodelatam/hookbox forward 3000
```

Pide prestada una dirección temporal en hookbox.nicodelatam.com por 24 horas y entrega lo que llega a `http://localhost:3000`. Necesitas Node 22 o posterior.

El mismo paquete va en cada [versión publicada](https://github.com/Nikoxx99/hookbox/releases/latest), y el sitio también lo sirve: `npx https://hookbox.nicodelatam.com/cli.tgz forward 3000`.

## Instalar el tuyo

```sh
npx @nicodelatam/hookbox deploy
```

Abre el inicio de sesión de Cloudflare, pregunta el dominio, publica el worker y muestra tu clave. Si tu dominio no está en Cloudflare, déjalo vacío y recibes una dirección `workers.dev`.

**Para actualizar**, corre `npx @nicodelatam/hookbox@latest deploy` otra vez. Tu dirección, tu clave y tus webhooks se conservan.

El panel está en `/panel/`. Crea un buzón por servicio, pega su dirección donde se originan los webhooks y guarda el secreto de firma.

## La terminal

`deploy` deja el computador conectado. En otro: `hookbox login https://hooks.example.com`.

```sh
hookbox forward 3000/api/webhooks --box stripe   # en vivo, con cada respuesta
hookbox forward 3000 --missed                    # primero, lo que nunca llegó a tu código
hookbox new github --secret un-texto-largo       # crear un buzón
hookbox list aguja                               # buscar en nombres, cabeceras y cuerpos
hookbox show 41
hookbox resend 41 3000                           # otra vez, a un puerto o a una dirección
```

Un webhook enviado a `/in/tu-buzon/pedidos?tienda=1` llega a `http://localhost:3000/pedidos?tienda=1`: lo que va después del buzón se suma al destino.

## Firmas

| Servicio | Cabecera | Secreto |
|---|---|---|
| Stripe | `Stripe-Signature` | secreto de firma del destino, `whsec_…` |
| GitHub | `X-Hub-Signature-256` | el secreto que escribiste en el webhook |
| Shopify | `X-Shopify-Hmac-Sha256` | client secret de la app |
| Meta, WhatsApp | `X-Hub-Signature-256` | clave secreta de la app |

El servicio se reconoce por sus cabeceras. Un webhook no válido se guarda igual, queda marcado y se reenvía tal como llegó. Solo se vuelven a firmar los que Stripe sí firmó, y solo cuando van tarde.

## Seguridad y límites

- Cada buzón guarda sus últimos 1.000 webhooks, hasta 500 MB en total y 10 MB cada uno.
- Los webhooks y los secretos viven en los Durable Objects de tu cuenta, que Cloudflare cifra en reposo. La API nunca devuelve un secreto.
- La dirección IP de quien envía no se guarda.
- Las direcciones temporales de hookbox.nicodelatam.com son para pruebas: 24 horas, 50 webhooks, 256 KB cada uno. Para datos reales, usa la tuya.

La API y el desarrollo están en el [README en inglés](README.md#api).

## Alojamiento y soporte

Si tu equipo prefiere tenerlo alojado o con soporte, escribe a [hola@nicodelatam.com](mailto:hola@nicodelatam.com). Hookbox es de [Ni.CO](https://nicodelatam.com).

## Licencia

[MIT](LICENSE). Las fuentes [Delatam](src/ui/fonts/OFL.txt) usan la SIL Open Font License 1.1.
