import { Book } from '../../core/models/library.models';

export interface BranchGlyph {
  key: string;
  char: string;
  x: number;
  y: number;
  rotation: number;
  fontSize: number;
  fontWeight: number;
  opacity: number;
}

export interface BranchItem {
  bookId: number;
  book: Book;
  side: 'left' | 'right';
  label: string;
  color: string;
  fontStyle: 'normal' | 'italic';
  depth: number;
  glyphs: BranchGlyph[];
}

export interface BranchLayoutResult {
  items: BranchItem[];
  totalBooks: number;
  shownBooks: number;
  hiddenCount: number;
  maxBranches: number;
}

/** Hard cap so the home ring canopy never overcrowds regardless of catalogue size */
export const MAX_BRANCH_BOOKS = 8;

const CENTER_X = 500;
const CENTER_Y = 500;
const BARK_START_R = 508;

/** Cohesive dark cyan-green / spruce / fjord-teal ink range (distinct shade per book) */
const BRANCH_COLORS = [
  '#0a302b', // abyssal spruce
  '#195a50', // pine cyan
  '#1e4850', // fjord teal
  '#286959', // mossy cyan-green
  '#123d37', // deep hemlock
  '#2b5f65', // aged slate verdigris
  '#0e4b43', // bottle teal
  '#32685a', // coastal lichen
];

interface Vec2 {
  x: number;
  y: number;
}

interface BranchSlot {
  side: 'left' | 'right';
  /** Radial angle off bark (avoids rigid 0°/90°/180°/270° axes) */
  angleDeg: number;
  /** Diagonal outer length along organic curve */
  length: number;
  /** Vertical drift curving away from horizontal */
  bendY: number;
  /** S-curve amplitude making letters flow like living branches */
  sWave: number;
  /** Optional parent slot index + parametric t to fork directly off another book branch */
  forkFrom?: { slotIdx: number; t: number; offsetX: number; offsetY: number };
  depth: number;
}

function polar(deg: number, r: number): Vec2 {
  const rad = (deg * Math.PI) / 180;
  return { x: CENTER_X + Math.cos(rad) * r, y: CENTER_Y + Math.sin(rad) * r };
}

function cubicPoint(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, t: number): Vec2 {
  const u = 1 - t;
  return {
    x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
    y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
  };
}

function cubicTangent(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, t: number): Vec2 {
  const u = 1 - t;
  return {
    x:
      3 * u * u * (p1.x - p0.x) +
      6 * u * t * (p2.x - p1.x) +
      3 * t * t * (p3.x - p2.x),
    y:
      3 * u * u * (p1.y - p0.y) +
      6 * u * t * (p2.y - p1.y) +
      3 * t * t * (p3.y - p2.y),
  };
}

function sampleArcTable(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, steps = 64): number[] {
  const table = [0];
  let prev = p0;
  let total = 0;
  for (let i = 1; i <= steps; i++) {
    const cur = cubicPoint(p0, p1, p2, p3, i / steps);
    total += Math.hypot(cur.x - prev.x, cur.y - prev.y);
    table.push(total);
    prev = cur;
  }
  return table;
}

function tAtDistance(table: number[], dist: number): number {
  const last = table[table.length - 1];
  if (dist <= 0) return 0;
  if (dist >= last) return 1;
  for (let i = 1; i < table.length; i++) {
    if (table[i] >= dist) {
      const span = table[i] - table[i - 1] || 1;
      const frac = (dist - table[i - 1]) / span;
      return (i - 1 + frac) / (table.length - 1);
    }
  }
  return 1;
}

/** Deterministic pseudo-random offset [-1, 1] for subtle organic letter sway */
function seededUnit(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

function buildCurveForSlot(
  slot: BranchSlot,
  computedCurves: ({ p0: Vec2; p1: Vec2; p2: Vec2; p3: Vec2 } | null)[],
): { p0: Vec2; p1: Vec2; p2: Vec2; p3: Vec2 } {
  const dir = slot.side === 'right' ? 1 : -1;
  let start = polar(slot.angleDeg, BARK_START_R);

  if (slot.forkFrom && computedCurves[slot.forkFrom.slotIdx]) {
    const parent = computedCurves[slot.forkFrom.slotIdx]!;
    const pt = cubicPoint(parent.p0, parent.p1, parent.p2, parent.p3, slot.forkFrom.t);
    start = { x: pt.x + slot.forkFrom.offsetX, y: pt.y + slot.forkFrom.offsetY };
  }

  const rad = (slot.angleDeg * Math.PI) / 180;
  const endX = start.x + Math.cos(rad) * slot.length * 0.92;
  const endY = start.y + Math.sin(rad) * slot.length * 0.52 + slot.bendY;

  const p3: Vec2 = {
    x:
      slot.side === 'left'
        ? Math.max(-545, Math.min(-165, endX))
        : Math.min(1545, Math.max(1165, endX)),
    y: Math.max(145, Math.min(860, endY)),
  };

  const dx = p3.x - start.x;
  const dy = p3.y - start.y;
  const p1: Vec2 = {
    x: start.x + dx * 0.34,
    y: start.y + dy * 0.14 - slot.sWave,
  };
  const p2: Vec2 = {
    x: start.x + dx * 0.72,
    y: start.y + dy * 0.78 + slot.sWave * 0.65 * dir,
  };

  return { p0: start, p1, p2, p3 };
}

/**
 * Pure typographic branching layout: zero drawn root lines, zero rigid
 * vertical/horizontal rows. Letters themselves taper, curve diagonally, sway
 * organically, and fork off neighboring titles like growing tree branches.
 * Strictly capped at MAX_BRANCH_BOOKS so the canopy never overcrowds.
 */
export function buildBookBranchLayout(books: Book[]): BranchLayoutResult {
  const validBooks = books.filter((b) => b.title.trim().length > 0);
  const capped = [...validBooks]
    .sort((a, b) => b.title.length - a.title.length)
    .slice(0, MAX_BRANCH_BOOKS);

  // Diagonal, non-horizontal, non-vertical branch slots (max 4 per side = 8 total)
  // Secondary forks branch AWAY from their parent curves into clear Y-forks with zero collision.
  const rightSlots: BranchSlot[] = [
    { side: 'right', angleDeg: 334, length: 455, bendY: -74, sWave: 46, depth: 0 },
    { side: 'right', angleDeg: 26, length: 400, bendY: 72, sWave: -42, depth: 0 },
    {
      side: 'right',
      angleDeg: 16,
      length: 270,
      bendY: 42,
      sWave: -32,
      depth: 1,
      forkFrom: { slotIdx: 0, t: 0.32, offsetX: 16, offsetY: 66 },
    },
    {
      side: 'right',
      angleDeg: 344,
      length: 250,
      bendY: -36,
      sWave: 30,
      depth: 1,
      forkFrom: { slotIdx: 1, t: 0.32, offsetX: 18, offsetY: -66 },
    },
  ];

  const leftSlots: BranchSlot[] = [
    { side: 'left', angleDeg: 204, length: 445, bendY: -72, sWave: 46, depth: 0 },
    { side: 'left', angleDeg: 154, length: 395, bendY: 70, sWave: -42, depth: 0 },
    {
      side: 'left',
      angleDeg: 164,
      length: 260,
      bendY: 46,
      sWave: 30,
      depth: 1,
      forkFrom: { slotIdx: 0, t: 0.32, offsetX: -16, offsetY: 66 },
    },
    {
      side: 'left',
      angleDeg: 196,
      length: 250,
      bendY: -36,
      sWave: -28,
      depth: 1,
      forkFrom: { slotIdx: 1, t: 0.32, offsetX: -18, offsetY: -66 },
    },
  ];

  const rightBooks: Book[] = [];
  const leftBooks: Book[] = [];
  for (let i = 0; i < capped.length; i++) {
    if (i % 2 === 0) rightBooks.push(capped[i]);
    else leftBooks.push(capped[i]);
  }

  const items: BranchItem[] = [];
  let colorIdx = 0;

  const populate = (side: 'left' | 'right', list: Book[], slots: BranchSlot[]) => {
    const curves: ({ p0: Vec2; p1: Vec2; p2: Vec2; p3: Vec2 } | null)[] = slots.map(() => null);

    for (let i = 0; i < list.length && i < slots.length; i++) {
      const book = list[i];
      const slot = slots[i];
      const curve = buildCurveForSlot(slot, curves);
      curves[i] = curve;

      // Always keep reading order left-to-right; left curves run outer -> bark
      const drawCurve =
        side === 'right'
          ? curve
          : { p0: curve.p3, p1: curve.p2, p2: curve.p1, p3: curve.p0 };

      const arcTable = sampleArcTable(drawCurve.p0, drawCurve.p1, drawCurve.p2, drawCurve.p3);
      const totalLen = arcTable[arcTable.length - 1];
      const label = book.title.trim();
      const chars = [...label];

      // Compute natural proportional widths (narrower for i/l/t/space, wider for m/w/caps)
      const weights = chars.map((ch) => {
        if (ch === ' ') return 0.56;
        if (/[iljtfr.,'!-]/i.test(ch)) return 0.58;
        if (/[MWmw]/.test(ch)) return 1.32;
        if (/[A-Z]/.test(ch)) return 1.12;
        return 0.9;
      });
      const weightSum = weights.reduce((a, b) => a + b, 0) || 1;

      // Fit cleanly along 88% of curved span with slight breathing margin
      const usableLen = totalLen * 0.88;
      const startPad = side === 'right' ? totalLen * 0.04 : totalLen * 0.08;
      const stepUnit = usableLen / weightSum;
      const baseFont = Math.max(20, Math.min(31, stepUnit * 1.48));

      const glyphs: BranchGlyph[] = [];
      let cursor = startPad;

      for (let ci = 0; ci < chars.length; ci++) {
        const ch = chars[ci];
        const w = weights[ci] * stepUnit;
        const centerDist = cursor + w * 0.5;
        cursor += w;
        if (ch === ' ') continue;

        const t = tAtDistance(arcTable, centerDist);
        const pt = cubicPoint(drawCurve.p0, drawCurve.p1, drawCurve.p2, drawCurve.p3, t);
        const tan = cubicTangent(drawCurve.p0, drawCurve.p1, drawCurve.p2, drawCurve.p3, t);
        let angleDeg = (Math.atan2(tan.y, tan.x) * 180) / Math.PI;
        if (angleDeg > 90) angleDeg -= 180;
        if (angleDeg < -90) angleDeg += 180;

        // barkProximity = 1 near bark root (thicker/larger), 0 at outer twig tip (slender/delicate)
        const barkProximity = side === 'right' ? 1 - t : t;
        const seed = (book.bookId ?? i + 1) * 97 + ci * 31;

        // Gentle organic perpendicular drift + micro tilt so letters feel naturally branched, not ruled
        const tanLen = Math.hypot(tan.x, tan.y) || 1;
        const nx = -tan.y / tanLen;
        const ny = tan.x / tanLen;
        const waveOffset =
          Math.sin(ci * 0.85 + i * 1.7) * 5.2 + seededUnit(seed) * 3.1;
        const microRot = seededUnit(seed + 19) * 8.5 + Math.cos(ci * 0.9) * 4.5;

        const fontSize = Math.round((baseFont * (0.82 + barkProximity * 0.36)) * 10) / 10;
        const fontWeight = barkProximity > 0.62 ? 700 : barkProximity > 0.3 ? 600 : 500;
        const opacity = Math.round((0.76 + barkProximity * 0.24) * 100) / 100;

        glyphs.push({
          key: `g-${book.bookId ?? i}-${ci}`,
          char: ch,
          x: pt.x + nx * waveOffset,
          y: pt.y + ny * waveOffset,
          rotation: Math.round((angleDeg + microRot) * 10) / 10,
          fontSize,
          fontWeight,
          opacity,
        });
      }

      const color = BRANCH_COLORS[colorIdx % BRANCH_COLORS.length];
      colorIdx++;

      items.push({
        bookId: book.bookId ?? colorIdx,
        book,
        side,
        label,
        color,
        fontStyle: i % 2 === 1 ? 'italic' : 'normal',
        depth: slot.depth,
        glyphs,
      });
    }
  };

  populate('right', rightBooks, rightSlots);
  populate('left', leftBooks, leftSlots);

  return {
    items,
    totalBooks: validBooks.length,
    shownBooks: items.length,
    hiddenCount: Math.max(0, validBooks.length - items.length),
    maxBranches: MAX_BRANCH_BOOKS,
  };
}
