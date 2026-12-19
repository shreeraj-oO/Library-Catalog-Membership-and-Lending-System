import { Book } from '../../core/models/library.models';

export interface DecorativeTwig {
  key: string;
  d: string;
  width: number;
  color: string;
  opacity: number;
}

export interface BranchItem {
  bookId: number;
  book: Book;
  side: 'left' | 'right';
  label: string;
  pathId: string;
  /** Wood branch stroke growing outward from bark/parent fork */
  branchPath: string;
  /** Text curve oriented strictly left-to-right so titles always read upright */
  textPath: string;
  strokeWidth: number;
  color: string;
  fontSize: number;
  fontStyle: 'normal' | 'italic';
  fontWeight: number;
  textOffset: string;
  depth: number;
  /** Unlabelled delicate botanical hairline shoots adding rich tree-branch density */
  subTwigs: DecorativeTwig[];
}

export interface BranchLayoutResult {
  items: BranchItem[];
  ambientTwigs: DecorativeTwig[];
  totalBooks: number;
  shownBooks: number;
}

const CENTER_X = 500;
const CENTER_Y = 500;
const BARK_INNER_R = 468;
const BARK_OUTER_R = 496;

const MAX_BRANCH_BOOKS = 14;

/** Cohesive dark cyan-green / spruce / fjord-teal ink palette (distinct shade per book) */
const BRANCH_COLORS = [
  '#0b332e', // abyssal spruce
  '#195a50', // dark pine cyan
  '#1f4950', // deep fjord teal
  '#266858', // moss cyan-green
  '#133f39', // dark hemlock
  '#2b5f63', // aged slate verdigris
  '#0e4640', // bottle teal
  '#32695b', // deep lichen
];

interface Vec2 {
  x: number;
  y: number;
}

function polar(deg: number, r: number): Vec2 {
  const rad = (deg * Math.PI) / 180;
  return { x: CENTER_X + Math.cos(rad) * r, y: CENTER_Y + Math.sin(rad) * r };
}

function cubicBezierPoint(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, t: number): Vec2 {
  const u = 1 - t;
  return {
    x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
    y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
  };
}

function approxCubicLength(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2): number {
  let total = 0;
  let prev = p0;
  for (let i = 1; i <= 24; i++) {
    const cur = cubicBezierPoint(p0, p1, p2, p3, i / 24);
    total += Math.hypot(cur.x - prev.x, cur.y - prev.y);
    prev = cur;
  }
  return total;
}

function fmt(n: number): string {
  return n.toFixed(1);
}

function toCubicD(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2): string {
  return `M ${fmt(p0.x)} ${fmt(p0.y)} C ${fmt(p1.x)} ${fmt(p1.y)}, ${fmt(p2.x)} ${fmt(p2.y)}, ${fmt(p3.x)} ${fmt(p3.y)}`;
}

function toQuadD(p0: Vec2, cp: Vec2, p2: Vec2): string {
  return `M ${fmt(p0.x)} ${fmt(p0.y)} Q ${fmt(cp.x)} ${fmt(cp.y)}, ${fmt(p2.x)} ${fmt(p2.y)}`;
}

function buildOrganicBranchGeometry(
  side: 'left' | 'right',
  slotAngleDeg: number,
  length: number,
  bendY: number,
  sWave: number,
  isFork: boolean,
  forkStart?: Vec2,
  labelLength = 12,
): {
  p0: Vec2;
  p1: Vec2;
  p2: Vec2;
  p3: Vec2;
  branchPath: string;
  textPath: string;
  arcLen: number;
} {
  const dir = side === 'right' ? 1 : -1;
  const start = forkStart ?? polar(slotAngleDeg, BARK_INNER_R);
  const rad = (slotAngleDeg * Math.PI) / 180;
  const baseDirX = Math.cos(rad);
  const baseDirY = Math.sin(rad);

  // Sweep organically outward with natural upward/downward arch and gentle S-curve
  const reachX = dir * Math.max(length * 0.88, Math.abs(baseDirX) * length);
  const p0 = start;
  const p3: Vec2 = {
    x: isFork ? start.x + reachX : CENTER_X + Math.cos(rad) * BARK_OUTER_R + reachX,
    y: start.y + baseDirY * (length * 0.42) + bendY,
  };

  // Clamp outer tip comfortably inside desktop safe margins
  p3.x = side === 'left' ? Math.max(-520, Math.min(-185, p3.x)) : Math.min(1520, Math.max(1185, p3.x));
  p3.y = Math.max(150, Math.min(865, p3.y));

  const dx = p3.x - p0.x;
  const dy = p3.y - p0.y;
  const p1: Vec2 = {
    x: p0.x + dx * 0.34,
    y: p0.y + dy * 0.22 - sWave,
  };
  const p2: Vec2 = {
    x: p0.x + dx * 0.72,
    y: p0.y + dy * 0.82 + sWave * 0.65,
  };

  const branchPath = toCubicD(p0, p1, p2, p3);
  // Shift the text curve slightly above the wood stem so letters perch organically on top
  const liftY = -10;
  const t0 = { x: p0.x, y: p0.y + liftY };
  const t1 = { x: p1.x, y: p1.y + liftY };
  const t2 = { x: p2.x, y: p2.y + liftY };
  const t3 = { x: p3.x, y: p3.y + liftY };
  // Always orient textPath left-to-right so left-side titles never render upside down!
  const textPath = side === 'right' ? toCubicD(t0, t1, t2, t3) : toCubicD(t3, t2, t1, t0);
  const arcLen = approxCubicLength(t0, t1, t2, t3);

  // If very long title needs extra slight runway, gently extend outer tip within safe bounds
  void labelLength;
  return { p0, p1, p2, p3, branchPath, textPath, arcLen };
}

function quadBezierPoint(p0: Vec2, cp: Vec2, p2: Vec2, t: number): Vec2 {
  const u = 1 - t;
  return {
    x: u * u * p0.x + 2 * u * t * cp.x + t * t * p2.x,
    y: u * u * p0.y + 2 * u * t * cp.y + t * t * p2.y,
  };
}

function makeSubTwigs(
  parentKey: string,
  side: 'left' | 'right',
  p0: Vec2,
  p1: Vec2,
  p2: Vec2,
  p3: Vec2,
  color: string,
  seed: number,
): DecorativeTwig[] {
  const dir = side === 'right' ? 1 : -1;
  const twigs: DecorativeTwig[] = [];
  const specs = [
    { t: 0.34, dy: 58, len: 92, w: 2.1, op: 0.7 },
    { t: 0.58, dy: 48, len: 78, w: 1.8, op: 0.64 },
    { t: 0.78, dy: 38, len: 58, w: 1.5, op: 0.58 },
    { t: 0.22, dy: -46, len: 68, w: 1.7, op: 0.6 },
  ];

  for (let i = 0; i < specs.length; i++) {
    const sp = specs[i];
    // Fork downward off the stem body (except early root shoot) so twigs never slice across top-perched titles
    const flip = sp.dy > 0 ? 1 : -1;
    const anchor = cubicBezierPoint(p0, p1, p2, p3, sp.t);
    const tipX = side === 'left'
      ? Math.max(-565, anchor.x + dir * (sp.len + i * 9))
      : Math.min(1565, anchor.x + dir * (sp.len + i * 9));
    const tipY = Math.max(135, Math.min(885, anchor.y + sp.dy));
    const cp: Vec2 = {
      x: anchor.x + (tipX - anchor.x) * 0.46,
      y: anchor.y + (tipY - anchor.y) * 0.16 + flip * 18,
    };
    twigs.push({
      key: `${parentKey}-tw-${i}`,
      d: toQuadD(anchor, cp, { x: tipX, y: tipY }),
      width: sp.w,
      color,
      opacity: sp.op,
    });

    // Secondary forklet anchored at the EXACT curve point so zero gaps ever appear
    if (i < 2) {
      const tip: Vec2 = { x: tipX, y: tipY };
      const fAnchor = quadBezierPoint(anchor, cp, tip, 0.56);
      const fTip: Vec2 = {
        x: side === 'left'
          ? Math.max(-580, fAnchor.x + dir * 42)
          : Math.min(1580, fAnchor.x + dir * 42),
        y: Math.max(125, Math.min(895, fAnchor.y + flip * 30)),
      };
      twigs.push({
        key: `${parentKey}-tw-${i}-f`,
        d: toQuadD(fAnchor, { x: (fAnchor.x + fTip.x) * 0.5, y: fAnchor.y + flip * 10 }, fTip),
        width: 1.45,
        color,
        opacity: 0.56,
      });
    }
  }
  // Suppress unused warning on seed
  void seed;
  return twigs;
}

function buildAmbientCanopyTwigs(): DecorativeTwig[] {
  const specs: {
    side: 'left' | 'right';
    angle: number;
    len: number;
    dy: number;
    s: number;
    w: number;
    color: string;
  }[] = [
    // Subtle unlabelled shoots filling out the left & right bark silhouettes organically
    { side: 'left', angle: 147, len: 130, dy: 52, s: -16, w: 1.45, color: '#143c36' },
    { side: 'left', angle: 168, len: 145, dy: 20, s: 14, w: 1.25, color: '#1e524a' },
    { side: 'left', angle: 196, len: 140, dy: -22, s: -12, w: 1.35, color: '#17453e' },
    { side: 'left', angle: 214, len: 120, dy: -56, s: 18, w: 1.25, color: '#215950' },
    { side: 'right', angle: 34, len: 130, dy: 54, s: 15, w: 1.45, color: '#143c36' },
    { side: 'right', angle: 14, len: 150, dy: 24, s: -14, w: 1.3, color: '#1d5048' },
    { side: 'right', angle: 345, len: 145, dy: -18, s: 12, w: 1.35, color: '#194740' },
    { side: 'right', angle: 326, len: 120, dy: -58, s: -16, w: 1.25, color: '#225952' },
  ];

  const twigs: DecorativeTwig[] = [];
  for (let i = 0; i < specs.length; i++) {
    const sp = specs[i];
    const dir = sp.side === 'right' ? 1 : -1;
    const p0 = polar(sp.angle, BARK_INNER_R);
    const p3: Vec2 = {
      x: p0.x + dir * sp.len,
      y: p0.y + sp.dy,
    };
    const p1: Vec2 = { x: p0.x + (p3.x - p0.x) * 0.4, y: p0.y + (p3.y - p0.y) * 0.2 + sp.s };
    const p2: Vec2 = { x: p0.x + (p3.x - p0.x) * 0.72, y: p0.y + (p3.y - p0.y) * 0.82 - sp.s * 0.6 };
    twigs.push({
      key: `amb-${i}`,
      d: toCubicD(p0, p1, p2, p3),
      width: sp.w + 0.55,
      color: sp.color,
      opacity: 0.62,
    });
    const forkPt = cubicBezierPoint(p0, p1, p2, p3, 0.54);
    const forkEnd: Vec2 = {
      x: forkPt.x + dir * 62,
      y: forkPt.y + (i % 2 === 0 ? -36 : 36),
    };
    twigs.push({
      key: `amb-${i}-f`,
      d: toQuadD(forkPt, { x: forkPt.x + dir * 30, y: forkPt.y }, forkEnd),
      width: 1.4,
      color: sp.color,
      opacity: 0.54,
    });
  }
  return twigs;
}

/**
 * Generates dense, organic curved botanical branches populated dynamically from
 * LibraryStore.books. Each book sits along its own sweeping Bezier bough/fork
 * with a distinct dark cyan-green shade and delicate unlabelled sub-twigs.
 */
export function buildBookBranchLayout(books: Book[]): BranchLayoutResult {
  const activeBooks = books.filter((b) => b.title.trim().length > 0).slice(0, MAX_BRANCH_BOOKS);

  // Alternate sides deterministically so left and right canopies feel lush and balanced
  const leftBooks: Book[] = [];
  const rightBooks: Book[] = [];
  const sorted = [...activeBooks].sort((a, b) => b.title.length - a.title.length);
  for (let i = 0; i < sorted.length; i++) {
    if (i % 2 === 0) rightBooks.push(sorted[i]);
    else leftBooks.push(sorted[i]);
  }

  // Spread boughs generously across vertical fan slots with gentle curves
  const rightSlots = [
    { angle: 344, len: 430, bendY: -66, sWave: 34 },
    { angle: 8, len: 390, bendY: 36, sWave: -32 },
    { angle: 28, len: 340, bendY: 88, sWave: 26 },
    { angle: 329, len: 330, bendY: -98, sWave: -24 },
    { angle: 356, len: 360, bendY: -12, sWave: 28 },
    { angle: 19, len: 320, bendY: 64, sWave: -20 },
    { angle: 336, len: 315, bendY: -50, sWave: 22 },
  ];

  const leftSlots = [
    { angle: 186, len: 410, bendY: -34, sWave: 30 },
    { angle: 162, len: 365, bendY: 66, sWave: -30 },
    { angle: 204, len: 330, bendY: -86, sWave: 24 },
    { angle: 149, len: 305, bendY: 102, sWave: -22 },
    { angle: 174, len: 350, bendY: 18, sWave: 24 },
    { angle: 195, len: 315, bendY: -52, sWave: -20 },
    { angle: 156, len: 295, bendY: 82, sWave: 18 },
  ];

  const items: BranchItem[] = [];
  let colorIdx = 0;

  const populateCluster = (side: 'left' | 'right', list: Book[], slots: typeof rightSlots) => {
    for (let i = 0; i < list.length; i++) {
      const book = list[i];
      const slot = slots[i % slots.length];
      const tier = Math.floor(i / slots.length);
      const isFork = tier > 0;
      const color = BRANCH_COLORS[colorIdx % BRANCH_COLORS.length];
      colorIdx++;

      // Slight organic angular/vertical offset for secondary forked tiers
      const forkStart = isFork
        ? polar(slot.angle + (i % 2 === 0 ? 5 : -5), BARK_OUTER_R + 145)
        : undefined;
      const len = Math.max(220, slot.len - tier * 75);
      const bendY = slot.bendY + tier * (i % 2 === 0 ? -42 : 42);
      const geom = buildOrganicBranchGeometry(
        side,
        slot.angle,
        len,
        bendY,
        slot.sWave * (tier % 2 === 0 ? 1 : -0.8),
        isFork,
        forkStart,
        book.title.length,
      );

      const estChars = book.title.length;
      const maxSizeByArc = (geom.arcLen * 0.88) / Math.max(5.5, estChars * 0.52);
      const fontSize = Math.round(Math.max(24, Math.min(31, maxSizeByArc)));
      const strokeWidth = isFork ? 1.8 : i === 0 ? 3.1 : i === 1 ? 2.6 : 2.15;

      items.push({
        bookId: book.bookId ?? colorIdx,
        book,
        side,
        label: book.title,
        pathId: `branch-path-${side}-${book.bookId ?? i}-${i}`,
        branchPath: geom.branchPath,
        textPath: geom.textPath,
        strokeWidth,
        color,
        fontSize,
        fontStyle: i % 2 === 1 ? 'italic' : 'normal',
        fontWeight: isFork ? 500 : 600,
        textOffset: side === 'right' ? '44%' : '54%',
        depth: tier,
        subTwigs: makeSubTwigs(
          `b${book.bookId ?? i}`,
          side,
          geom.p0,
          geom.p1,
          geom.p2,
          geom.p3,
          color,
          colorIdx,
        ),
      });
    }
  };

  populateCluster('right', rightBooks, rightSlots);
  populateCluster('left', leftBooks, leftSlots);

  return {
    items,
    ambientTwigs: buildAmbientCanopyTwigs(),
    totalBooks: books.length,
    shownBooks: items.length,
  };
}
