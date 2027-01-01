# Hookbox

A webhook inbox you host yourself. It gives you a fixed address that stores every webhook, tells you whether the signature is real, and sends them again to your server or straight to your localhost.

**[hookbox.nicodelatam.com](https://hookbox.nicodelatam.com)** · [en español](README.es.md)

[![Hookbox](site/public/card.png)](https://hookbox.nicodelatam.com)

- **Headers and body, whole**, byte for byte, with search inside them.
- **Signatures of Stripe, GitHub, Shopify and Meta (WhatsApp)** checked on arrival. Meta's `hub.challenge` is answered for you.
- **Resend to any address.** Stripe rejects signatures older than five minutes, so a late webhook leaves with a new one.
- **Live to your localhost**, without a tunnel. What arrived while your computer was off waits for you.
- **One Cloudflare Worker with Durable Objects.** No database to create. It fits in the free plan.

## Try it

```sh
npx @nicodelatam/hookbox forward 3000
```

It borrows a temporary address at hookbox.nicodelatam.com for 24 hours and delivers what arrives to `http://localhost:3000`. You need Node 22 or later.

The same package is attached to every [release](https://github.com/Nikoxx99/hookbox/releases/latest), and the site serves it too: `npx https://hookbox.nicodelatam.com/cli.tgz forward 3000`.

## Install your own

```sh
npx @nicodelatam/hookbox deploy
```

It opens the Cloudflare login, asks for a domain, publishes the worker and prints your key. If your domain is not on Cloudflare, leave it empty and you get a `workers.dev` address.

Without questions: `HOOKBOX_KEY=... npx @nicodelatam/hookbox deploy --domain hooks.example.com`. Other options are `--workers-dev` and `--name`.

**To update**, run `npx @nicodelatam/hookbox@latest deploy` again. Your address, key and webhooks stay.

The panel is at `/panel/`. Create a box for each service, paste its address where the webhooks come from, and save the signing secret.

## The terminal

`deploy` leaves the computer connected. On another one: `hookbox login https://hooks.example.com`.

```sh
hookbox forward 3000/api/webhooks --box stripe   # live, with each answer
hookbox forward 3000 --missed                    # first, what never reached your code
hookbox new github --secret a-long-random-text   # create a box
hookbox list needle                              # search in names, headers and bodies
hookbox show 41
hookbox resend 41 3000                           # one more time, to a port or an address
```

`boxes`, `new`, `list`, `show` and `resend` take `--json`, for scripts and agents. `HOOKBOX_URL` and `HOOKBOX_KEY` replace the saved connection.

A webhook sent to `/in/your-box/orders?shop=1` reaches `http://localhost:3000/orders?shop=1`: whatever comes after the box is added to the destination.

## Signatures

| Service | Header | Secret |
|---|---|---|
| Stripe | `Stripe-Signature` | signing secret of the destination, `whsec_…` |
| GitHub | `X-Hub-Signature-256` | the secret you wrote in the webhook |
| Shopify | `X-Shopify-Hmac-Sha256` | client secret of the app |
| Meta, WhatsApp | `X-Hub-Signature-256` | app secret |

The service is recognized by its headers. A webhook that is not valid is stored all the same, marked as such, and resent exactly as it came. Only the ones Stripe did sign are signed again, and only when they are late.

Changing the secret checks the latest 200 webhooks again.

## API

Everything takes `Authorization: Bearer <key>`.

| | |
|---|---|
| `GET /api/boxes` | the boxes |
| `POST /api/boxes` | `{"name", "provider", "secret"}`. `provider` is `any`, `stripe`, `github`, `shopify` or `meta` |
| `PATCH /api/boxes/{id}` | any of those, plus `status` and `reply` (what the sender gets) and `verifyToken` |
| `DELETE /api/boxes/{id}` | deletes it with its webhooks |
| `GET /api/boxes/{id}/events?q=&before=` | 50 at a time, newest first |
| `GET /api/boxes/{id}/events/{n}` | headers, body in Base64 and where it was sent |
| `GET /api/boxes/{id}/events/{n}/body` | the original bytes |
| `POST /api/boxes/{id}/events/{n}/send` | `{"to": "https://…"}`, or `{"to": "cli"}` for the connected terminals |

## Security and limits

- Each box keeps its latest 1,000 webhooks, up to 500 MB in total and 10 MB each.
- Webhooks and signing secrets live in the Durable Objects of your account, which Cloudflare encrypts at rest. The API never returns a secret.
- The address of whoever sends is not stored.
- Anyone who has the address of a box can write to it: that is how webhooks work. The signature is what tells you who it was.
- Temporary boxes on hookbox.nicodelatam.com are for testing: 24 hours, 50 webhooks, 256 KB each. Use your own for real data.
- Cloudflare's free plan currently covers 100,000 requests a day. Check [the pricing of Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/) for your traffic.

Report a vulnerability as described in [SECURITY.md](SECURITY.md).

## Develop

Node 26 and pnpm.

```sh
pnpm install
pnpm dev        # http://127.0.0.1:4520/panel/, the key is "dev"
pnpm check      # lint, types and tests
pnpm test:e2e   # with the CLI, against the running copy
```

| Folder | |
|---|---|
| `src/worker/` | the worker: reception, API and the two Durable Objects |
| `src/panel/` | the panel, in Preact |
| `src/cli/` | the terminal, without dependencies |
| `src/shared/` | signatures, samples and types |
| `site/` | the landing and the guides |

## Hosting and support

If your team would rather have it hosted or supported, write to [hola@nicodelatam.com](mailto:hola@nicodelatam.com). Hookbox is made by [Ni.CO](https://nicodelatam.com).

## License

[MIT](LICENSE). The [Delatam](src/ui/fonts/OFL.txt) typefaces are under the SIL Open Font License 1.1.
