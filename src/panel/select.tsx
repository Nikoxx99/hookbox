import { useEffect, useId, useRef, useState } from "preact/hooks";
import { Icon } from "../ui/bits.tsx";

interface Props<T extends string> {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (value: T) => void;
}

export function Select<T extends string>({ label, value, options, onChange }: Props<T>) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const id = useId();
  const chosen = options.findIndex(([option]) => option === value);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => !root.current?.contains(event.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  const show = () => {
    setActive(Math.max(0, chosen));
    setOpen(true);
  };
  const pick = (index: number) => {
    const option = options[index];
    if (option) onChange(option[0]);
    setOpen(false);
  };
  const keys = (event: KeyboardEvent) => {
    const { key } = event;
    if (!["ArrowDown", "ArrowUp", "Home", "End", "Enter", " ", "Escape"].includes(key)) return;
    if (key === "Escape" && !open) return;
    event.preventDefault();
    if (!open) return show();
    if (key === "ArrowDown") setActive(Math.min(options.length - 1, active + 1));
    if (key === "ArrowUp") setActive(Math.max(0, active - 1));
    if (key === "Home") setActive(0);
    if (key === "End") setActive(options.length - 1);
    if (key === "Enter" || key === " ") pick(active);
    if (key === "Escape") setOpen(false);
  };

  return (
    <div class="group">
      <span id={`${id}-label`}>{label}</span>
      <div class="select" ref={root}>
        <button
          type="button"
          class="field"
          role="combobox"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-labelledby={`${id}-label ${id}-value`}
          aria-activedescendant={open ? `${id}-${active}` : undefined}
          onClick={() => (open ? setOpen(false) : show())}
          onKeyDown={keys}
          onBlur={() => setOpen(false)}
        >
          <span id={`${id}-value`}>{options[chosen]?.[1]}</span>
          <Icon name="down" />
        </button>
        {open && (
          <div class="options" role="listbox" id={`${id}-list`} aria-labelledby={`${id}-label`}>
            {options.map(([option, text], index) => (
              // biome-ignore lint/a11y/useKeyWithClickEvents: the button above handles the keyboard
              // biome-ignore lint/a11y/useFocusableInteractive: focus stays on the button, as the combobox pattern asks
              <div
                key={option}
                id={`${id}-${index}`}
                role="option"
                aria-selected={option === value}
                class={index === active ? "active" : ""}
                onPointerDown={(event) => event.preventDefault()}
                onPointerMove={() => setActive(index)}
                onClick={() => pick(index)}
              >
                {text}
                {option === value && <Icon name="check" />}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
