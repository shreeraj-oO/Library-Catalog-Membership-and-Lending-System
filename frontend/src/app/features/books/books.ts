import { ChangeDetectionStrategy, Component, HostListener, OnInit, inject } from '@angular/core';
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

  private lastMetaKey = '';
  private cachedCategories: string[] = [];
  private cachedPublishers: string[] = [];

  ngOnInit(): void {
    const initialSearch = this.route.snapshot.queryParamMap.get('search');
    if (initialSearch) {
      this.searchTerm = initialSearch;
    }
  }

  @HostListener('window:keydown.escape')
  onEscape(): void {
    if (this.showForm) {
      this.closeForm();
    }
  }

  get books(): Book[] {
    return this.store.books;
  }

  private refreshMetaIfNeeded(): void {
    const key = this.books.map((b) => `${b.category}:${b.publisher}`).join('|');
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

  addBook(): void {
    this.editingBookId = null;
    this.formBook = this.emptyBook();
    this.showForm = true;
  }

  editBook(book: Book): void {
    this.editingBookId = book.bookId ?? null;
    this.formBook = { ...book };
    this.showForm = true;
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

  deleteBook(id?: number): void {
    if (id === undefined || !window.confirm('Remove this book from the catalogue?')) return;
    if (!this.store.removeBook(id)) {
      window.alert('This book has copies or reservations and cannot be removed.');
    }
  }

  onOverlayClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.closeForm();
    }
  }

  closeForm(): void {
    this.showForm = false;
    this.editingBookId = null;
    this.formBook = this.emptyBook();
  }

  goHome(event: MouseEvent): void {
    this.transition.navigate('/overview', event);
  }
}
