import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  OnInit,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { LibraryStore } from '../../core/library-store';
import { Book } from '../../core/models/library.models';
import { RingTransitionService } from '../../core/ring-transition.service';
import { BranchLayoutResult, MAX_BRANCH_BOOKS, buildBookBranchLayout } from './book-branch-layout';
import { TreeRingCanvas } from './tree-ring-canvas';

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

  readonly hoveredBook = signal<Book | null>(null);
  readonly hoveredCollection = signal(false);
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

  private readonly onWheelBound = (event: WheelEvent) => {
    event.preventDefault();
    this.scrollProgress.update((v) => v + event.deltaY * 0.0028);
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
    this.hoveredBook.set(null);
    this.hoveredCollection.set(false);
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
    } else if (event.key === 'ArrowUp' || event.key === 'PageUp') {
      this.scrollProgress.update((v) => v - (event.key === 'ArrowUp' ? 0.35 : 0.9));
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

  openCatalogue(event: MouseEvent): void {
    this.transition.navigate('/books', event);
  }

  openBook(book: Book, event: MouseEvent): void {
    const q = encodeURIComponent(book.title);
    this.transition.navigate(`/books?search=${q}`, event);
  }
}
