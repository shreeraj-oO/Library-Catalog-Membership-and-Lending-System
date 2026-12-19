import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  OnInit,
  ViewChild,
  inject,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { LibraryStore } from '../../core/library-store';
import { Book } from '../../core/models/library.models';
import { RingTransitionService } from '../../core/ring-transition.service';

@Component({
  selector: 'app-books',
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './books.html',
  styleUrl: './books.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Books implements OnInit {
  private readonly store = inject(LibraryStore);
  private readonly route = inject(ActivatedRoute);
  private readonly transition = inject(RingTransitionService);

  @ViewChild('dialogPanel') dialogPanel?: ElementRef<HTMLElement>;
  @ViewChild('titleInput') titleInput?: ElementRef<HTMLInputElement>;
  @ViewChild('confirmCancelBtn') confirmCancelBtn?: ElementRef<HTMLButtonElement>;

  searchTerm = '';
  selectedCategory = 'All';
  selectedPublisher = 'All';
  yearFrom: number | null = null;
  yearTo: number | null = null;
  showFilters = false;

  showForm = false;
  editingBookId: number | null = null;
  currentYear = new Date().getFullYear();
  formBook = this.emptyBook();

  /** Themed inline delete confirmation & notice modals (replaces native confirm/alert) */
  pendingDeleteBook: Book | null = null;
  noticeMessage: string | null = null;

  private lastFocusTarget: HTMLElement | null = null;
  private lastMetaKey = '';
  private cachedCategories: string[] = [];
  private cachedPublishers: string[] = [];

  ngOnInit(): void {
    const initialSearch = this.route.snapshot.queryParamMap.get('search');
    if (initialSearch) {
      this.searchTerm = initialSearch;
    }
  }

  @HostListener('window:keydown', ['$event'])
  onWindowKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      if (this.noticeMessage) {
        this.dismissNotice();
      } else if (this.pendingDeleteBook) {
        this.cancelDelete();
      } else if (this.showForm) {
        this.closeForm();
      }
      return;
    }

    // Simple WAI-ARIA focus trap while the Add/Edit modal is open
    if (event.key === 'Tab' && this.showForm && this.dialogPanel) {
      const container = this.dialogPanel.nativeElement;
      const focusables = Array.from(
        container.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  }

  get books(): Book[] {
    return this.store.books;
  }

  private refreshMetaIfNeeded(): void {
    const key = `${this.store.version()}:${this.books.length}`;
    if (key === this.lastMetaKey) return;
    this.lastMetaKey = key;
    this.cachedCategories = [
      'All',
      ...new Set([
        'Technology',
        'Fiction',
        'Science',
        'History',
        'Education',
        ...this.books.map((book) => book.category),
      ]),
    ];
    this.cachedPublishers = ['All', ...new Set(this.books.map((book) => book.publisher))].sort(
      (a, b) => (a === 'All' ? -1 : b === 'All' ? 1 : a.localeCompare(b)),
    );
  }

  get categories(): string[] {
    this.refreshMetaIfNeeded();
    return this.cachedCategories;
  }

  get publishers(): string[] {
    this.refreshMetaIfNeeded();
    return this.cachedPublishers;
  }

  get yearRangeError(): boolean {
    return (
      this.yearFrom !== null &&
      String(this.yearFrom) !== '' &&
      this.yearTo !== null &&
      String(this.yearTo) !== '' &&
      Number(this.yearFrom) > Number(this.yearTo)
    );
  }

  get activeFilterCount(): number {
    let count = 0;
    if (this.selectedPublisher !== 'All') count++;
    if (this.yearFrom !== null && String(this.yearFrom) !== '') count++;
    if (this.yearTo !== null && String(this.yearTo) !== '') count++;
    return count;
  }

  get filteredBooks(): Book[] {
    const search = this.searchTerm.trim().toLowerCase();
    const from =
      this.yearFrom !== null && String(this.yearFrom) !== '' ? Number(this.yearFrom) : null;
    const to = this.yearTo !== null && String(this.yearTo) !== '' ? Number(this.yearTo) : null;

    return this.books.filter((book) => {
      if (
        search &&
        ![book.title, book.authorName, book.isbn, book.publisher].some((value) =>
          value.toLowerCase().includes(search),
        )
      ) {
        return false;
      }
      if (this.selectedCategory !== 'All' && book.category !== this.selectedCategory) return false;
      if (this.selectedPublisher !== 'All' && book.publisher !== this.selectedPublisher)
        return false;
      if (from !== null && book.publicationYear < from) return false;
      if (to !== null && book.publicationYear > to) return false;
      return true;
    });
  }

  resetFilters(): void {
    this.searchTerm = '';
    this.selectedCategory = 'All';
    this.selectedPublisher = 'All';
    this.yearFrom = null;
    this.yearTo = null;
  }

  private emptyBook(): Book {
    return {
      isbn: '',
      title: '',
      authorName: '',
      publisher: '',
      category: 'Technology',
      publicationYear: new Date().getFullYear(),
    };
  }

  private rememberFocus(): void {
    this.lastFocusTarget =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }

  private restoreFocus(): void {
    const target = this.lastFocusTarget;
    this.lastFocusTarget = null;
    if (target) {
      queueMicrotask(() => target.focus());
    }
  }

  private focusLater(getEl: () => HTMLElement | undefined): void {
    window.setTimeout(() => getEl()?.focus(), 0);
  }

  addBook(): void {
    this.rememberFocus();
    this.editingBookId = null;
    this.formBook = this.emptyBook();
    this.showForm = true;
    this.focusLater(() => this.titleInput?.nativeElement);
  }

  editBook(book: Book): void {
    this.rememberFocus();
    this.editingBookId = book.bookId ?? null;
    this.formBook = { ...book };
    this.showForm = true;
    this.focusLater(() => this.titleInput?.nativeElement);
  }

  saveBook(): void {
    this.store.saveBook({
      ...this.formBook,
      title: this.formBook.title.trim(),
      authorName: this.formBook.authorName.trim(),
      isbn: this.formBook.isbn.trim(),
      publisher: this.formBook.publisher.trim(),
      publicationYear: Number(this.formBook.publicationYear),
    });
    this.closeForm();
  }

  requestDelete(book: Book): void {
    this.rememberFocus();
    this.pendingDeleteBook = book;
    this.focusLater(() => this.confirmCancelBtn?.nativeElement);
  }

  confirmDelete(): void {
    const book = this.pendingDeleteBook;
    this.pendingDeleteBook = null;
    if (book?.bookId === undefined) {
      this.restoreFocus();
      return;
    }
    if (!this.store.removeBook(book.bookId)) {
      this.noticeMessage = `"${book.title}" has active copies or reservations and cannot be removed yet.`;
      return;
    }
    this.restoreFocus();
  }

  cancelDelete(): void {
    this.pendingDeleteBook = null;
    this.restoreFocus();
  }

  dismissNotice(): void {
    this.noticeMessage = null;
    this.restoreFocus();
  }

  onOverlayClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.closeForm();
    }
  }

  onConfirmOverlayClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.cancelDelete();
    }
  }

  onNoticeOverlayClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.dismissNotice();
    }
  }

  closeForm(): void {
    this.showForm = false;
    this.editingBookId = null;
    this.formBook = this.emptyBook();
    this.restoreFocus();
  }

  goHome(event: MouseEvent): void {
    this.transition.navigate('/overview', event);
  }
}
