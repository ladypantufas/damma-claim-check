// DAMMA mosaic (14/12/2026, Bianca): the checkerboard of squares and quarter circles from the
// DAMMA identity board, redrawn from scratch for this repo. Each cell is a 100 x 100 square with a
// background colour and, optionally, a quarter circle anchored on one corner. Decorative only.

const C = {
  p: "var(--petrol)",
  c: "var(--cream)",
  w: "var(--wine)",
  o: "var(--clay)",
} as const;
type Colour = keyof typeof C;
// [background, shape colour or "-" for a plain square, anchor corner: tl | tr | bl | br]
export type Cell = [Colour, Colour | "-", "tl" | "tr" | "bl" | "br"];

const ANCHOR = { tl: [0, 0], tr: [100, 0], bl: [0, 100], br: [100, 100] } as const;

function quarter(corner: Cell[2]) {
  const [x, y] = ANCHOR[corner];
  // Quarter circle of radius 100 centred on the corner, clipped to the cell.
  const sx = x === 0 ? 100 : 0;
  const ey = y === 0 ? 100 : 0;
  const sweep = (x === 0) === (y === 0) ? 1 : 0;
  return `M${x},${y} L${sx},${y} A100,100 0 0 ${sweep} ${x},${ey} Z`;
}

export const HERO_MOSAIC: Cell[][] = [
  [["p", "c", "br"], ["c", "p", "bl"], ["w", "-", "tl"], ["c", "p", "br"]],
  [["p", "w", "tr"], ["p", "-", "tl"], ["c", "o", "br"], ["w", "o", "tl"]],
  [["c", "-", "tl"], ["p", "o", "tl"], ["w", "c", "tl"], ["c", "w", "tl"]],
  [["p", "c", "tr"], ["w", "-", "tl"], ["c", "p", "tl"], ["o", "c", "br"]],
];

export const SMALL_MOSAIC: Cell[][] = [
  [["w", "c", "br"], ["p", "-", "tl"]],
  [["w", "o", "tr"], ["c", "p", "tl"]],
];

export default function Mosaic({ cells = HERO_MOSAIC, className = "" }: { cells?: Cell[][]; className?: string }) {
  const rows = cells.length;
  const cols = cells[0]?.length ?? 0;
  return (
    <svg viewBox={`0 0 ${cols * 100} ${rows * 100}`} className={className} aria-hidden="true" preserveAspectRatio="xMidYMid slice">
      {cells.map((row, r) =>
        row.map(([bg, shape, corner], c) => (
          <g key={`${r}-${c}`} transform={`translate(${c * 100} ${r * 100})`}>
            <rect width="100" height="100" fill={C[bg]} />
            {shape !== "-" && <path d={quarter(corner)} fill={C[shape]} />}
          </g>
        )),
      )}
    </svg>
  );
}

// Top edge of a report drawn as a sheet of paper: a band of small half circles in wine and clay.
export function SheetEdge() {
  return (
    <svg className="block h-3 w-full" aria-hidden="true">
      <defs>
        <pattern id="damma-edge" width="28" height="12" patternUnits="userSpaceOnUse">
          <rect width="28" height="12" fill="var(--wine)" />
          <path d="M4,12 A6,6 0 0 1 16,12 Z" fill="var(--clay)" />
          <rect x="20" y="0" width="4" height="12" fill="var(--cream)" />
        </pattern>
      </defs>
      <rect width="100%" height="12" fill="url(#damma-edge)" />
    </svg>
  );
}
