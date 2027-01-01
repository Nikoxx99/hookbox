import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { fromBase64 } from "../shared/bytes.ts";
import type { BoxInfo, EventDetail, EventSummary, Send, SignatureState, SignedProvider, Verdict } from "../shared/types.ts";
import { Copy, Icon } from "../ui/bits.tsx";
import { bytes, nameOf, when } from "./format.ts";
import { Json } from "./json.tsx";
import type { Source } from "./source.ts";
import { useLang, useSay, useWords } from "./words.ts";

const SIGNATURE_ICON: Record<SignatureState, "check" | "cross" | "dash" | "open"> = { valid: "check", invalid: "cross", missing: "dash", unchecked: "dash" };
const SIGNATURE_TONE: Record<SignatureState, string> = { valid: "good", invalid: "bad", missing: "soft", unchecked: "soft" };
const SERVICES: [SignedProvider, string][] = [
  ["stripe", "Stripe"],
  ["github", "GitHub"],
  ["shopify", "Shopify"],
  ["meta", "WhatsApp"],
];

export const cliCommand = () =>
  (typeof document === "undefined" ? null : document.querySelector<HTMLMetaElement>('meta[name="hookbox-cli"]')?.content) ?? "npx @nicodelatam/hookbox";

export function StatusCode({ code }: { code: number }) {
  const words = useWords();
  return <span class={`code ${code >= 200 && code < 300 ? "good" : code >= 300 && code < 400 ? "" : "bad"}`}>{code || words.noAnswer}</span>;
}

export function SignatureTag({ verdict }: { verdict: Verdict }) {
  const words = useWords();
  return (
    <span class={`tag ${SIGNATURE_TONE[verdict.state]}`}>
      <Icon name={SIGNATURE_ICON[verdict.state]} />
      {words.signature[verdict.state]}
    </span>
  );
}

export function EventRow({ event, selected, onSelect, zone }: { event: EventSummary; selected: boolean; onSelect: () => void; zone?: string }) {
  const lang = useLang();
  return (
    <li>
      <button type="button" class="row" aria-current={selected ? "true" : undefined} onClick={onSelect}>
        <span class="row-name">{nameOf(event)}</span>
        <time class="soft">{when(event.at, lang, zone)}</time>
        <SignatureTag verdict={event.signature} />
        <span class="row-end soft">
          #{event.n}
          {event.lastSend !== undefined && (
            <>
              <Icon name="arrow" />
              <StatusCode code={event.lastSend} />
            </>
          )}
        </span>
      </button>
    </li>
  );
}

export function Sends({ sends, zone }: { sends: Send[]; zone?: string }) {
  const words = useWords();
  const lang = useLang();
  if (sends.length === 0) return <p class="soft pad">{words.noSends}</p>;
  return (
    <ul class="sends">
      {sends.map((send) => (
        <li key={send.id}>
          <div class="send-line">
            <StatusCode code={send.status} />
            <span class="send-target">{send.target}</span>
            <span class="soft">{send.ms} ms</span>
            <time class="soft">{when(send.at, lang, zone)}</time>
          </div>
          {send.resigned && (
            <p class="send-note">
              <Icon name="check" /> {words.resigned}
            </p>
          )}
          {send.reply && <pre class="soft">{send.reply}</pre>}
        </li>
      ))}
    </ul>
  );
}

type Tab = "body" | "headers" | "sends";

function Tabs({ value, onChange, sends }: { value: Tab; onChange: (tab: Tab) => void; sends: number }) {
  const words = useWords();
  const tabs: [Tab, string][] = [
    ["body", words.body],
    ["headers", words.headers],
    ["sends", sends ? `${words.sends} ${sends}` : words.sends],
  ];
  const move = (event: KeyboardEvent) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    const next = tabs[(tabs.findIndex(([id]) => id === value) + step + tabs.length) % tabs.length] as [Tab, string];
    onChange(next[0]);
    (event.currentTarget as HTMLElement).querySelector<HTMLElement>(`[data-tab="${next[0]}"]`)?.focus();
  };
  return (
    <div class="tabs" role="tablist" onKeyDown={move}>
      {tabs.map(([id, label]) => (
        <button key={id} type="button" role="tab" data-tab={id} aria-selected={value === id} tabIndex={value === id ? 0 : -1} onClick={() => onChange(id)}>
          {label}
        </button>
      ))}
    </div>
  );
}

function BodyView({ event, source }: { event: EventDetail; source: Source }) {
  const words = useWords();
  const download = async () => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(await source.download(event.n));
    link.download = `webhook-${event.n}`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  const save = (
    <button type="button" class="button bare" onClick={download}>
      <Icon name="save" />
      {words.download}
    </button>
  );
  if (event.size === 0) return <p class="soft pad">{words.noBody}</p>;
  if (event.body === null) {
    return (
      <div class="pad">
        <p class="soft">{words.bigBody}</p>
        {save}
      </div>
    );
  }
  return (
    <div class="body-view">
      <div class="body-tools">{save}</div>
      <Json text={new TextDecoder().decode(fromBase64(event.body))} />
    </div>
  );
}

interface DetailProps {
  event: EventDetail;
  info: BoxInfo;
  source: Source;
  zone?: string;
  onSettings?: (() => void) | undefined;
  onRemoved: () => void;
  onBack?: () => void;
}

export function Detail({ event, info, source, zone, onSettings, onRemoved, onBack }: DetailProps) {
  const words = useWords();
  const lang = useLang();
  const say = useSay();
  const [tab, setTab] = useState<Tab>("body");
  const memory = `hookbox-target-${info.id}`;
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  const [connect, setConnect] = useState(false);
  const temporary = info.expires !== undefined;
  const { state, reason } = event.signature;
  const who = words.providers[event.provider];

  const lastTarget = event.sends.find((send) => send.via === "url")?.target ?? "";
  useEffect(() => setTarget(localStorage.getItem(memory) ?? lastTarget), [memory, lastTarget]);
  // Another webhook starts clean.
  useEffect(() => {
    setNote(null);
    setConnect(false);
  }, [event.n]);

  const send = async (to: string) => {
    setBusy(true);
    setNote(null);
    try {
      const sent = await source.send(event.n, to);
      if (to !== "cli") localStorage.setItem(memory, to);
      if (sent) setTab("sends");
      else setNote({ tone: "good", text: words.sentTerminal });
    } catch (error) {
      setNote({ tone: "bad", text: (error as Error).message });
    }
    setBusy(false);
  };
  const toTerminal = () => {
    if (info.listeners > 0) {
      setConnect(false);
      void send("cli");
    } else setConnect(!connect);
  };
  const submit = (form: Event) => {
    form.preventDefault();
    const to = target.trim();
    if (to) void send(/^https?:\/\//.test(to) ? to : `https://${to}`);
  };
  const localButton = (
    <button
      type="button"
      class={temporary ? "button stamp" : "button keep"}
      disabled={busy}
      onClick={toTerminal}
      aria-expanded={info.listeners > 0 ? undefined : connect}
    >
      <Icon name="terminal" />
      {words.terminal}
    </button>
  );

  return (
    <article class="detail">
      <header class="detail-head">
        {onBack && (
          <button type="button" class="button bare only-small" onClick={onBack}>
            <Icon name="back" />
            {words.back}
          </button>
        )}
        <div class="detail-name">
          <h2>{nameOf(event)}</h2>
          <button
            type="button"
            class="button bare"
            title={words.remove}
            onClick={async () => {
              await source.remove(event.n);
              onRemoved();
            }}
          >
            <Icon name="trash" />
            <span class="hidden">{words.remove}</span>
          </button>
        </div>
        <p class="soft facts">
          <span>#{event.n}</span>
          <span>{when(event.at, lang, zone)}</span>
          <span>
            {event.method} {event.path}
            {event.query && `?${event.query}`}
          </span>
          <span>{bytes(event.size, lang)}</span>
        </p>
        <p class={`verdict ${SIGNATURE_TONE[state]}`}>
          <Icon name={SIGNATURE_ICON[state]} />
          <span>
            {words.verdict[state === "invalid" ? (reason ?? "mismatch") : state](who)}
            {!info.hasSecret && onSettings && (
              <>
                {" "}
                <button type="button" class="link" onClick={onSettings}>
                  {words.addSecret}
                </button>
              </>
            )}
          </span>
        </p>
      </header>

      <form class="resend" onSubmit={submit}>
        {!temporary && (
          <>
            <input
              class="field"
              type="text"
              inputMode="url"
              spellcheck={false}
              autoComplete="off"
              aria-label={words.resendTo}
              placeholder="https://example.com/webhooks"
              value={target}
              onInput={(input) => setTarget(input.currentTarget.value)}
            />
            <button type="submit" class="button stamp" disabled={busy || !target.trim()}>
              <Icon name="send" />
              {words.resend}
            </button>
          </>
        )}
        {localButton}
      </form>
      <div aria-live="polite">
        {note && <p class={`resend-note ${note.tone}`}>{say(note.text)}</p>}
        {connect && info.listeners === 0 && (
          <div class="resend-note">
            <p class="soft">{words.connect}</p>
            <Copy text={`${cliCommand()} forward 3000 --box ${source.handle}`} label={words.copy} done={words.copied} />
          </div>
        )}
      </div>

      <Tabs value={tab} onChange={setTab} sends={event.sends.length} />
      <div role="tabpanel">
        {tab === "body" && <BodyView event={event} source={source} />}
        {tab === "headers" && (
          <dl class="headers">
            {event.headers.map(([name, value], index) => (
              // A header can come twice.
              <div key={index}>
                <dt>{name}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        )}
        {tab === "sends" && <Sends sends={event.sends} {...(zone ? { zone } : {})} />}
      </div>
    </article>
  );
}

function Waiting({ info, source, onInfo }: { info: BoxInfo; source: Source; onInfo: (info: BoxInfo) => void }) {
  const words = useWords();
  const say = useSay();
  const [error, setError] = useState("");
  const send = async (provider: SignedProvider) => {
    try {
      await source.sample(provider);
      // A temporary box gets its secret with the first test.
      onInfo(await source.info());
    } catch (reason) {
      setError((reason as Error).message);
    }
  };
  const offered = SERVICES.filter(([id]) => info.provider === "any" || info.provider === id);
  return (
    <div class="waiting">
      <h2 class="title">{words.waiting}</h2>
      <p class="soft">{words.waitingHelp}</p>
      <Copy text={info.url} label={words.copy} done={words.copied} />
      <p class="soft">{words.trySample}</p>
      <div class="samples">
        {offered.map(([id, name]) => (
          <button key={id} type="button" class="button keep" onClick={() => send(id)}>
            <Icon name="arrow" />
            {name}
          </button>
        ))}
      </div>
      {error && <p class="bad">{say(error)}</p>}
      <p class="soft">{words.toLocal}</p>
      <Copy text={`${cliCommand()} forward 3000 --box ${source.handle}`} label={words.copy} done={words.copied} />
    </div>
  );
}

export interface Start {
  events: EventSummary[];
  detail: EventDetail;
}

interface WorkbenchProps {
  source: Source;
  info: BoxInfo;
  onInfo: (info: BoxInfo) => void;
  selected: number | null;
  onSelect: (n: number | null, automatic?: boolean) => void;
  onSettings?: () => void;
  onGone?: () => void;
  /** What is shown before asking: the sample on the site is drawn on the server. */
  start?: Start;
  zone?: string;
}

/** The list of a box and the webhook that is open. */
export function Workbench({ source, info, onInfo, selected, onSelect, onSettings, onGone, start, zone }: WorkbenchProps) {
  const words = useWords();
  const say = useSay();
  const [events, setEvents] = useState<EventSummary[] | null>(start?.events ?? null);
  const [more, setMore] = useState(false);
  const [detail, setDetail] = useState<EventDetail | null>(start?.detail ?? null);
  const [search, setSearch] = useState("");
  const [alive, setAlive] = useState(true);
  const [problem, setProblem] = useState("");
  const now = useRef({ info, search, selected, onInfo, onSelect, onGone });
  now.current = { info, search, selected, onInfo, onSelect, onGone };

  const load = useCallback(
    async (text: string) => {
      try {
        const page = await source.list(null, text);
        if (now.current.search.trim() !== text) return;
        setEvents(page.events);
        setMore(page.more);
        setProblem("");
      } catch (error) {
        setProblem((error as Error).message);
      }
    },
    [source],
  );

  useEffect(() => {
    const timer = setTimeout(() => load(search.trim()), search ? 250 : 0);
    return () => clearTimeout(timer);
  }, [load, search]);

  useEffect(() => {
    let first = true;
    return source.watch(
      (message) => {
        const { info, search, selected, onInfo, onGone } = now.current;
        if (message.t === "gone") onGone?.();
        if (message.t === "listeners") onInfo({ ...info, listeners: message.count });
        if (message.t === "event") {
          onInfo({ ...info, events: info.events + 1, last: message.event.at });
          if (search.trim()) void load(search.trim());
          else setEvents((list) => [message.event, ...(list ?? []).filter((event) => event.n !== message.event.n)].sort((a, b) => b.n - a.n));
        }
        if (message.t === "send") {
          const { send } = message;
          setEvents((list) => list?.map((event) => (event.n === send.n ? { ...event, lastSend: send.status } : event)) ?? null);
          if (send.n === selected) setDetail((open) => (open?.n === send.n ? { ...open, lastSend: send.status, sends: [send, ...open.sends] } : open));
        }
      },
      (open) => {
        setAlive(open);
        // What arrived during a cut.
        if (open && !first) void load(now.current.search.trim());
        first = false;
      },
    );
  }, [source, load]);

  // On a wide screen there is always one open.
  const newest = events?.[0]?.n;
  useEffect(() => {
    if (selected === null && newest !== undefined && matchMedia("(min-width: 1000px)").matches) onSelect(newest, true);
  }, [selected, newest, onSelect]);

  const signature = events?.find((event) => event.n === selected)?.signature;
  // A new secret changes the verdict of what is open.
  useEffect(() => {
    if (selected === null) return setDetail(null);
    let current = true;
    source.detail(selected).then(
      (event) => current && setDetail(event),
      () => {
        if (!current) return;
        setDetail(null);
        now.current.onSelect(null);
      },
    );
    return () => {
      current = false;
    };
  }, [source, selected, signature?.state, signature?.reason]);

  const older = async () => {
    const last = events?.at(-1);
    if (!last) return;
    const page = await source.list(last.n, search.trim());
    setEvents((list) => [...(list ?? []), ...page.events]);
    setMore(page.more);
  };
  const removed = () => {
    const rest = events?.filter((event) => event.n !== selected) ?? [];
    setEvents(rest);
    onInfo({ ...info, events: Math.max(0, info.events - 1) });
    onSelect(null);
  };

  if (events?.length === 0 && !search && !problem) return <Waiting info={info} source={source} onInfo={onInfo} />;
  return (
    <div class={`workbench${selected === null ? "" : " opened"}`}>
      <section class="list">
        <label class="search">
          <Icon name="search" />
          <input type="search" placeholder={words.search} aria-label={words.search} value={search} onInput={(input) => setSearch(input.currentTarget.value)} />
        </label>
        {!alive && <p class="bad pad">{words.offline}</p>}
        {problem && <p class="bad pad">{say(problem)}</p>}
        {events?.length === 0 && search && <p class="soft pad">{words.nothingFound}</p>}
        <ul>
          {events?.map((event) => (
            <EventRow key={event.n} event={event} selected={event.n === selected} onSelect={() => onSelect(event.n)} {...(zone ? { zone } : {})} />
          ))}
        </ul>
        {more && (
          <button type="button" class="button bare" onClick={older}>
            <Icon name="down" />
            {words.more}
          </button>
        )}
      </section>
      {detail ? (
        <Detail
          event={detail}
          info={info}
          source={source}
          onSettings={onSettings}
          onRemoved={removed}
          onBack={() => onSelect(null)}
          {...(zone ? { zone } : {})}
        />
      ) : (
        <div class="detail">{events && events.length > 0 && selected === null && <p class="soft">{words.select}</p>}</div>
      )}
    </div>
  );
}
