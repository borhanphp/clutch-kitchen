// Line art for the landing page. Coordinates are rounded so server and client markup match.
const r = (n: number) => Number(n.toFixed(2));
const at = (angle: number, radius: number) => [r(radius * Math.cos(angle)), r(radius * Math.sin(angle))] as const;

function ring(count: number, inner: number, outer: number, spread: number) {
  return Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2;
    const w = (Math.PI / count) * spread;
    const mid = inner + (outer - inner) * 0.55;
    const [x0, y0] = at(a, inner);
    const [x1, y1] = at(a, outer);
    const [c1x, c1y] = at(a - w, mid);
    const [c2x, c2y] = at(a + w, mid);
    return `M${x0} ${y0}Q${c1x} ${c1y} ${x1} ${y1}Q${c2x} ${c2y} ${x0} ${y0}Z`;
  }).join("");
}

const dots = (count: number, radius: number, size: number, shift = 0) =>
  Array.from({ length: count }, (_, i) => {
    const [cx, cy] = at(((i + shift) / count) * Math.PI * 2, radius);
    return <circle key={`${radius}-${i}`} cx={cx} cy={cy} r={size} fill="currentColor" stroke="none" />;
  });

// Alpona: the rice-paste floor drawing made for weddings and Pohela Boishakh.
export function Alpona({ className }: { className?: string }) {
  return (
    <svg viewBox="-300 -300 600 600" className={className} aria-hidden fill="none" stroke="currentColor" strokeWidth="2">
      <circle r="26" />
      <path d={ring(8, 30, 92, 1.5)} />
      <path d={ring(8, 44, 74, 0.9)} fill="currentColor" stroke="none" opacity="0.55" />
      <circle r="104" />
      {dots(32, 116, 3)}
      <circle r="128" />
      <path d={ring(16, 132, 206, 1.5)} />
      <path d={ring(16, 150, 186, 0.8)} fill="currentColor" stroke="none" opacity="0.5" />
      {dots(16, 212, 5, 0.5)}
      <circle r="226" />
      <path d={ring(32, 230, 282, 1.6)} />
      {dots(32, 288, 3.5, 0.5)}
    </svg>
  );
}

// Painted border in the manner of rickshaw panels.
export function RickshawBorder({ id, className }: { id: string; className?: string }) {
  return (
    <svg className={className} width="100%" height="44" aria-hidden>
      <defs>
        <pattern id={id} width="88" height="44" patternUnits="userSpaceOnUse">
          <rect width="88" height="44" fill="#12513b" />
          <rect width="88" height="4" fill="#ffc233" />
          <rect y="40" width="88" height="4" fill="#ffc233" />
          <path d="M44 38C20 34 20 16 24 12c8 2 14 10 20 26Z" fill="#d81f5c" />
          <path d="M44 38C68 34 68 16 64 12c-8 2-14 10-20 26Z" fill="#d81f5c" />
          <path d="M44 38C30 28 34 12 44 6c10 6 14 22 0 32Z" fill="#ff7bab" />
          <path d="M44 38c-5-8-5-16 0-22 5 6 5 14 0 22Z" fill="#fff2dc" />
          <path d="M0 22c8-12 16-10 20-2-6 6-14 8-20 2ZM88 22c-8-12-16-10-20-2 6 6 14 8 20 2Z" fill="#49b37d" />
          <circle cx="0" cy="22" r="6" fill="#ffc233" />
          <circle cx="88" cy="22" r="6" fill="#ffc233" />
          <circle cx="0" cy="22" r="2.5" fill="#c3281b" />
          <circle cx="88" cy="22" r="2.5" fill="#c3281b" />
        </pattern>
      </defs>
      <rect width="100%" height="44" fill={`url(#${id})`} />
    </svg>
  );
}
