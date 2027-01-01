import type { BoxInfo, EventDetail, EventSummary, Provider, Send } from "../shared/types.ts";
import { load, PUBLIC_SITE, type Saved, Stop, save } from "./config.ts";

async function call<T>(site: string, path: string, token: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${site}/api/${path}`, {
      method: init.method ?? "GET",
      headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(init.body ? { "content-type": "application/json" } : {}) },
      ...(init.body ? { body: JSON.stringify(init.body) } : {}),
    });
  } catch (error) {
    throw new Stop(`${site} does not answer (${reasonOf(error)}).`);
  }
  const text = await response.text();
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Stop(`${site} is not a Hookbox (HTTP ${response.status}).`);
  }
  if (response.status === 401) throw new Stop(`${site} does not accept the key. Run: hookbox login ${site}`);
  if (!response.ok) throw new Stop((value as { error?: string }).error ?? `${site} answered ${response.status}.`);
  return value as T;
}

export function reasonOf(error: unknown): string {
  const cause = error instanceof Error && error.cause ? error.cause : error;
  const { code, message } = cause as { code?: string; message?: string };
  return code || message || String(cause);
}

/** One box seen from the terminal, yours or temporary. */
export class BoxClient {
  readonly site: string;
  readonly token: string;
  readonly base: string;
  info: BoxInfo;

  constructor(site: string, token: string, base: string, info: BoxInfo) {
    this.site = site;
    this.token = token;
    this.base = base;
    this.info = info;
  }

  get temporary() {
    return this.info.expires !== undefined;
  }

  events(search = "") {
    return call<{ events: EventSummary[]; more: boolean }>(this.site, `${this.base}/events?q=${encodeURIComponent(search)}`, this.token);
  }

  event(n: number) {
    return call<EventDetail>(this.site, `${this.base}/events/${n}`, this.token);
  }

  send(n: number, to: string) {
    return call<Send>(this.site, `${this.base}/events/${n}/send`, this.token, { method: "POST", body: { to } });
  }

  async body(n: number): Promise<Uint8Array> {
    const response = await fetch(`${this.site}/api/${this.base}/events/${n}/body`, { headers: { authorization: `Bearer ${this.token}` } });
    if (!response.ok) throw new Stop(`The body of webhook ${n} could not be downloaded (HTTP ${response.status}).`);
    return new Uint8Array(await response.arrayBuffer());
  }

  /** Receives webhooks as they arrive, or only the one in `only`. */
  listen({ missed = false, only = 0 }): WebSocket {
    const address = `${this.site.replace(/^http/, "ws")}/api/${this.base}/live?as=forward${missed ? "&missed=1" : ""}${only ? `&only=${only}` : ""}`;
    // Node accepts headers here; browsers do not, and the types describe browsers.
    return new WebSocket(address, { headers: { authorization: `Bearer ${this.token}` } } as unknown as string[]);
  }
}

export interface Owner {
  url: string;
  key: string;
}

export function owner(saved: Saved = load()): Owner | null {
  return saved.url && saved.key ? { url: saved.url, key: saved.key } : null;
}

export const listBoxes = async ({ url, key }: Owner) => (await call<{ boxes: BoxInfo[] }>(url, "boxes", key)).boxes;

export const createBox = ({ url, key }: Owner, name: string, provider: Provider, secret?: string) =>
  call<BoxInfo>(url, "boxes", key, { method: "POST", body: { name, provider, ...(secret ? { secret } : {}) } });

/** The box the command refers to: the one named, the only one there is, or a temporary one. */
export async function findBox(name: string | undefined): Promise<BoxClient> {
  const saved = load();
  const borrowed = /^([a-z0-9]{16})\.([a-z0-9]{32})$/.exec(name ?? "");
  if (borrowed?.[1] && borrowed[2]) {
    const [, id, token] = borrowed;
    return new BoxClient(tempSite(), token, `temp/${id}`, await call<BoxInfo>(tempSite(), `temp/${id}`, token));
  }
  const mine = owner(saved);
  if (!mine) {
    if (name) throw new Stop("--box chooses between the boxes of your own Hookbox. Run hookbox login or hookbox deploy first.");
    return temporaryBox(saved);
  }
  const open = (info: BoxInfo) => new BoxClient(mine.url, mine.key, `boxes/${info.id}`, info);
  const boxes = await listBoxes(mine);
  if (name) {
    const found = boxes.find((box) => box.id === name) ?? boxes.find((box) => box.name.toLowerCase() === name.toLowerCase());
    if (!found)
      throw new Stop(`There is no box called "${name}". ${boxes.length ? `You have: ${boxes.map((box) => box.name).join(", ")}.` : "Run: hookbox new <name>"}`);
    return open(found);
  }
  if (boxes.length === 0) return open(await createBox(mine, "first box", "any"));
  if (boxes.length > 1) throw new Stop(`Choose a box with --box. You have: ${boxes.map((box) => box.name).join(", ")}.`);
  return open(boxes[0] as BoxInfo);
}

const tempSite = () => process.env.HOOKBOX_SITE || PUBLIC_SITE;

async function temporaryBox({ temp }: Saved): Promise<BoxClient> {
  const site = tempSite();
  if (temp && temp.site === site && temp.expires > Date.now() + 60_000) {
    try {
      return new BoxClient(site, temp.token, `temp/${temp.id}`, await call<BoxInfo>(site, `temp/${temp.id}`, temp.token));
    } catch {
      // It is gone: borrow another one.
    }
  }
  const { token, box } = await call<{ token: string; box: BoxInfo }>(site, "temp", "", { method: "POST" });
  save({ temp: { site, id: box.id, token, expires: box.expires ?? 0 } });
  return new BoxClient(site, token, `temp/${box.id}`, box);
}
