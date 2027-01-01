import { sign } from "./signatures.ts";
import type { HeaderList, SignedProvider } from "./types.ts";

export interface Sample {
  method: string;
  headers: HeaderList;
  body: Uint8Array;
}

const id = (prefix: string, length = 24) => {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  return prefix + Array.from(crypto.getRandomValues(new Uint8Array(length)), (byte) => letters[byte % letters.length]).join("");
};

export const SAMPLES: Record<SignedProvider, (now: number) => { headers: HeaderList; payload: unknown }> = {
  stripe: (now) => ({
    headers: [["user-agent", "Stripe/1.0 (+https://stripe.com/docs/webhooks)"]],
    payload: {
      id: id("evt_"),
      object: "event",
      api_version: "2025-03-31.basil",
      created: now,
      data: {
        object: {
          id: id("cs_test_"),
          object: "checkout.session",
          amount_total: 4900,
          currency: "usd",
          customer_details: { email: "ana@example.com", name: "Ana Torres" },
          mode: "payment",
          payment_status: "paid",
          status: "complete",
        },
      },
      livemode: false,
      pending_webhooks: 1,
      type: "checkout.session.completed",
    },
  }),
  github: () => ({
    headers: [
      ["user-agent", "GitHub-Hookshot/4f2c1a9"],
      ["x-github-event", "pull_request"],
      ["x-github-delivery", crypto.randomUUID()],
    ],
    payload: {
      action: "opened",
      number: 42,
      pull_request: {
        title: "Retry failed payments",
        state: "open",
        user: { login: "octocat" },
        head: { ref: "retry-payments" },
        base: { ref: "main" },
        changed_files: 3,
      },
      repository: { full_name: "octocat/coffee-shop", private: false },
      sender: { login: "octocat" },
    },
  }),
  shopify: (now) => ({
    headers: [
      ["user-agent", "Shopify-Captain-Hook"],
      ["x-shopify-topic", "orders/create"],
      ["x-shopify-shop-domain", "coffee-shop.myshopify.com"],
      ["x-shopify-webhook-id", crypto.randomUUID()],
    ],
    payload: {
      id: 5678901234567,
      name: "#1042",
      email: "ana@example.com",
      created_at: new Date(now * 1000).toISOString(),
      currency: "USD",
      total_price: "49.00",
      financial_status: "paid",
      line_items: [{ title: "Huila, 340 g", quantity: 2, price: "24.50" }],
    },
  }),
  meta: (now) => ({
    headers: [["user-agent", "facebookexternalua"]],
    payload: {
      object: "whatsapp_business_account",
      entry: [
        {
          id: "102290129340398",
          changes: [
            {
              field: "messages",
              value: {
                messaging_product: "whatsapp",
                metadata: { display_phone_number: "15550783881", phone_number_id: "106540352242922" },
                contacts: [{ profile: { name: "Ana Torres" }, wa_id: "15551234567" }],
                messages: [{ from: "15551234567", id: id("wamid."), timestamp: String(now), type: "text", text: { body: "Is the Huila back in stock?" } }],
              },
            },
          ],
        },
      ],
    },
  }),
};

export async function makeSample(provider: SignedProvider, secret: string, now: number): Promise<Sample> {
  const { headers, payload } = SAMPLES[provider](now);
  const body = new TextEncoder().encode(JSON.stringify(payload));
  const signed: HeaderList = secret ? [await sign(provider, secret, body, now)] : [];
  return { method: "POST", headers: [["content-type", "application/json"], ...headers, ...signed], body };
}
