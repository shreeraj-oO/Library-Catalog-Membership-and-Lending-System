import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  OnInit,
  ViewChild,
  inject,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { CopyCounts } from '../../core/library-store';
import { Book, BookCopy } from '../../core/models/library.models';
import { RingTransitionService } from '../../core/ring-transition.service';
import { BooksService } from '../../core/services/books.service';
import { BookCopiesService } from '../../core/services/book-copies.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ChangeDetectorRef } from '@angular/core';
import { catchError, forkJoin, map, of } from 'rxjs';
import {
  ExportEntityConfig,
  ExportModal,
} from '../../shared/components/export-modal';
import { CsvExportService, ExportColumn } from '../../core/services/csv-export.service';


@Component({
  selector: 'app-books',
  standalone: true,
  imports: [FormsModule, RouterLink, ExportModal],
  templateUrl: './books.html',
  styleUrl: './books.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})

// @Component({
//   selector: 'app-books',
//   standalone: true,
//   imports: [FormsModule, RouterLink],
//   templateUrl: './books.html',
//   styleUrl: './books.css',
//   changeDetection: ChangeDetectionStrategy.OnPush,
// })
export class Books implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly transition = inject(RingTransitionService);
  private readonly booksService = inject(BooksService);
  private readonly bookCopiesService = inject(BookCopiesService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);


  @ViewChild('dialogPanel') dialogPanel?: ElementRef<HTMLElement>;
  @ViewChild('titleInput') titleInput?: ElementRef<HTMLInputElement>;
  @ViewChild('confirmCancelBtn') confirmCancelBtn?: ElementRef<HTMLButtonElement>;

  searchTerm = '';
  selectedCategory = 'All';
  selectedPublisher = 'All';
  yearFrom: number | null = null;
  yearTo: number | null = null;
  showFilters = false;

  // Bulk delete selection mode (no per-row Remove button)
  deleteMode = false;
  readonly selectedIds = new Set<number>();
  confirmBulkDelete = false;

  showForm = false;
showExportModal = false;

  editingBookId: number | null = null;
  formError: string | null = null;
  currentYear = new Date().getFullYear();
  formBook = this.emptyBook();

  loadingBooks = false;
  loadError: string | null = null;
  private apiBooks: Book[] = [];
  private apiCopies: BookCopy[] = [];
  private booksVersion = 0;
  noticeMessage: string | null = null;
  savingBook = false;
  deletingBooks = false;

  private lastFocusTarget: HTMLElement | null = null;
  private lastMetaKey = '';
  private cachedCategories: string[] = [];
  private cachedPublishers: string[] = [];

  ngOnInit(): void {
    const initialSearch = this.route.snapshot.queryParamMap.get('search');
    if (initialSearch) {
      this.searchTerm = initialSearch;
    }
    this.fetchBooks();
    this.fetchCopies();
  }

  @HostListener('window:keydown', ['$event'])
  onWindowKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      if (this.showExportModal) {
  this.showExportModal = false;
} else if (this.noticeMessage) {
        this.dismissNotice();
      } else if (this.confirmBulkDelete) {
        this.cancelBulkDelete();
      } else if (this.showForm) {
        this.closeForm();
      } else if (this.deleteMode) {
        this.exitDeleteMode();
      }
      
      return;
    }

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
    return this.apiBooks;
  }

  fetchBooks(): void {
    this.loadingBooks = true;
    this.loadError = null;

    this.booksService
      .getAll()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (books) => {
          this.apiBooks = books;
          this.booksVersion++;
          this.lastMetaKey = '';
          this.loadingBooks = false;
          this.cdr.markForCheck();
        },
        error: (err: Error) => {
          this.loadError = err.message;
          this.loadingBooks = false;
          this.cdr.markForCheck();
        },
      });
  }

  fetchCopies(): void {
    this.bookCopiesService
      .getAll()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (copies) => {
          this.apiCopies = copies;
          this.cdr.markForCheck();
        },
        error: (err: Error) => {
          console.error('Error fetching copies:', err);
          this.cdr.markForCheck();
        },
      });
  }

  copyCounts(bookId?: number): CopyCounts {
    if (bookId === undefined) {
      return { total: 0, available: 0, issued: 0, maintenance: 0 };
    }
    let total = 0;
    let available = 0;
    let issued = 0;
    let maintenance = 0;
    for (const copy of this.apiCopies) {
      if (copy.bookId !== bookId) continue;
      total++;
      if (copy.copyStatus === 'AVAILABLE') available++;
      else if (copy.copyStatus === 'ISSUED') issued++;
      else maintenance++;
    }
    return { total, available, issued, maintenance };
  }
  private readonly bookColumns: ExportColumn<Book>[] = [
  { key: 'bookId', label: 'Book ID', value: (b) => b.bookId },
  { key: 'isbn', label: 'ISBN', value: (b) => b.isbn },
  { key: 'title', label: 'Title', value: (b) => b.title },
  { key: 'authorName', label: 'Author', value: (b) => b.authorName },
  { key: 'publisher', label: 'Publisher', value: (b) => b.publisher },
  { key: 'category', label: 'Category', value: (b) => b.category },
  { key: 'publicationYear', label: 'Publication Year', value: (b) => b.publicationYear },
];

get bookExportConfigs(): ExportEntityConfig[] {
  return [
    {
      entity: 'books',
      label: 'Books',
      allRows: this.books,
      filteredRows: this.filteredBooks,
      columns: this.bookColumns,
      sortOptions: [
        { key: 'title', label: 'Title' },
        { key: 'publicationYear', label: 'Year' },
        { key: 'authorName', label: 'Author' },
        { key: 'publisher', label: 'Publisher' },
      ],
      defaultSortKey: 'title',
      categories: this.categories,
      publishers: this.publishers,
    },
  ];
}


  private refreshMetaIfNeeded(): void {
    const key = `${this.booksVersion}:${this.apiBooks.length}`;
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

  get allVisibleSelected(): boolean {
    const visible = this.filteredBooks.filter((b) => b.bookId !== undefined);
    return visible.length > 0 && visible.every((b) => this.selectedIds.has(b.bookId!));
  }

  onDeleteButtonClick(): void {
    if (!this.deleteMode) {
      this.deleteMode = true;
      return;
    }
    if (this.selectedIds.size === 0) {
      this.exitDeleteMode();
      return;
    }
    this.rememberFocus();
    this.confirmBulkDelete = true;
    this.focusLater(() => this.confirmCancelBtn?.nativeElement);
  }

  toggleSelect(bookId?: number): void {
    if (bookId === undefined) return;
    if (this.selectedIds.has(bookId)) {
      this.selectedIds.delete(bookId);
    } else {
      this.selectedIds.add(bookId);
    }
  }

  toggleSelectAll(): void {
    const visible = this.filteredBooks.filter((b) => b.bookId !== undefined);
    if (this.allVisibleSelected) {
      for (const b of visible) this.selectedIds.delete(b.bookId!);
    } else {
      for (const b of visible) this.selectedIds.add(b.bookId!);
    }
  }

  exitDeleteMode(): void {
    this.deleteMode = false;
    this.selectedIds.clear();
  }

  cancelBulkDelete(): void {
    this.confirmBulkDelete = false;
    this.restoreFocus();
  }

  confirmDeleteSelected(): void {
  if (this.deletingBooks) return;

  const ids = [...this.selectedIds];
  if (ids.length === 0) {
    this.confirmBulkDelete = false;
    this.exitDeleteMode();
    return;
  }

  this.deletingBooks = true;
  const titleById = new Map(this.books.map((b) => [b.bookId, b.title]));

  const requests = ids.map((id) =>
    this.booksService.delete(id).pipe(
      map(() => ({ id, ok: true as const, message: '' })),
      catchError((err: Error) => of({ id, ok: false as const, message: err.message })),
    ),
  );

  forkJoin(requests)
    .pipe(takeUntilDestroyed(this.destroyRef))
    .subscribe({
      next: (results) => {
        const deletedIds = new Set<number>();
        const blocked: string[] = [];

        for (const r of results) {
          if (r.ok) {
            deletedIds.add(r.id);
            this.selectedIds.delete(r.id);
          } else {
            const title = titleById.get(r.id) ?? `#${r.id}`;
            blocked.push(r.message ? `${title}: ${r.message}` : title);
          }
        }

        if (deletedIds.size > 0) {
          this.apiBooks = this.apiBooks.filter(
            (b) => b.bookId === undefined || !deletedIds.has(b.bookId),
          );
          this.booksVersion++;
          this.lastMetaKey = '';
        }

        this.confirmBulkDelete = false;
        this.deletingBooks = false;

        if (this.selectedIds.size === 0) {
          this.deleteMode = false;
        }

        if (blocked.length > 0) {
          this.noticeMessage = `Could not remove: ${blocked.join(' ')}`;
          this.cdr.markForCheck();
          return;
        }

        this.restoreFocus();
        this.cdr.markForCheck();
      },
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
      window.setTimeout(() => target.focus(), 0);
    }
  }

  private focusLater(getEl: () => HTMLElement | undefined): void {
    window.setTimeout(() => getEl()?.focus(), 0);
  }

  addBook(): void {
    this.rememberFocus();
    this.editingBookId = null;
    this.formError = null;
    this.formBook = this.emptyBook();
    this.showForm = true;
    this.focusLater(() => this.titleInput?.nativeElement);
  }

  editBook(book: Book): void {
    this.rememberFocus();
    this.editingBookId = book.bookId ?? null;
    this.formError = null;
    this.formBook = { ...book };
    this.showForm = true;
    this.focusLater(() => this.titleInput?.nativeElement);
  }

  saveBook(): void {
  if (this.savingBook) return;

  this.formError = null;
  this.savingBook = true;

  if (this.editingBookId === null) {
    this.booksService
      .create(this.formBook)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (created) => {
          this.apiBooks = [created, ...this.apiBooks];
          this.booksVersion++;
          this.lastMetaKey = '';
          this.savingBook = false;
          this.closeForm();
          this.cdr.markForCheck();
        },
        error: (err: Error) => {
          this.formError = err.message;
          this.savingBook = false;
          this.cdr.markForCheck();
        },
      });
    return;
  }

  const targetId = this.editingBookId;
  this.booksService
    .update(targetId, this.formBook)
    .pipe(takeUntilDestroyed(this.destroyRef))
    .subscribe({
      next: (updated) => {
        this.apiBooks = this.apiBooks.map((b) => (b.bookId === targetId ? updated : b));
        this.booksVersion++;
        this.lastMetaKey = '';
        this.savingBook = false;
        this.closeForm();
        this.cdr.markForCheck();
      },
      error: (err: Error) => {
        this.formError = err.message;
        this.savingBook = false;
        this.cdr.markForCheck();
      },
    });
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
      this.cancelBulkDelete();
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
    this.formError = null;
    this.formBook = this.emptyBook();
    this.restoreFocus();
  }

  goHome(event: MouseEvent): void {
    this.transition.navigate('/overview', event);
  }
}
