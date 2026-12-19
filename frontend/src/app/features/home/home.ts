import {
  ChangeDetectionStrategy,
  Component,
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
import { LibraryStore } from '../../core/library-store';
import { Book } from '../../core/models/library.models';
import { RingTransitionService } from '../../core/ring-transition.service';
import { BranchLayoutResult, MAX_BRANCH_BOOKS, buildBookBranchLayout } from './book-branch-layout';
import { TreeRingCanvas } from './tree-ring-canvas';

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
export class LibraryHome implements OnInit, OnDestroy {
  readonly store = inject(LibraryStore);
  private readonly hostRef = inject(ElementRef<HTMLElement>);
  private readonly transition = inject(RingTransitionService);

  @ViewChild('crownLeafGroup') crownLeafRef?: ElementRef<SVGGElement>;
  @ViewChildren('branchGroup') branchRefs?: QueryList<ElementRef<SVGGElement>>;

  readonly hoveredBook = signal<Book | null>(null);
  readonly scrollProgress = signal(0);

  private lastKey = '';
  private cachedLayout: BranchLayoutResult = {
    items: [],
    totalBooks: 0,
    shownBooks: 0,
    hiddenCount: 0,
    maxBranches: MAX_BRANCH_BOOKS,
  };
  private touchLastY: number | null = null;

  // Demand-driven spring physics state (matches TreeRingCanvas barkBreath equation 1:1)
  private rafId = 0;
  private lastFrameMs = 0;
  private smoothScroll = 0;
  private prevBarkScale = 1;
  private leafSpring: SpringState = { angle: 0, vel: 0 };
  private leafTargetAngle = 0;
  private branchSprings = new Map<number, SpringState>();
  private destroyed = false;

  private readonly onWheelBound = (event: WheelEvent) => {
    event.preventDefault();
    this.scrollProgress.update((v) => v + event.deltaY * 0.0028);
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
      this.schedulePhysics();
      event.preventDefault();
    }
  };

  private readonly onTouchEndBound = () => {
    this.touchLastY = null;
  };

  ngOnInit(): void {
    const el = this.hostRef.nativeElement;
    window.addEventListener('wheel', this.onWheelBound, { passive: false });
    el.addEventListener('touchstart', this.onTouchStartBound, { passive: true });
    el.addEventListener('touchmove', this.onTouchMoveBound, { passive: false });
    el.addEventListener('touchend', this.onTouchEndBound, { passive: true });
  }

  ngOnDestroy(): void {
    this.destroyed = true;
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
      this.schedulePhysics();
    } else if (event.key === 'ArrowUp' || event.key === 'PageUp') {
      this.scrollProgress.update((v) => v - (event.key === 'ArrowUp' ? 0.35 : 0.9));
      this.schedulePhysics();
    }
  }

  get branches(): BranchLayoutResult {
    const key = this.store.books.map((book) => `${book.bookId ?? ''}:${book.title}`).join('|');
    if (key !== this.lastKey) {
      this.lastKey = key;
      this.cachedLayout = buildBookBranchLayout(this.store.books);
    }
    return this.cachedLayout;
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
