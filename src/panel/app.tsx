import { useCallback, useEffect, useId, useMemo, useRef, useState } from "preact/hooks";
import { type BoxInfo, PROVIDERS, type Provider } from "../shared/types.ts";
import { Copy, Icon, Mark } from "../ui/bits.tsx";
import { Select } from "./select.tsx";
import { type Changes, call, Failure, remote, type Source } from "./source.ts";
import { type Lang, LangContext, useSay, useWords } from "./words.ts";
import { Workbench } from "./workbench.tsx";

/** What the page chooses on its own replaces the address, so that going back works. */
const go = (hash: string, automatic = false) => {
  if (automatic) location.replace(`#${hash}`);
  else location.hash = hash;
};

function useHash(): string {
  const [hash, setHash] = useState(location.hash.slice(1));
  useEffect(() => {
    const changed = () => setHash(location.hash.slice(1));
    addEventListener("hashchange", changed);
    return () => removeEventListener("hashchange", changed);
  }, []);
  return hash;
}

function firstLang(): Lang {
  const asked = new URLSearchParams(location.search).get("lang") ?? localStorage.getItem("hookbox-lang") ?? navigator.language;
  return asked.startsWith("es") ? "es" : "en";
}

function Top({ lang, onLang, children }: { lang: Lang; onLang: (lang: Lang) => void; children?: preact.ComponentChildren }) {
  return (
    <header class="top">
      <a class="brand" href="/">
        <Mark />
        Hookbox
      </a>
      <div class="corner">
        {children}
        <div class="langs">
          {(["en", "es"] as const).map((each) => (
            <button key={each} type="button" aria-pressed={lang === each} aria-label={each === "en" ? "English" : "Español"} onClick={() => onLang(each)}>
              {each.toUpperCase()}
            </button>
          ))}
        </div>
      </div>
    </header>
  );
}

function Login({ onEnter }: { onEnter: () => void }) {
  const say = useSay();
  const words = useWords();
  const [key, setKey] = useState("");
  const [error, setError] = useState("");
  const id = useId();
  const enter = async (event: Event) => {
    event.preventDefault();
    try {
      await call("login", { method: "POST", body: { key: key.trim() } });
      onEnter();
    } catch (reason) {
      setError((reason as Error).message);
    }
  };
  return (
    <form class="login edge" onSubmit={enter}>
      <h1 class="title">{words.signIn}</h1>
      {/* So that password managers know what they are saving. */}
      <input class="hidden" type="text" name="username" autoComplete="username" value="hookbox" readOnly tabIndex={-1} aria-hidden="true" />
      <div class="group">
        <label for={id}>{words.key}</label>
        <input
          id={id}
          class="field"
          type="password"
          autoComplete="current-password"
          value={key}
          aria-invalid={error ? "true" : undefined}
          aria-describedby={`${id}-help`}
          onInput={(event) => setKey(event.currentTarget.value)}
        />
        <p id={`${id}-help`} class={error ? "bad" : "soft"} aria-live="polite">
          {say(error) || words.keyHelp}
        </p>
      </div>
      <button type="submit" class="button stamp" disabled={!key.trim()}>
        {words.signIn}
        <Icon name="arrow" />
      </button>
    </form>
  );
}

function SecretField({
  provider,
  value,
  saved,
  onChange,
  onRemove,
}: {
  provider: Provider;
  value: string;
  saved: boolean;
  onChange: (value: string) => void;
  onRemove?: () => void;
}) {
  const words = useWords();
  const id = useId();
  return (
    <div class="group">
      <label for={id}>{words.secret}</label>
      <input
        id={id}
        class="field"
        type="text"
        spellcheck={false}
        autoComplete="off"
        data-1p-ignore
        placeholder={saved ? words.secretSaved : provider === "stripe" ? "whsec_…" : ""}
        value={value}
        aria-describedby={`${id}-help`}
        onInput={(event) => onChange(event.currentTarget.value)}
      />
      <p id={`${id}-help`} class="soft">
        {words.secretHelp[provider]}{" "}
        {saved && onRemove && (
          <button type="button" class="link" onClick={onRemove}>
            {words.removeSecret}
          </button>
        )}
      </p>
    </div>
  );
}

const useProviders = (): [Provider, string][] => {
  const words = useWords();
  return PROVIDERS.map((provider) => [provider, words.providers[provider]]);
};

function NewBox({ first, onCreated }: { first: boolean; onCreated: (box: BoxInfo) => void }) {
  const say = useSay();
  const words = useWords();
  const providers = useProviders();
  const [name, setName] = useState("");
  const [provider, setProvider] = useState<Provider>("any");
  const [secret, setSecret] = useState("");
  const [error, setError] = useState("");
  const id = useId();
  const create = async (event: Event) => {
    event.preventDefault();
    try {
      onCreated(await call<BoxInfo>("boxes", { method: "POST", body: { name, provider, ...(secret ? { secret } : {}) } }));
    } catch (reason) {
      setError((reason as Error).message);
    }
  };
  return (
    <form class="form" onSubmit={create}>
      <h1 class="title">{first ? words.noBoxes : words.newBox}</h1>
      <p class="soft">{words.noBoxesHelp}</p>
      <div class="group">
        <label for={id}>{words.name}</label>
        <input
          id={id}
          class="field"
          type="text"
          maxLength={60}
          autoComplete="off"
          placeholder={words.namePlaceholder}
          value={name}
          onInput={(event) => setName(event.currentTarget.value)}
        />
      </div>
      <Select label={words.provider} value={provider} options={providers} onChange={setProvider} />
      <SecretField provider={provider} value={secret} saved={false} onChange={setSecret} />
      {error && <p class="bad">{say(error)}</p>}
      <div class="actions">
        <button type="submit" class="button stamp" disabled={!name.trim()}>
          <Icon name="plus" />
          {words.createBox}
        </button>
        {!first && (
          <a class="button bare" href="#/">
            {words.cancel}
          </a>
        )}
      </div>
    </form>
  );
}

function Confirm({ text, action, onYes, onNo }: { text: string; action: string; onYes: () => void; onNo: () => void }) {
  const words = useWords();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  return (
    <dialog class="edge" ref={dialog} onClose={onNo}>
      <p>{text}</p>
      <div class="actions">
        <button type="button" class="button danger" onClick={onYes}>
          <Icon name="trash" />
          {action}
        </button>
        <button type="button" class="button bare" onClick={onNo}>
          {words.cancel}
        </button>
      </div>
    </dialog>
  );
}

interface SettingsProps {
  info: BoxInfo;
  source: Source;
  onInfo: (info: BoxInfo) => void;
  onBack: () => void;
  onDelete?: () => Promise<void>;
}

function Settings({ info, source, onInfo, onBack, onDelete }: SettingsProps) {
  const say = useSay();
  const words = useWords();
  const providers = useProviders();
  const temporary = info.expires !== undefined;
  const [name, setName] = useState(info.name);
  const [provider, setProvider] = useState(info.provider);
  const [secret, setSecret] = useState("");
  const [verifyToken, setVerifyToken] = useState(info.verifyToken);
  const [status, setStatus] = useState(String(info.status));
  const [reply, setReply] = useState(info.reply);
  const [note, setNote] = useState<{ tone: string; text: string } | null>(null);
  const [asking, setAsking] = useState<"clear" | "delete" | null>(null);
  const id = useId();

  const change = async (changes: Changes) => {
    try {
      onInfo(await source.change(changes));
      setSecret("");
      setNote({ tone: "good", text: words.saved });
    } catch (reason) {
      setNote({ tone: "bad", text: (reason as Error).message });
    }
  };
  const submit = (event: Event) => {
    event.preventDefault();
    void change({ provider, verifyToken, ...(secret.trim() ? { secret } : {}), ...(temporary ? {} : { name, status: Number(status), reply }) });
  };
  return (
    <form class="form" onSubmit={submit} onInput={() => setNote(null)}>
      <button type="button" class="button bare to-back" onClick={onBack}>
        <Icon name="back" />
        {words.back}
      </button>
      <h1 class="title">{words.settings}</h1>
      {!temporary && (
        <div class="group">
          <label for={`${id}-name`}>{words.name}</label>
          <input
            id={`${id}-name`}
            class="field"
            type="text"
            maxLength={60}
            autoComplete="off"
            value={name}
            onInput={(event) => setName(event.currentTarget.value)}
          />
        </div>
      )}
      <Select label={words.provider} value={provider} options={providers} onChange={setProvider} />
      <SecretField provider={provider} value={secret} saved={info.hasSecret} onChange={setSecret} onRemove={() => change({ secret: "" })} />
      {(provider === "meta" || provider === "any") && (
        <div class="group">
          <label for={`${id}-token`}>{words.verifyToken}</label>
          <input
            id={`${id}-token`}
            class="field"
            type="text"
            spellcheck={false}
            autoComplete="off"
            value={verifyToken}
            onInput={(event) => setVerifyToken(event.currentTarget.value)}
          />
          <p class="soft">{words.verifyHelp}</p>
        </div>
      )}
      {!temporary && (
        <fieldset>
          <legend>{words.answer}</legend>
          <div class="group narrow">
            <label for={`${id}-status`}>{words.status}</label>
            <input
              id={`${id}-status`}
              class="field"
              type="text"
              inputMode="numeric"
              maxLength={3}
              value={status}
              onInput={(event) => setStatus(event.currentTarget.value)}
            />
          </div>
          <div class="group">
            <label for={`${id}-reply`}>{words.reply}</label>
            <textarea
              id={`${id}-reply`}
              class="field"
              rows={2}
              spellcheck={false}
              maxLength={2000}
              value={reply}
              onInput={(event) => setReply(event.currentTarget.value)}
            />
          </div>
        </fieldset>
      )}
      <div class="actions">
        <button type="submit" class="button stamp">
          <Icon name="check" />
          {words.save}
        </button>
        <span class={note?.tone} aria-live="polite">
          {say(note?.text ?? "")}
        </span>
      </div>
      <div class="actions ending">
        <button type="button" class="button danger" onClick={() => setAsking("clear")}>
          <Icon name="trash" />
          {words.empty}
        </button>
        {onDelete && (
          <button type="button" class="button danger" onClick={() => setAsking("delete")}>
            <Icon name="trash" />
            {words.deleteBox}
          </button>
        )}
      </div>
      {asking && (
        <Confirm
          text={asking === "clear" ? words.emptyAsk : words.deleteAsk}
          action={asking === "clear" ? words.empty : words.deleteBox}
          onNo={() => setAsking(null)}
          onYes={async () => {
            if (asking === "delete") return onDelete?.();
            await source.clear();
            onInfo({ ...info, events: 0 });
            onBack();
          }}
        />
      )}
    </form>
  );
}

function BoxHead({ info, onSettings, children }: { info: BoxInfo; onSettings: () => void; children?: preact.ComponentChildren }) {
  const words = useWords();
  return (
    <div class="box-head">
      <div class="box-title">
        <h1 class="title">{info.expires === undefined ? info.name : words.temporary}</h1>
        {children}
        {info.listeners > 0 && (
          <span class="tag good">
            <Icon name="terminal" />
            {words.listening(info.listeners)}
          </span>
        )}
      </div>
      <Copy text={info.url} label={words.copy} done={words.copied} />
      <button type="button" class="button" onClick={onSettings}>
        <Icon name="gear" />
        {words.settings}
      </button>
    </div>
  );
}

function Panel() {
  const say = useSay();
  const words = useWords();
  const [, id, view] = useHash().split("/");
  const [boxes, setBoxes] = useState<BoxInfo[] | null>(null);
  const [locked, setLocked] = useState(false);
  const [problem, setProblem] = useState("");

  const load = useCallback(async () => {
    try {
      setBoxes((await call<{ boxes: BoxInfo[] }>("boxes")).boxes);
      setLocked(false);
    } catch (reason) {
      if (reason instanceof Failure && reason.status === 401) setLocked(true);
      else setProblem((reason as Error).message);
    }
  }, []);
  useEffect(() => void load(), [load]);

  const box = boxes?.find((each) => each.id === id);
  // The connection depends on which box it is, not on its counters.
  const source = useMemo(() => (box ? remote(box) : null), [box?.id, box?.name]);
  const update = useCallback((info: BoxInfo) => setBoxes((list) => list?.map((each) => (each.id === info.id ? info : each)) ?? null), []);
  const select = useCallback((n: number | null, automatic?: boolean) => go(`/${id}${n === null ? "" : `/${n}`}`, automatic), [id]);

  useEffect(() => {
    if (boxes?.[0] && !id && matchMedia("(min-width: 1000px)").matches) location.replace(`#/${boxes[0].id}`);
  }, [boxes, id]);

  if (locked) return <Login onEnter={load} />;
  if (!boxes) return problem ? <p class="bad pad">{say(problem)}</p> : null;
  const creating = id === "new" || boxes.length === 0;
  return (
    <div class={`panel${box || creating ? " inside" : ""}`}>
      {boxes.length > 0 && (
        <nav class="boxes" aria-label={words.boxes}>
          <ul>
            {boxes.map((each) => (
              <li key={each.id}>
                <a href={`#/${each.id}`} class={each.id === id ? "stamp" : ""} aria-current={each.id === id ? "page" : undefined}>
                  <span>{each.name}</span>
                  <span>{each.events}</span>
                </a>
              </li>
            ))}
          </ul>
          <a class="button bare" href="#/new">
            <Icon name="plus" />
            {words.newBox}
          </a>
          <button
            type="button"
            class="button bare"
            onClick={async () => {
              await call("logout", { method: "POST" });
              location.reload();
            }}
          >
            <Icon name="exit" />
            {words.signOut}
          </button>
        </nav>
      )}
      <main>
        {creating && (
          <NewBox
            first={boxes.length === 0}
            onCreated={(created) => {
              setBoxes([...boxes, created]);
              go(`/${created.id}`);
            }}
          />
        )}
        {!creating && box && source && (
          <>
            <a class="button bare only-small" href="#/">
              <Icon name="back" />
              {words.boxes}
            </a>
            {view === "settings" ? (
              <Settings
                key={box.id}
                info={box}
                source={source}
                onInfo={update}
                onBack={() => go(`/${box.id}`)}
                onDelete={async () => {
                  await call(`boxes/${box.id}`, { method: "DELETE" });
                  setBoxes(boxes.filter((each) => each.id !== box.id));
                  go("/");
                }}
              />
            ) : (
              <>
                <BoxHead info={box} onSettings={() => go(`/${box.id}/settings`)} />
                <Workbench
                  key={box.id}
                  source={source}
                  info={box}
                  onInfo={update}
                  selected={view ? Number(view) || null : null}
                  onSelect={select}
                  onSettings={() => go(`/${box.id}/settings`)}
                />
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}

const TEMP = "hookbox-temp";

/** A temporary box. What opens it travels after the #, which never reaches the server. */
function Trial() {
  const say = useSay();
  const words = useWords();
  const [handle = "", view] = useHash().split("/");
  const [id, token] = handle.split(".");
  const [info, setInfo] = useState<BoxInfo | null>(null);
  const [gone, setGone] = useState(false);
  const [problem, setProblem] = useState("");
  // The connection depends on which box it is, not on its counters.
  const source = useMemo(() => (info && token ? remote(info, token) : null), [info?.id, token]);

  const borrow = useCallback(async () => {
    setGone(false);
    setProblem("");
    try {
      const { token, box } = await call<{ token: string; box: BoxInfo }>("temp", { method: "POST" });
      localStorage.setItem(TEMP, `${box.id}.${token}`);
      location.replace(`#${box.id}.${token}`);
    } catch (reason) {
      setProblem((reason as Error).message);
    }
  }, []);

  useEffect(() => {
    if (!id || !token) {
      const saved = localStorage.getItem(TEMP);
      if (saved) location.replace(`#${saved}`);
      else void borrow();
      return;
    }
    call<BoxInfo>(`temp/${id}`, { token }).then(setInfo, (reason) => {
      if (reason instanceof Failure && reason.status === 404) {
        if (localStorage.getItem(TEMP) === handle) localStorage.removeItem(TEMP);
        setGone(true);
      } else setProblem(reason.message);
    });
  }, [id, token, handle, borrow]);

  const select = useCallback((n: number | null, automatic?: boolean) => go(`${handle}${n === null ? "" : `/${n}`}`, automatic), [handle]);

  if (gone || problem) {
    return (
      <div class="waiting">
        <h1 class="title">{gone ? words.gone : say(problem)}</h1>
        <div class="actions">
          <button type="button" class="button stamp" onClick={borrow}>
            {words.another}
            <Icon name="arrow" />
          </button>
          <a class="button bare" href="/#install">
            {words.install}
          </a>
        </div>
      </div>
    );
  }
  if (!info || !source || info.id !== id) return null;
  const hours = Math.ceil(((info.expires ?? 0) - Date.now()) / 3600_000);
  return (
    <div class="panel alone">
      <main>
        {view === "settings" ? (
          <Settings info={info} source={source} onInfo={setInfo} onBack={() => select(null)} />
        ) : (
          <>
            <BoxHead info={info} onSettings={() => go(`${handle}/settings`)}>
              <span class="soft">{words.temporaryLeft(hours)}</span>
            </BoxHead>
            <Workbench
              key={info.id}
              source={source}
              info={info}
              onInfo={setInfo}
              selected={view ? Number(view) || null : null}
              onSelect={select}
              onSettings={() => go(`${handle}/settings`)}
              onGone={() => setGone(true)}
            />
          </>
        )}
      </main>
    </div>
  );
}

export function App({ trial }: { trial: boolean }) {
  const [lang, setLang] = useState(firstLang);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const choose = (next: Lang) => {
    localStorage.setItem("hookbox-lang", next);
    setLang(next);
  };
  return (
    <LangContext.Provider value={lang}>
      <Top lang={lang} onLang={choose} />
      {trial ? <Trial /> : <Panel />}
    </LangContext.Provider>
  );
}
