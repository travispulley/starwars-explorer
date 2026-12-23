/**
 * Where a planet lies on the standard galaxy map, drawn as the map's own grid:
 * columns C to V, rows 1 to 21, with the planet's square lit.
 */
const COLUMNS = "CDEFGHIJKLMNOPQRSTUV";
const ROWS = 21;
const CELL = 10;

export function parseGridSquare(square: string): { column: number; row: number } | null {
  const match = square.match(/^([A-Z])-(\d{1,2})$/);
  if (!match) return null;
  const column = COLUMNS.indexOf(match[1]!);
  const row = Number(match[2]) - 1;
  return column >= 0 && row >= 0 && row < ROWS ? { column, row } : null;
}

export function GalaxyGrid({ square, name }: { square: string; name: string }) {
  const position = parseGridSquare(square);
  if (!position) return null;

  const width = COLUMNS.length * CELL;
  const height = ROWS * CELL;
  const cx = position.column * CELL + CELL / 2;
  const cy = position.row * CELL + CELL / 2;

  return (
    <figure className="w-44 shrink-0">
      <svg viewBox={`-1 -1 ${width + 2} ${height + 2}`} role="img" aria-label={`${name} is in square ${square} of the galaxy map`} className="w-full">
        {/* The galactic disc, roughly: the map's grid is laid over it. */}
        <ellipse cx={width / 2} cy={height / 2} rx={width * 0.46} ry={height * 0.46} fill="var(--hologram)" opacity="0.07" />
        <ellipse cx={width / 2} cy={height / 2} rx={width * 0.12} ry={height * 0.12} fill="var(--hologram)" opacity="0.12" />
        <g stroke="var(--hologram)" strokeWidth="0.3" opacity="0.3">
          {Array.from({ length: COLUMNS.length + 1 }, (_, i) => (
            <line key={`c${i}`} x1={i * CELL} y1={0} x2={i * CELL} y2={height} />
          ))}
          {Array.from({ length: ROWS + 1 }, (_, i) => (
            <line key={`r${i}`} x1={0} y1={i * CELL} x2={width} y2={i * CELL} />
          ))}
        </g>
        <g stroke="var(--crawl)" strokeWidth="0.4" opacity="0.5">
          <line x1={cx} y1={0} x2={cx} y2={height} />
          <line x1={0} y1={cy} x2={width} y2={cy} />
        </g>
        <rect x={position.column * CELL} y={position.row * CELL} width={CELL} height={CELL} fill="var(--crawl)" />
      </svg>
      <figcaption className="mt-1 text-xs text-muted-foreground">Square {square} of the galaxy map</figcaption>
    </figure>
  );
}
