/** The piece that only Hookbox has: a hook with the webhooks it caught. */
const SHAPE = "M424 0V470A154 154 0 0 1 116 470V392L146 236L214 348L162 340V470A108 108 0 0 0 378 470V0Z";

interface Slip {
  x: number;
  y: number;
  turn: number;
  who: string;
  label: string;
  detail: string;
  /** Where the hook passes in front of the paper: above its hole. */
  front: string;
}

const SLIPS: Slip[] = [
  { x: 192, y: 576, turn: -4, who: "SHOPIFY", label: "orders/create", detail: "#1042  $49.00", front: "M112 496H190V586H112Z" },
  { x: 139, y: 452, turn: 5, who: "STRIPE", label: "checkout.paid", detail: "evt_1SkQ  $49.00", front: "M79 392H199V454H79Z" },
];

const WIDTH = 236;
const HEIGHT = 138;

/** Paper torn along the bottom. */
function paper(): string {
  const teeth = 16;
  const step = WIDTH / teeth;
  const edge = Array.from({ length: teeth }, (_, i) => `L${WIDTH / 2 - (i + 0.5) * step} ${HEIGHT - 9}L${WIDTH / 2 - (i + 1) * step} ${HEIGHT}`).join("");
  return `M${-WIDTH / 2} -24H${WIDTH / 2}V${HEIGHT}${edge}Z`;
}

/** Halftone: dots that shrink away from the edge in shadow. */
function dots(): string {
  let path = "";
  const dot = (x: number, y: number, r: number) => {
    path += `M${(x - r).toFixed(1)} ${y.toFixed(1)}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0`;
  };
  const sizes = [4.1, 3.2, 2.2, 1.3];
  for (let y = 6, row = 0; y < 470; y += 9, row++) {
    sizes.forEach((r, i) => {
      dot(420 - i * 9 - (row % 2) * 4.5, y, r);
    });
  }
  for (let angle = 0, row = 0; angle < Math.PI; angle += 0.062, row++) {
    sizes.forEach((r, i) => {
      const radius = 150 - i * 9 - (row % 2) * 4.5;
      dot(270 + Math.cos(angle) * radius, 470 + Math.sin(angle) * radius, r);
    });
  }
  for (let y = 462, row = 0; y > 392; y -= 9, row++) {
    sizes.forEach((r, i) => {
      dot(120 + i * 9 + (row % 2) * 4.5, y, r);
    });
  }
  return path;
}

export function Hook() {
  const left = -WIDTH / 2 + 16;
  return (
    <svg class="hook" viewBox="0 0 520 770" aria-hidden="true">
      <defs>
        <clipPath id="hook-shape">
          <path d={SHAPE} />
        </clipPath>
        <g id="hook-steel">
          <path fill="var(--ink)" d={SHAPE} />
          <path fill="#0a0a0a" d={dots()} clip-path="url(#hook-shape)" />
        </g>
        {SLIPS.map(({ who, front }) => (
          <clipPath key={who} id={`front-${who}`}>
            <path d={front} />
          </clipPath>
        ))}
      </defs>
      <use href="#hook-steel" />
      {SLIPS.map(({ x, y, turn, who, label, detail }, index) => (
        <g key={who}>
          <g class="slip" style={`--wait:${index * 130 + 150}ms;transform-origin:${x}px ${y}px`}>
            <g transform={`translate(${x} ${y}) rotate(${turn})`}>
              <path fill="#f3f0ea" stroke="#0a0a0a" stroke-width="3" d={paper()} />
              <circle r="9" fill="#0a0a0a" />
              <text x={left} y="42" class="slip-who">
                {who}
              </text>
              <text x={left} y="74" class="slip-label">
                {label}
              </text>
              <text x={left} y="102" class="slip-detail">
                {detail}
              </text>
            </g>
          </g>
          <use href="#hook-steel" clip-path={`url(#front-${who})`} />
        </g>
      ))}
    </svg>
  );
}
