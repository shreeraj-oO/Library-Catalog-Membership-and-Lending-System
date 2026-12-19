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
  /** Exact real bark attachment anchor in 1000x1000 SVG space */
  anchorX: number;
  anchorY: number;
  anchorDeg: number;
  anchorRadius: number;
  /** Natural spring physics constants (primary boughs stiffer, forks lighter) */
  stiffness: number;
  damping: number;
  swaySign: number;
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

/** Real measured outer bark radii of tree-ring.webp (1000x1000 space) */
function barkRadiusAt(deg: number): number {
  const norm = ((deg % 360) + 360) % 360;
  const samples: [number, number][] = [
    [16, 466.3],
    [26, 460.8],
    [154, 471.7],
    [164, 473.6],
    [196, 448.9],
    [204, 436.8],
    [240, 461.5],
    [250, 454.5],
    [260, 464.9],
    [270, 482.1],
    [334, 467.6],
    [344, 465.0],
  ];
  let best = samples[0];
  let bestDiff = 999;
  for (const s of samples) {
    const diff = Math.abs(((norm - s[0] + 180) % 360) - 180);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = s;
    }
  }
  return best[1];
}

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
  angleDeg: number;
  length: number;
  bendY: number;
  sWave: number;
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

function seededUnit(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

function buildCurveForSlot(
  slot: BranchSlot,
  computedCurves: ({ p0: Vec2; p1: Vec2; p2: Vec2; p3: Vec2 } | null)[],
): {
  p0: Vec2;
  p1: Vec2;
  p2: Vec2;
  p3: Vec2;
  anchorX: number;
  anchorY: number;
  anchorDeg: number;
  anchorRadius: number;
} {
  const dir = slot.side === 'right' ? 1 : -1;
  const realBarkR = barkRadiusAt(slot.angleDeg);
  // Start right against the real measured dark bark crag so branches look genuinely attached!
  let start = polar(slot.angleDeg, realBarkR + 11);
  let anchorDeg = slot.angleDeg;
  let anchorRadius = realBarkR;

  if (slot.forkFrom && computedCurves[slot.forkFrom.slotIdx]) {
    const parent = computedCurves[slot.forkFrom.slotIdx]!;
    const pt = cubicPoint(parent.p0, parent.p1, parent.p2, parent.p3, slot.forkFrom.t);
    start = { x: pt.x + slot.forkFrom.offsetX, y: pt.y + slot.forkFrom.offsetY };
    // Fork rides the parent bough's bark anchor radius/angle cleanly!
    const parentRoot = parent.p0;
    anchorDeg = (Math.atan2(parentRoot.y - CENTER_Y, parentRoot.x - CENTER_X) * 180) / Math.PI;
    anchorRadius = Math.hypot(parentRoot.x - CENTER_X, parentRoot.y - CENTER_Y);
  }

  const rad = (slot.angleDeg * Math.PI) / 180;
  const endX = start.x + Math.cos(rad) * slot.length * 0.9;
  const endY = start.y + Math.sin(rad) * slot.length * 0.48 + slot.bendY;

  const p3: Vec2 = {
    x:
      slot.side === 'left'
        ? Math.max(-505, Math.min(-110, endX))
        : Math.min(1505, Math.max(1110, endX)),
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
    y: start.y + dy * 0.78 + slot.sWave * 0.6 * dir,
  };

  return {
    p0: start,
    p1,
    p2,
    p3,
    anchorX: start.x,
    anchorY: start.y,
    anchorDeg,
    anchorRadius,
  };
}

/**
 * Pure typographic organic branches hugged closely against the real bark contour
 * of tree-ring.webp. Each branch carries its exact bark attachment anchor &
 * spring physics parameters so it moves organically with the breathing log.
 */
export function buildBookBranchLayout(books: Book[]): BranchLayoutResult {
  const validBooks = books.filter((b) => b.title.trim().length > 0);
  const capped = [...validBooks]
    .sort((a, b) => b.title.length - a.title.length)
    .slice(0, MAX_BRANCH_BOOKS);

  // Pull primary slots closer to the real measured bark edge; Y-forks sprout cleanly outward
  const rightSlots: BranchSlot[] = [
    { side: 'right', angleDeg: 334, length: 410, bendY: -64, sWave: 40, depth: 0 },
    { side: 'right', angleDeg: 26, length: 355, bendY: 62, sWave: -38, depth: 0 },
    {
      side: 'right',
      angleDeg: 14,
      length: 235,
      bendY: 34,
      sWave: -26,
      depth: 1,
      forkFrom: { slotIdx: 0, t: 0.28, offsetX: 12, offsetY: 56 },
    },
    {
      side: 'right',
      angleDeg: 344,
      length: 225,
      bendY: -32,
      sWave: 24,
      depth: 1,
      forkFrom: { slotIdx: 1, t: 0.28, offsetX: 14, offsetY: -56 },
    },
  ];

  const leftSlots: BranchSlot[] = [
    { side: 'left', angleDeg: 204, length: 395, bendY: -62, sWave: 40, depth: 0 },
    { side: 'left', angleDeg: 154, length: 350, bendY: 60, sWave: -38, depth: 0 },
    {
      side: 'left',
      angleDeg: 166,
      length: 230,
      bendY: 38,
      sWave: 26,
      depth: 1,
      forkFrom: { slotIdx: 0, t: 0.28, offsetX: -12, offsetY: 56 },
    },
    {
      side: 'left',
      angleDeg: 196,
      length: 220,
      bendY: -32,
      sWave: -24,
      depth: 1,
      forkFrom: { slotIdx: 1, t: 0.28, offsetX: -14, offsetY: -56 },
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

      const weights = chars.map((ch) => {
        if (ch === ' ') return 0.54;
        if (/[iljtfr.,'!-]/i.test(ch)) return 0.58;
        if (/[MWmw]/.test(ch)) return 1.32;
        if (/[A-Z]/.test(ch)) return 1.12;
        return 0.9;
      });
      const weightSum = weights.reduce((a, b) => a + b, 0) || 1;

      // Right side starts right at the bark (2%); left side ends right at the bark (98%)
      const usableLen = totalLen * 0.92;
      const startPad = side === 'right' ? totalLen * 0.02 : totalLen * 0.06;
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

        const barkProximity = side === 'right' ? 1 - t : t;
        const seed = (book.bookId ?? i + 1) * 97 + ci * 31;

        const tanLen = Math.hypot(tan.x, tan.y) || 1;
        const nx = -tan.y / tanLen;
        const ny = tan.x / tanLen;
        const waveOffset = Math.sin(ci * 0.85 + i * 1.7) * 4.6 + seededUnit(seed) * 2.8;
        const microRot = seededUnit(seed + 19) * 7.5 + Math.cos(ci * 0.9) * 4.0;

        const fontSize = Math.round(baseFont * (0.82 + barkProximity * 0.36) * 10) / 10;
        const fontWeight = barkProximity > 0.6 ? 700 : barkProximity > 0.28 ? 600 : 500;
        const opacity = Math.round((0.78 + barkProximity * 0.22) * 100) / 100;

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

      // Primary limbs are stiffer & heavier; forked twigs trail slightly with looser whip
      const stiffness = slot.depth === 0 ? 54 + (i % 2) * 10 : 38 + (i % 2) * 8;
      const damping = slot.depth === 0 ? 7.4 : 5.4;
      const isUpper = slot.angleDeg > 180 && slot.angleDeg < 360;
      const swaySign = side === 'right' ? (isUpper ? -1 : 1) : isUpper ? 1 : -1;

      items.push({
        bookId: book.bookId ?? colorIdx,
        book,
        side,
        label,
        color,
        fontStyle: i % 2 === 1 ? 'italic' : 'normal',
        depth: slot.depth,
        anchorX: curve.anchorX,
        anchorY: curve.anchorY,
        anchorDeg: curve.anchorDeg,
        anchorRadius: curve.anchorRadius,
        stiffness,
        damping,
        swaySign,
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
