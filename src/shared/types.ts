export const PROVIDERS = ["any", "stripe", "github", "shopify", "meta"] as const;
export type Provider = (typeof PROVIDERS)[number];
export type SignedProvider = Exclude<Provider, "any">;

/** `unchecked` means there is no secret to check with. */
export type SignatureState = "valid" | "invalid" | "missing" | "unchecked";
export type SignatureReason = "mismatch" | "expired" | "malformed";

export interface Verdict {
  state: SignatureState;
  reason?: SignatureReason;
}

export type HeaderList = [name: string, value: string][];

export interface BoxSettings {
  name: string;
  provider: Provider;
  /** What the sender gets back. */
  status: number;
  reply: string;
}

export interface BoxInfo extends BoxSettings {
  id: string;
  url: string;
  created: number;
  /** Only temporary boxes have one. */
  expires?: number;
  hasSecret: boolean;
  /** Meta sends it back when you register the address. */
  verifyToken: string;
  events: number;
  last?: number;
  /** Terminals connected with `hookbox forward`. */
  listeners: number;
}

export interface EventSummary {
  n: number;
  at: number;
  method: string;
  path: string;
  query: string;
  label: string;
  provider: Provider;
  size: number;
  signature: Verdict;
  /** Status of the last resend: 0 when it did not reach the destination. */
  lastSend?: number;
}

export interface Send {
  id: number;
  n: number;
  at: number;
  target: string;
  via: "url" | "cli";
  /** 0 when the destination could not be reached. */
  status: number;
  ms: number;
  reply: string;
  /** Stripe rejects old signatures, so late resends carry a new one. */
  resigned: boolean;
}

export interface EventDetail extends EventSummary {
  headers: HeaderList;
  /** Base64, or null when it is too large to show: download it instead. */
  body: string | null;
  sends: Send[];
}

/** What a terminal receives for each webhook. */
export interface Delivery {
  t: "deliver";
  n: number;
  at: number;
  label: string;
  signature: Verdict;
  method: string;
  path: string;
  query: string;
  headers: HeaderList;
  /** Base64, or null when it has to be downloaded. */
  body: string | null;
  resigned: boolean;
  /** It was waiting: those are delivered one by one, in order. */
  waited?: boolean;
}

export type ViewerMessage = { t: "event"; event: EventSummary } | { t: "send"; send: Send } | { t: "listeners"; count: number } | { t: "gone" };

export interface DeliveryResult {
  t: "result";
  n: number;
  target: string;
  status: number;
  ms: number;
  reply: string;
  resigned: boolean;
}

export const INLINE_BODY = 512 * 1024;
