import type { BoxInfo, EventDetail, EventSummary, Send, SignedProvider, ViewerMessage } from "../shared/types.ts";

export class Failure extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function call<T>(path: string, init: { method?: string; body?: unknown; token?: string } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (init.token) headers.authorization = `Bearer ${init.token}`;
  if (init.body) headers["content-type"] = "application/json";
  const response = await fetch(`/api/${path}`, { method: init.method ?? "GET", headers, ...(init.body ? { body: JSON.stringify(init.body) } : {}) });
  const value = await response.json().catch(() => ({}));
  if (!response.ok) throw new Failure(response.status, value.error ?? `HTTP ${response.status}`);
  return value;
}

export type Changes = Partial<Pick<BoxInfo, "name" | "provider" | "status" | "reply" | "verifyToken"> & { secret: string }>;

/** Where a box comes from: the server or the sample on the site. */
export interface Source {
  /** What the terminal needs after --box. */
  handle: string;
  info(): Promise<BoxInfo>;
  list(before: number | null, search: string): Promise<{ events: EventSummary[]; more: boolean }>;
  detail(n: number): Promise<EventDetail>;
  send(n: number, to: string): Promise<Send | null>;
  sample(provider: SignedProvider): Promise<void>;
  remove(n: number): Promise<void>;
  clear(): Promise<void>;
  change(changes: Changes): Promise<BoxInfo>;
  download(n: number): Promise<Blob>;
  /** `open` says whether the connection is alive. Returns how to stop. */
  watch(heard: (message: ViewerMessage) => void, open: (alive: boolean) => void): () => void;
}

export function remote(info: BoxInfo, token?: string): Source {
  const base = token ? `temp/${info.id}` : `boxes/${info.id}`;
  const ask = <T>(path = "", init: { method?: string; body?: unknown } = {}) => call<T>(`${base}${path}`, { ...init, ...(token ? { token } : {}) });
  return {
    handle: token ? `${info.id}.${token}` : /^[\w-]+$/.test(info.name) ? info.name : info.id,
    info: () => ask(),
    list: (before, search) => ask(`/events?${new URLSearchParams({ ...(before ? { before: String(before) } : {}), ...(search ? { q: search } : {}) })}`),
    detail: (n) => ask(`/events/${n}`),
    send: async (n, to) => {
      const send = await ask<Send | { ok: true }>(`/events/${n}/send`, { method: "POST", body: { to } });
      return "id" in send ? send : null;
    },
    sample: async (provider) => {
      await ask("/sample", { method: "POST", body: { provider } });
    },
    remove: async (n) => {
      await ask(`/events/${n}`, { method: "DELETE" });
    },
    clear: async () => {
      await ask("/events", { method: "DELETE" });
    },
    change: (changes) => ask("", { method: "PATCH", body: changes }),
    download: async (n) => {
      const response = await fetch(`/api/${base}/events/${n}/body`, token ? { headers: { authorization: `Bearer ${token}` } } : {});
      if (!response.ok) throw new Failure(response.status, `HTTP ${response.status}`);
      return response.blob();
    },
    watch: (heard, open) => {
      let socket: WebSocket | undefined;
      let timer: ReturnType<typeof setTimeout>;
      let wait = 1000;
      let stopped = false;
      const connect = () => {
        const address = `${location.origin.replace(/^http/, "ws")}/api/${base}/live?as=view`;
        socket = token ? new WebSocket(address, ["hookbox", token]) : new WebSocket(address);
        socket.onopen = () => {
          wait = 1000;
          open(true);
        };
        socket.onmessage = (event) => {
          if (event.data !== "pong") heard(JSON.parse(event.data));
        };
        socket.onclose = () => {
          if (stopped) return;
          open(false);
          timer = setTimeout(connect, wait);
          wait = Math.min(wait * 2, 30_000);
        };
      };
      connect();
      const pulse = setInterval(() => socket?.readyState === WebSocket.OPEN && socket.send("ping"), 30_000);
      return () => {
        stopped = true;
        clearTimeout(timer);
        clearInterval(pulse);
        socket?.close();
      };
    },
  };
}
