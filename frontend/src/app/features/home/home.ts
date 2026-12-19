import { Component, HostListener, OnInit, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LibraryStore } from '../../core/library-store';
import { Book } from '../../core/models/library.models';
import { BranchItem, BranchLayoutResult, buildBookBranchLayout } from './book-branch-layout';
import { TreeRingCanvas } from './tree-ring-canvas';

@Component({
  selector: 'app-library-home',
  standalone: true,
  imports: [RouterLink, TreeRingCanvas],
  templateUrl: './home.html',
  styleUrl: './home.css',
})
export class LibraryHome implements OnInit {
  readonly store = inject(LibraryStore);
  hoveredBook: Book | null = null;
  scrollProgress = 0;

  private lastKey = '';
  private cachedLayout: BranchLayoutResult = {
    items: [],
    ambientTwigs: [],
    totalBooks: 0,
    shownBooks: 0,
  };

  ngOnInit(): void {
    this.updateScrollProgress();
  }

  @HostListener('window:scroll')
  @HostListener('window:resize')
  onScrollOrResize(): void {
    this.updateScrollProgress();
  }

  private updateScrollProgress(): void {
    const maxScroll = Math.max(
      1,
      document.documentElement.scrollHeight - window.innerHeight,
    );
    const y = window.scrollY || document.documentElement.scrollTop || 0;
    this.scrollProgress = Math.max(0, Math.min(1, y / maxScroll));
  }

  get branches(): BranchLayoutResult {
    const key = this.store.books.map((book) => `${book.bookId ?? ''}:${book.title}`).join('|');
    if (key !== this.lastKey) {
      this.lastKey = key;
      this.cachedLayout = buildBookBranchLayout(this.store.books);
    }
    return this.cachedLayout;
  }

  get allBooks(): Book[] {
    return this.store.books;
  }

  isHighlighted(item: BranchItem): boolean {
    return this.hoveredBook !== null && this.hoveredBook.bookId === item.bookId;
  }

  isDimmed(item: BranchItem): boolean {
    return this.hoveredBook !== null && this.hoveredBook.bookId !== item.bookId;
  }

  setHovered(book: Book | null): void {
    this.hoveredBook = book;
  }
}
