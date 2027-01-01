import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";

/** Worn edges of the ink. Goes once, first thing in the page. */
export function Inks() {
  const inks = [
    ["ink-poster", "0.025 0.0325", 3, 2.4],
    ["ink-1", "0.055 0.085", 7, 3.6],
    ["ink-2", "0.055 0.085", 19, 3.6],
    ["ink-3", "0.055 0.085", 31, 3.6],
  ] as const;
  return (
    <svg class="inks" aria-hidden="true">
      {inks.map(([id, frequency, seed, scale]) => (
        <filter key={id} id={id} x="-8%" y="-25%" width="116%" height="150%" color-interpolation-filters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency={frequency} numOctaves={2} seed={seed} result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale={scale} xChannelSelector="R" yChannelSelector="G" />
        </filter>
      ))}
    </svg>
  );
}

const ICONS = {
  arrow: "M5 12h14M13 6l6 6-6 6",
  back: "M19 12H5M11 6l-6 6 6 6",
  out: "M7 17L17 7M8 7h9v9",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1",
  check: "M4 12l5 5L20 6",
  cross: "M6 6l12 12M18 6L6 18",
  dash: "M6 12h12",
  open: "M12 7v6M12 17v.01",
  send: "M4 12a8 8 0 1 1 3 6.2M4 20v-5h5",
  terminal: "M4 6l6 6-6 6M12 18h8",
  gear: "M4 7h9M19 7h1M4 17h1M11 17h9M13 4v6h3V4zM5 14v6h3v-6z",
  plus: "M12 5v14M5 12h14",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l4 4",
  down: "M6 9l6 6 6-6",
  save: "M12 4v11M7 11l5 5 5-5M4 20h16",
  exit: "M14 4h6v16h-6M4 12h11M11 8l4 4-4 4",
} as const;

export function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

/** The product's mark: a hook. */
export function Mark() {
  return (
    <svg class="mark" viewBox="0 0 32 32" aria-hidden="true">
      <path fill="var(--ink)" d="M0 0h32v32H0z" />
      <path fill="none" stroke="#0a0a0a" stroke-width="5" d="M20.5 0V19a5.5 5.5 0 0 1-11 0V14" />
    </svg>
  );
}

export function Copy({ text, label, done, children }: { text: string; label: string; done: string; children?: ComponentChildren }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1600);
  };
  return (
    <div class="copy">
      <code>{children ?? text}</code>
      <button type="button" data-copy={text} data-done={done} onClick={copy}>
        <Icon name={copied ? "check" : "copy"} />
        <span>{copied ? done : label}</span>
      </button>
    </div>
  );
}
