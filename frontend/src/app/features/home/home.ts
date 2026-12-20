import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  OnDestroy,
  OnInit,
  QueryList,
  ViewChild,
  ViewChildren,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { LibraryStore } from '../../core/library-store';
import { Book, BookCopy, Loan } from '../../core/models/library.models';
import { RingTransitionService } from '../../core/ring-transition.service';
import {
  BranchLayoutResult,
  MAX_BRANCH_BOOKS,
  ViewportWallBounds,
  buildBookBranchLayout,
} from './book-branch-layout';
import { TreeRingCanvas } from './tree-ring-canvas';
import { BooksService } from '../../core/services/books.service';
import { BookCopiesService } from '../../core/services/book-copies.service';
import { LoansService } from '../../core/services/loans.service';

interface SpringState {
  angle: number;
  vel: number;
}

/** Real bark attachment of crown-leaf.webp stem base (deg=260°, tucked ~4px behind bark crag) */
const LEAF_ANCHOR_X = 419.1;
const LEAF_ANCHOR_Y = 46.3;
const LEAF_ANCHOR_RAD = (260 * Math.PI) / 180;
const LEAF_ANCHOR_R = 464.9;

@Component({
  selector: 'app-library-home',
  standalone: true,
  imports: [RouterLink, TreeRingCanvas],
  templateUrl: './home.html',
  styleUrl: './home.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LibraryHome implements OnInit, AfterViewInit, OnDestroy {
  readonly store = inject(LibraryStore);
  private readonly hostRef = inject(ElementRef<HTMLElement>);
  private readonly transition = inject(RingTransitionService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly booksService = inject(BooksService);
  private readonly bookCopiesService = inject(BookCopiesService);
  private readonly loansService = inject(LoansService);

  @ViewChild('stageSection') stageSectionRef?: ElementRef<HTMLElement>;
  @ViewChild('ringStage') ringStageRef?: ElementRef<HTMLElement>;
  @ViewChild('crownLeafGroup') crownLeafRef?: ElementRef<SVGGElement>;
  @ViewChildren('branchGroup') branchRefs?: QueryList<ElementRef<SVGGElement>>;

  readonly hoveredBook = signal<Book | null>(null);
  readonly scrollProgress = signal(0);
  private readonly wallBounds = signal<ViewportWallBounds>({
    minX: -540,
    maxX: 1540,
    minY: 50,
    maxY: 960,
  });

  private lastKey = '';
  private cachedLayout: BranchLayoutResult = {
    items: [],
    totalBooks: 0,
    shownBooks: 0,
    hiddenCount: 0,
    maxBranches: MAX_BRANCH_BOOKS,
    batchIndex: 0,
    batchCount: 1,
  };
  private touchLastY: number | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private readonly visitBatchBase = this.store.branchVisitOffset++;

  // Scroll-cycle rotates batches every ~3.2 scroll units (only visible when > 15 books)
  private readonly scrollBatchIndex = signal(0);
  private readonly apiBooks = signal<Book[]>([]);
  private readonly apiCopies = signal<BookCopy[]>([]);
  private readonly apiLoans = signal<Loan[]>([]);

  // Demand-driven spring physics state (matches TreeRingCanvas barkBreath equation 1:1)
  private rafId = 0;
  private lastFrameMs = 0;
  private smoothScroll = 0;
  private prevBarkScale = 1;
  private leafSpring: SpringState = { angle: 0, vel: 0 };
  private leafTargetAngle = 0;
  private branchSprings = new Map<number, SpringState>();
  private destroyed = false;

  private updateScrollBatch(): void {
    const step = Math.floor(Math.abs(this.scrollProgress()) / 3.2);
    if (step !== this.scrollBatchIndex()) {
      this.scrollBatchIndex.set(step);
    }
  }

  private readonly onWheelBound = (event: WheelEvent) => {
    event.preventDefault();
    this.scrollProgress.update((v) => v + event.deltaY * 0.0028);
    this.updateScrollBatch();
    this.schedulePhysics();
  };

  private readonly onTouchStartBound = (event: TouchEvent) => {
    if (event.touches.length === 1) {
      this.touchLastY = event.touches[0].clientY;
    }
  };

  private readonly onTouchMoveBound = (event: TouchEvent) => {
    if (event.touches.length === 1 && this.touchLastY !== null) {
      const y = event.touches[0].clientY;
      const dy = this.touchLastY - y;
      this.touchLastY = y;
      this.scrollProgress.update((v) => v + dy * 0.0055);
      this.updateScrollBatch();
      this.schedulePhysics();
      event.preventDefault();
    }
  };

  private readonly onTouchEndBound = () => {
    this.touchLastY = null;
  };

  ngOnInit(): void {
    const el = this.hostRef.nativeElement;

    this.booksService
      .getAll()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (books) => this.apiBooks.set(books),
        error: (err) => console.error('Error fetching books:', err),
      });

    this.bookCopiesService
      .getAll()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (copies) => this.apiCopies.set(copies),
        error: (err) => console.error('Error fetching copies:', err),
      });

    this.loansService
      .getAll()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (loans) => this.apiLoans.set(loans),
        error: (err) => console.error('Error fetching loans:', err),
      });

    window.addEventListener('wheel', this.onWheelBound, { passive: false });
    el.addEventListener('touchstart', this.onTouchStartBound, { passive: true });
    el.addEventListener('touchmove', this.onTouchMoveBound, { passive: false });
    el.addEventListener('touchend', this.onTouchEndBound, { passive: true });
  }

  ngAfterViewInit(): void {
    this.measureWalls();
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.measureWalls());
      const sec = this.stageSectionRef?.nativeElement;
      const stage = this.ringStageRef?.nativeElement;
      if (sec) this.resizeObserver.observe(sec);
      if (stage) this.resizeObserver.observe(stage);
    }
  }

  private measureWalls(): void {
    const sec = this.stageSectionRef?.nativeElement;
    const stage = this.ringStageRef?.nativeElement;
    if (!sec || !stage) return;
    const secRect = sec.getBoundingClientRect();
    const stageRect = stage.getBoundingClientRect();
    if (stageRect.width < 10) return;

    const pxPerUnit = stageRect.width / 1000;
    const leftSpacePx = stageRect.left - secRect.left;
    const rightSpacePx = secRect.right - stageRect.right;
    const topSpacePx = stageRect.top - secRect.top;
    const botSpacePx = secRect.bottom - stageRect.bottom;
    const edgePadPx = 22;

    const next: ViewportWallBounds = {
      minX: Math.round(-(leftSpacePx - edgePadPx) / pxPerUnit),
      maxX: Math.round(1000 + (rightSpacePx - edgePadPx) / pxPerUnit),
      minY: Math.round(-(topSpacePx - 14) / pxPerUnit),
      maxY: Math.round(1000 + (botSpacePx - 12) / pxPerUnit),
    };

    const prev = this.wallBounds();
    if (
      Math.abs(prev.minX - next.minX) >= 4 ||
      Math.abs(prev.maxX - next.maxX) >= 4 ||
      Math.abs(prev.minY - next.minY) >= 4 ||
      Math.abs(prev.maxY - next.maxY) >= 4
    ) {
      this.wallBounds.set(next);
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    this.hoveredBook.set(null);
    this.branchSprings.clear();
    const el = this.hostRef.nativeElement;
    window.removeEventListener('wheel', this.onWheelBound);
    el.removeEventListener('touchstart', this.onTouchStartBound);
    el.removeEventListener('touchmove', this.onTouchMoveBound);
    el.removeEventListener('touchend', this.onTouchEndBound);
  }

  @HostListener('window:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (event.key === 'ArrowDown' || event.key === 'PageDown' || event.key === ' ') {
      this.scrollProgress.update((v) => v + (event.key === 'ArrowDown' ? 0.35 : 0.9));
      this.updateScrollBatch();
      this.schedulePhysics();
    } else if (event.key === 'ArrowUp' || event.key === 'PageUp') {
      this.scrollProgress.update((v) => v - (event.key === 'ArrowUp' ? 0.35 : 0.9));
      this.updateScrollBatch();
      this.schedulePhysics();
    }
  }

  get branches(): BranchLayoutResult {
    const w = this.wallBounds();
    const activeBatch = this.visitBatchBase + this.scrollBatchIndex();
    const books = this.apiBooks();
    const booksKey = books.map((book) => `${book.bookId ?? ''}:${book.title}`).join('|');
    const key = `${booksKey}#${w.minX},${w.maxX},${w.minY},${w.maxY}#${activeBatch}`;
    if (key !== this.lastKey) {
      this.lastKey = key;
      this.cachedLayout = buildBookBranchLayout(books, w, activeBatch);
    }
    return this.cachedLayout;
  }

  get stats(): { label: string; count: number; path: string; status: string; isAlert: boolean }[] {

  const availableCopies = this.apiCopies().filter(
    (copy) => copy.copyStatus === 'AVAILABLE'
  ).length;

  const activeLoans = this.apiLoans().filter(
    (loan) => loan.loanStatus === 'ACTIVE'
  ).length;

  const overdueLoans = this.apiLoans().filter(
    (loan) => loan.loanStatus === 'OVERDUE'
  ).length;

  return [
    {
      label: 'Available Copies',
      count: availableCopies,
      path: '/copies',
      status: 'AVAILABLE',
      isAlert: false,
    },
    {
      label: 'Active Loans',
      count: activeLoans,
      path: '/loans',
      status: 'ACTIVE',
      isAlert: false,
    },
    {
      label: 'Overdue',
      count: overdueLoans,
      path: '/loans',
      status: 'OVERDUE',
      isAlert: overdueLoans > 0,
    },
  ];
}

  onCollectionHover(active: boolean): void {
    this.leafTargetAngle = active ? -2.8 : 0;
    this.leafSpring.vel += active ? -16 : 9;
    this.schedulePhysics();
  }

  openCatalogue(event: MouseEvent): void {
    // Crisp organic spring whip when THE COLLECTION is clicked
    this.leafSpring.vel -= 34;
    this.schedulePhysics();
    this.transition.navigate('/books', event);
  }

  openBook(book: Book, event: MouseEvent): void {
    const q = encodeURIComponent(book.title);
    this.transition.navigate(`/books?search=${q}`, event);
  }

  openStat(path: string, status: string, event: MouseEvent): void {
    this.transition.navigate(`${path}?status=${encodeURIComponent(status)}`, event);
  }

  private schedulePhysics(): void {
    if (this.rafId || this.destroyed || typeof requestAnimationFrame === 'undefined') return;
    this.lastFrameMs = performance.now();
    this.rafId = requestAnimationFrame(this.stepPhysics);
  }

  private readonly stepPhysics = (now: number) => {
    this.rafId = 0;
    if (this.destroyed) return;

    const dt = Math.min(0.05, Math.max(0.004, (now - this.lastFrameMs) / 1000));
    this.lastFrameMs = now;

    // Match TreeRingCanvas damping & exact barkBreath formula so attachments stay physically glued
    const targetScroll = this.scrollProgress();
    this.smoothScroll += (targetScroll - this.smoothScroll) * 0.14;
    const barkScale = 1 + 0.028 * Math.sin(this.smoothScroll * 0.85);
    const barkDelta = barkScale - 1;
    const barkVel = (barkScale - this.prevBarkScale) / dt;
    this.prevBarkScale = barkScale;

    let stillActive = Math.abs(targetScroll - this.smoothScroll) > 0.0005;

    // 1. Crown leaf damped harmonic spring driven by trunk expansion/contraction + hover/click impulses
    const leafK = 74;
    const leafC = 6.2;
    const leafForce =
      leafK * (this.leafTargetAngle - this.leafSpring.angle) -
      leafC * this.leafSpring.vel +
      barkVel * 140;
    this.leafSpring.vel += leafForce * dt;
    this.leafSpring.angle += this.leafSpring.vel * dt;

    if (
      Math.abs(this.leafSpring.angle - this.leafTargetAngle) > 0.015 ||
      Math.abs(this.leafSpring.vel) > 0.04
    ) {
      stillActive = true;
    }

    const leafEl = this.crownLeafRef?.nativeElement;
    if (leafEl) {
      const ltx = Math.cos(LEAF_ANCHOR_RAD) * (barkDelta * LEAF_ANCHOR_R);
      const lty = Math.sin(LEAF_ANCHOR_RAD) * (barkDelta * LEAF_ANCHOR_R);
      leafEl.setAttribute(
        'transform',
        `translate(${ltx.toFixed(2)} ${lty.toFixed(2)}) rotate(${this.leafSpring.angle.toFixed(2)} ${LEAF_ANCHOR_X} ${LEAF_ANCHOR_Y})`,
      );
    }

    // 2. Per-branch damped spring flex around each branch's exact real bark attachment point
    const refs = this.branchRefs?.toArray() ?? [];
    const branchItems = this.branches.items;
    for (let i = 0; i < refs.length; i++) {
      const item = branchItems[i];
      if (!item) continue;
      let st = this.branchSprings.get(item.bookId);
      if (!st) {
        st = { angle: 0, vel: 0 };
        this.branchSprings.set(item.bookId, st);
      }

      const torque = barkVel * 115 * item.swaySign;
      const force = item.stiffness * -st.angle - item.damping * st.vel + torque;
      st.vel += force * dt;
      st.angle += st.vel * dt;

      if (Math.abs(st.angle) > 0.012 || Math.abs(st.vel) > 0.035) {
        stillActive = true;
      }

      const rad = (item.anchorDeg * Math.PI) / 180;
      const tx = Math.cos(rad) * (barkDelta * item.anchorRadius);
      const ty = Math.sin(rad) * (barkDelta * item.anchorRadius);
      refs[i].nativeElement.setAttribute(
        'transform',
        `translate(${tx.toFixed(2)} ${ty.toFixed(2)}) rotate(${st.angle.toFixed(2)} ${item.anchorX.toFixed(1)} ${item.anchorY.toFixed(1)})`,
      );
    }

    if (stillActive) {
      this.rafId = requestAnimationFrame(this.stepPhysics);
    }
  };
}
