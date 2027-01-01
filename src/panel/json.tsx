import type { ComponentChildren } from "preact";
import { indent } from "./indent.ts";

const TOKEN = /("(?:\\.|[^"\\])*")(\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
const COLOR_LIMIT = 100_000;

export function Json({ text }: { text: string }) {
  const pretty = indent(text);
  if (pretty === null || pretty.length > COLOR_LIMIT) return <pre class="json">{pretty ?? text}</pre>;
  const parts: ComponentChildren[] = [];
  let last = 0;
  for (const match of pretty.matchAll(TOKEN)) {
    parts.push(pretty.slice(last, match.index));
    const [whole, quoted, colon] = match;
    if (quoted && colon) parts.push(<span class="k">{quoted}</span>, colon);
    else parts.push(<span class={quoted ? "s" : "v"}>{whole}</span>);
    last = match.index + whole.length;
  }
  parts.push(pretty.slice(last));
  return <pre class="json">{parts}</pre>;
}
