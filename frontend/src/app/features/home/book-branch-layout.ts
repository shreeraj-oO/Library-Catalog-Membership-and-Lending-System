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
  anchorX: number;
  anchorY: number;
  anchorDeg: number;
  anchorRadius: number;
  stiffness: number;
  damping: number;
  swaySign: number;
  glyphs: BranchGlyph[];
}

export interface ViewportWallBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface BranchLayoutResult {
  items: BranchItem[];
  totalBooks: number;
  shownBooks: number;
  hiddenCount: number;
  maxBranches: number;
  batchIndex: number;
  batchCount: number;
}

/** Hard cap: up to 15 books visible per organic canopy batch (asymmetric left/right spread) */
export const MAX_BRANCH_BOOKS = 15;

const CENTER_X = 500;
const CENTER_Y = 500;

const DEFAULT_WALLS: ViewportWallBounds = {
  minX: -540,
  maxX: 1540,
  minY: 50,
  maxY: 960,
};

/** Real measured outer bark radii of tree-ring.webp (1000x1000 space) */
function barkRadiusAt(deg: number): number {
  const norm = ((deg % 360) + 360) % 360;
  const samples: [number, number][] = [
    [16, 466.3],
    [26, 460.8],
    [40, 462.0],
    [140, 466.0],
    [154, 471.7],
    [164, 473.6],
    [180, 462.0],
    [196, 448.9],
    [204, 436.8],
    [216, 452.0],
    [240, 461.5],
    [250, 454.5],
    [260, 464.9],
    [270, 482.1],
    [322, 464.0],
    [334, 467.6],
    [344, 465.0],
    [0, 468.0],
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

const BRANCH_COLORS = [
  '#0a302b', // abyssal spruce
  '#195a50', // pine cyan
  '#1e4850', // fjord teal
  '#286959', // mossy cyan-green
  '#123d37', // deep hemlock
  '#2b5f65', // aged slate verdigris
  '#0e4b43', // bottle teal
  '#32685a', // coastal lichen
  '#15463e', // dark fir
  '#25595f', // storm teal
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

/** Smooth C1 hyperbolic deflection so branches bend along the live viewport walls */
function deflectAlongWalls(
  pt: Vec2,
  side: 'left' | 'right',
  isUpper: boolean,
  walls: ViewportWallBounds,
): Vec2 {
  const dir = side === 'right' ? 1 : -1;
  const bendDirY = isUpper ? -1 : 1;
  const softX = Math.max(36, Math.min(76, (walls.maxX - walls.minX) * 0.045));
  const softY = 48;

  let x = pt.x;
  let y = pt.y;

  if (side === 'right' && x > walls.maxX - softX) {
    const startX = walls.maxX - softX;
    const pen = x - startX;
    const bentX = startX + softX * Math.tanh(pen / (softX * 1.12));
    const lost = x - bentX;
    x = bentX;
    y += bendDirY * lost * 1.02;
  } else if (side === 'left' && x < walls.minX + softX) {
    const startX = walls.minX + softX;
    const pen = startX - x;
    const bentX = startX - softX * Math.tanh(pen / (softX * 1.12));
    const lost = bentX - x;
    x = bentX;
    y += bendDirY * lost * 1.02;
  }

  if (y < walls.minY + softY) {
    const startY = walls.minY + softY;
    const pen = startY - y;
    const bentY = startY - softY * Math.tanh(pen / (softY * 1.15));
    const lost = bentY - y;
    y = bentY;
    x -= dir * lost * 0.85;
  } else if (y > walls.maxY - softY) {
    const startY = walls.maxY - softY;
    const pen = y - startY;
    const bentY = startY + softY * Math.tanh(pen / (softY * 1.15));
    const lost = y - bentY;
    y = bentY;
    x -= dir * lost * 0.85;
  }

  return { x, y };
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
  let start = polar(slot.angleDeg, realBarkR + 11);
  let anchorDeg = slot.angleDeg;
  let anchorRadius = realBarkR;

  if (slot.forkFrom && computedCurves[slot.forkFrom.slotIdx]) {
    const parent = computedCurves[slot.forkFrom.slotIdx]!;
    const pt = cubicPoint(parent.p0, parent.p1, parent.p2, parent.p3, slot.forkFrom.t);
    start = { x: pt.x + slot.forkFrom.offsetX, y: pt.y + slot.forkFrom.offsetY };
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
        ? Math.max(-525, Math.min(-100, endX))
        : Math.min(1525, Math.max(1100, endX)),
    y: Math.max(115, Math.min(895, endY)),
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
 * Pure typographic organic branches hugged against the real bark contour.
 * Supports up to MAX_BRANCH_BOOKS (15) books at once in a natural asymmetric
 * layout (8 right, 7 left), preserving longest-first sorting within the active
 * batch and supporting deterministic batch cycling across > 15 books.
 */
export function buildBookBranchLayout(
  books: Book[],
  walls: ViewportWallBounds = DEFAULT_WALLS,
  requestedBatch = 0,
): BranchLayoutResult {
  const validBooks = books.filter((b) => b.title.trim().length > 0);
  const batchCount = Math.max(1, Math.ceil(validBooks.length / MAX_BRANCH_BOOKS));
  const batchIndex = ((requestedBatch % batchCount) + batchCount) % batchCount;

  // Preserve original longest-first sorting across the catalogue, then pick the active batch
  const sortedAll = [...validBooks].sort((a, b) => b.title.length - a.title.length);
  const start = batchIndex * MAX_BRANCH_BOOKS;
  let activeSlice = sortedAll.slice(start, start + MAX_BRANCH_BOOKS);
  if (activeSlice.length === 0 && sortedAll.length > 0) {
    activeSlice = sortedAll.slice(0, MAX_BRANCH_BOOKS);
  }
  // Keep longest titles on primary boughs inside the active batch as well
  activeSlice.sort((a, b) => b.title.length - a.title.length);

  // Asymmetric organic canopy: 8 right slots + 7 left slots = 15 max.
  // First 4 per side match the proven clean layout for smaller catalogues.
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
    // Extended asymmetric outer canopy (slots 4–7 on right)
    { side: 'right', angleDeg: 356, length: 310, bendY: -4, sWave: 28, depth: 0 },
    {
      side: 'right',
      angleDeg: 322,
      length: 295,
      bendY: -78,
      sWave: -24,
      depth: 1,
      forkFrom: { slotIdx: 0, t: 0.22, offsetX: -12, offsetY: -78 },
    },
    {
      side: 'right',
      angleDeg: 40,
      length: 270,
      bendY: 76,
      sWave: 24,
      depth: 1,
      forkFrom: { slotIdx: 1, t: 0.26, offsetX: -10, offsetY: 78 },
    },
    {
      side: 'right',
      angleDeg: 4,
      length: 215,
      bendY: 10,
      sWave: -20,
      depth: 2,
      forkFrom: { slotIdx: 4, t: 0.56, offsetX: 28, offsetY: -58 },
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
    // Extended asymmetric outer canopy (slots 4–6 on left)
    { side: 'left', angleDeg: 180, length: 300, bendY: 4, sWave: -28, depth: 0 },
    {
      side: 'left',
      angleDeg: 216,
      length: 285,
      bendY: -82,
      sWave: 24,
      depth: 1,
      forkFrom: { slotIdx: 0, t: 0.24, offsetX: 10, offsetY: -80 },
    },
    {
      side: 'left',
      angleDeg: 140,
      length: 260,
      bendY: 78,
      sWave: -22,
      depth: 1,
      forkFrom: { slotIdx: 1, t: 0.24, offsetX: 10, offsetY: 78 },
    },
  ];

  // Fill asymmetrically (right gets even indices + the 15th book)
  const rightBooks: Book[] = [];
  const leftBooks: Book[] = [];
  for (let i = 0; i < activeSlice.length; i++) {
    if (i % 2 === 0 && rightBooks.length < rightSlots.length) {
      rightBooks.push(activeSlice[i]);
    } else if (leftBooks.length < leftSlots.length) {
      leftBooks.push(activeSlice[i]);
    } else if (rightBooks.length < rightSlots.length) {
      rightBooks.push(activeSlice[i]);
    }
  }

  const items: BranchItem[] = [];
  let colorIdx = 0;

  const populate = (side: 'left' | 'right', list: Book[], slots: BranchSlot[]) => {
    const curves: ({ p0: Vec2; p1: Vec2; p2: Vec2; p3: Vec2 } | null)[] = slots.map(() => null);

    for (let i = 0; i < list.length && i < slots.length; i++) {
      const book = list[i];
      const slot = slots[i];
      const isUpper = slot.angleDeg > 180 && slot.angleDeg < 360;
      const curve = buildCurveForSlot(slot, curves);
      curves[i] = curve;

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

      const usableLen = totalLen * 0.92;
      const startPad = side === 'right' ? totalLen * 0.02 : totalLen * 0.06;
      const stepUnit = usableLen / weightSum;
      const densityScale = activeSlice.length > 10 ? 0.9 : 1;
      const baseFont = Math.max(15.5, Math.min(30, stepUnit * 1.48 * tightScaleFor(walls) * densityScale));

      interface RawSlot {
        ch: string;
        ci: number;
        t: number;
        pt: Vec2;
      }
      const rawSlots: RawSlot[] = [];
      let cursor = startPad;

      for (let ci = 0; ci < chars.length; ci++) {
        const ch = chars[ci];
        const w = weights[ci] * stepUnit;
        const centerDist = cursor + w * 0.5;
        cursor += w;
        const t = tAtDistance(arcTable, centerDist);
        const freePt = cubicPoint(drawCurve.p0, drawCurve.p1, drawCurve.p2, drawCurve.p3, t);
        const bentPt = deflectAlongWalls(freePt, side, isUpper, walls);
        if (ch !== ' ') {
          rawSlots.push({ ch, ci, t, pt: bentPt });
        }
      }

      const glyphs: BranchGlyph[] = [];
      const ts = tightScaleFor(walls);
      for (let k = 0; k < rawSlots.length; k++) {
        const cur = rawSlots[k];
        const prev = rawSlots[Math.max(0, k - 1)].pt;
        const next = rawSlots[Math.min(rawSlots.length - 1, k + 1)].pt;
        let dx = next.x - prev.x;
        let dy = next.y - prev.y;
        if (Math.hypot(dx, dy) < 0.1) {
          dx = side === 'right' ? 1 : -1;
          dy = 0;
        }
        let angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
        if (angleDeg > 90) angleDeg -= 180;
        if (angleDeg < -90) angleDeg += 180;

        const barkProximity = side === 'right' ? 1 - cur.t : cur.t;
        const seed = (book.bookId ?? i + 1) * 97 + cur.ci * 31;

        const tanLen = Math.hypot(dx, dy) || 1;
        const nx = -dy / tanLen;
        const ny = dx / tanLen;
        const waveOffset =
          (Math.sin(cur.ci * 0.85 + i * 1.7) * 3.8 + seededUnit(seed) * 2.2) * ts;
        const microRot = seededUnit(seed + 19) * 6.0 + Math.cos(cur.ci * 0.9) * 3.2;

        const fontSize = Math.round(baseFont * (0.82 + barkProximity * 0.34) * 10) / 10;
        const fontWeight = barkProximity > 0.6 ? 700 : barkProximity > 0.28 ? 600 : 500;
        const opacity = Math.round((0.78 + barkProximity * 0.22) * 100) / 100;

        glyphs.push({
          key: `g-${book.bookId ?? i}-${cur.ci}`,
          char: cur.ch,
          x: cur.pt.x + nx * waveOffset,
          y: cur.pt.y + ny * waveOffset,
          rotation: Math.round((angleDeg + microRot) * 10) / 10,
          fontSize,
          fontWeight,
          opacity,
        });
      }

      const color = BRANCH_COLORS[colorIdx % BRANCH_COLORS.length];
      colorIdx++;

      const stiffness = slot.depth === 0 ? 54 + (i % 2) * 10 : slot.depth === 1 ? 40 + (i % 2) * 6 : 32;
      const damping = slot.depth === 0 ? 7.4 : slot.depth === 1 ? 5.6 : 4.8;
      const swaySign = side === 'right' ? (isUpper ? -1 : 1) : isUpper ? 1 : -1;
      const deflectedAnchor = deflectAlongWalls(
        { x: curve.anchorX, y: curve.anchorY },
        side,
        isUpper,
        walls,
      );

      items.push({
        bookId: book.bookId ?? colorIdx,
        book,
        side,
        label,
        color,
        fontStyle: i % 2 === 1 ? 'italic' : 'normal',
        depth: slot.depth,
        anchorX: deflectedAnchor.x,
        anchorY: deflectedAnchor.y,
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
    batchIndex,
    batchCount,
  };
}

function tightScaleFor(walls: ViewportWallBounds): number {
  const availSide = Math.max(80, Math.min(0 - walls.minX, walls.maxX - 1000));
  return Math.max(0.74, Math.min(1, availSide / 320));
}
