import { useCallback, useMemo, useState } from "preact/hooks";
import type { Source } from "../src/panel/source.ts";
import { type Lang, LangContext } from "../src/panel/words.ts";
import { type Start, Workbench } from "../src/panel/workbench.tsx";
import { toBase64 } from "../src/shared/bytes.ts";
import type { BoxInfo, EventDetail, EventSummary, HeaderList, Provider, Send, Verdict, ViewerMessage } from "../src/shared/types.ts";

const DAY = Date.UTC(2026, 11, 30);
const at = (hours: number, minutes: number, seconds: number) => DAY + ((hours * 60 + minutes) * 60 + seconds) * 1000;
const LOCAL = "http://localhost:3000/api/webhooks";
const PRODUCTION = "https://coffee.example/webhooks";

interface Given {
  n: number;
  at: number;
  payload: { type: string } & Record<string, unknown>;
  provider?: Provider;
  signature?: Verdict;
  headers?: HeaderList;
  sends?: Omit<Send, "n">[];
}

const STRIPE: HeaderList = [["stripe-signature", `t=${at(14, 2, 11) / 1000},v1=8c1f3a07d2be5694e0a7c41b93fd28e65b10d9af7c3e42861fa05bd7e9c6412f`]];

function event({ n, at, payload, provider = "stripe", signature = { state: "valid" }, headers = STRIPE, sends = [] }: Given): EventDetail {
  const body = new TextEncoder().encode(JSON.stringify(payload));
  const last = sends[0];
  return {
    n,
    at,
    method: "POST",
    path: "",
    query: "",
    label: payload.type,
    provider,
    size: body.length,
    signature,
    headers: [["content-type", "application/json; charset=utf-8"], ["accept", "*/*"], ...headers],
    body: toBase64(body),
    sends: sends.map((send) => ({ ...send, n })),
    ...(last ? { lastSend: last.status } : {}),
  };
}

const delivered = (id: number, time: number, ms: number, status = 200, reply = "ok"): Omit<Send, "n">[] => [
  { id, at: time, target: LOCAL, via: "cli", status, ms, reply, resigned: false },
];

const checkout = {
  id: "evt_1SkQe2HoOkBoX",
  object: "event",
  type: "checkout.session.completed",
  created: at(14, 2, 11) / 1000,
  livemode: false,
  data: {
    object: {
      id: "cs_test_a1b2c3",
      object: "checkout.session",
      amount_total: 4900,
      currency: "usd",
      customer_details: { name: "Ana Torres", phone: null },
      payment_status: "paid",
    },
  },
};

/** The same webhook that is open in the sample. */
export const RESENT: Send[] = [
  { id: 2, n: 41, at: at(14, 31, 40), target: PRODUCTION, via: "url", status: 200, ms: 84, reply: '{"received":true}', resigned: true },
  {
    id: 1,
    n: 41,
    at: at(14, 2, 12),
    target: PRODUCTION,
    via: "url",
    status: 500,
    ms: 131,
    reply: "TypeError: Cannot read properties of undefined (reading 'phone')",
    resigned: false,
  },
];

const STORED: EventDetail[] = [
  event({ n: 41, at: at(14, 2, 11), payload: checkout, sends: RESENT }),
  event({
    n: 40,
    at: at(13, 58, 3),
    payload: { ...checkout, id: "evt_free_coffee", data: { object: { ...checkout.data.object, amount_total: 1 } } },
    signature: { state: "invalid", reason: "mismatch" },
    headers: [["stripe-signature", `t=${at(13, 58, 3) / 1000},v1=${"0".repeat(64)}`]],
  }),
  event({
    n: 39,
    at: at(13, 40, 27),
    payload: { object: "event", type: "invoice.paid", data: { object: { id: "in_1SkQ", amount_paid: 1900, currency: "usd" } } },
    sends: delivered(3, at(13, 40, 27), 18),
  }),
  event({
    n: 38,
    at: at(13, 21, 9),
    payload: { object: "event", type: "customer.subscription.updated", data: { object: { id: "sub_1SkP", status: "active" } } },
    sends: delivered(4, at(13, 21, 9), 22),
  }),
  event({
    n: 37,
    at: at(12, 55, 48),
    payload: {
      object: "event",
      type: "payment_intent.payment_failed",
      data: { object: { id: "pi_3SkN", last_payment_error: { code: "card_declined" } } },
    },
  }),
  event({
    n: 36,
    at: at(12, 31, 15),
    payload: { type: "ping" },
    provider: "any",
    signature: { state: "missing" },
    headers: [],
    sends: delivered(5, at(12, 31, 15), 6, 400, "Invalid signature"),
  }),
  event({
    n: 35,
    at: at(11, 47, 30),
    payload: { object: "event", type: "invoice.paid", data: { object: { id: "in_1SkM", amount_paid: 4900, currency: "usd" } } },
    sends: delivered(6, at(11, 47, 30), 19),
  }),
];

/** They arrive while the page is open. */
const ARRIVING: EventDetail[] = [
  event({
    n: 42,
    at: at(14, 32, 5),
    payload: { object: "event", type: "invoice.paid", data: { object: { id: "in_1SkR", amount_paid: 2900, currency: "usd" } } },
  }),
  event({
    n: 43,
    at: at(14, 32, 19),
    payload: { object: "event", type: "customer.subscription.created", data: { object: { id: "sub_1SkR", status: "trialing" } } },
  }),
];

const summaryOf = ({ headers: _, body: __, sends: ___, ...summary }: EventDetail): EventSummary => summary;

const INFO: BoxInfo = {
  id: "demo",
  name: "stripe",
  provider: "stripe",
  status: 200,
  reply: "ok",
  url: "https://hooks.coffee.example/in/stripe-k3f9x2ab7q",
  created: DAY,
  hasSecret: true,
  verifyToken: "",
  events: STORED.length,
  listeners: 1,
};

const START: Start = { events: STORED.map(summaryOf), detail: STORED[0] as EventDetail };

function makeSource(): Source {
  let stored = [...STORED];
  let heard: (message: ViewerMessage) => void = () => {};
  const find = (n: number) => {
    const found = stored.find((each) => each.n === n);
    if (!found) throw new Error("404");
    return found;
  };
  return {
    handle: "stripe",
    info: async () => INFO,
    list: async (_, search) => {
      const text = search.toLowerCase();
      const matches = (each: EventDetail) => `${each.label} ${JSON.stringify(each.headers)} ${atob(each.body ?? "")}`.toLowerCase().includes(text);
      return { events: stored.filter(matches).map(summaryOf), more: false };
    },
    detail: async (n) => find(n),
    send: async (n, to) => {
      const ms = 20 + Math.round(Math.random() * 60);
      await new Promise((resolve) => setTimeout(resolve, 250 + ms));
      const old = find(n);
      const send: Send = {
        id: Date.now(),
        n,
        at: at(14, 33, n % 60),
        target: to === "cli" ? LOCAL : to,
        via: to === "cli" ? "cli" : "url",
        status: 200,
        ms,
        reply: '{"received":true}',
        resigned: old.signature.state === "valid" && n < 42,
      };
      stored = stored.map((each) => (each.n === n ? { ...each, lastSend: 200, sends: [send, ...each.sends] } : each));
      heard({ t: "send", send });
      return send;
    },
    sample: async () => {},
    remove: async (n) => {
      stored = stored.filter((each) => each.n !== n);
    },
    clear: async () => {},
    change: async () => INFO,
    download: async (n) => new Blob([atob(find(n).body ?? "")]),
    watch: (listener, open) => {
      heard = listener;
      open(true);
      const timers = ARRIVING.map((each, index) =>
        setTimeout(
          () => {
            stored = [each, ...stored];
            listener({ t: "event", event: summaryOf(each) });
          },
          3500 + index * 5000,
        ),
      );
      return () => timers.forEach(clearTimeout);
    },
  };
}

export function Demo({ lang }: { lang: Lang }) {
  // A phone starts at the list; the server draws both and the styles choose.
  const wide = typeof matchMedia === "undefined" || matchMedia("(min-width: 1000px)").matches;
  const source = useMemo(makeSource, []);
  const [info, setInfo] = useState(INFO);
  const [selected, setSelected] = useState<number | null>(wide ? 41 : null);
  const select = useCallback((n: number | null) => setSelected(n), []);
  return (
    <LangContext.Provider value={lang}>
      <Workbench source={source} info={info} onInfo={setInfo} selected={selected} onSelect={select} start={START} zone="UTC" />
    </LangContext.Provider>
  );
}
