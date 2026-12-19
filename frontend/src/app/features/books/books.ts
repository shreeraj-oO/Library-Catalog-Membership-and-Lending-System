import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { LibraryStore } from '../../core/library-store';
import { Book } from '../../core/models/library.models';
import { RingTransitionService } from '../../core/ring-transition.service';

@Component({
  selector: 'app-books',
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './books.html',
  styleUrl: './books.css',
})
export class Books {
  private readonly store = inject(LibraryStore);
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

  get books(): Book[] {
    return this.store.books;
  }

  get categories(): string[] {
    return [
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
  }

  get publishers(): string[] {
    return ['All', ...new Set(this.books.map((book) => book.publisher))].sort((a, b) =>
      a === 'All' ? -1 : b === 'All' ? 1 : a.localeCompare(b),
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
    return this.books.filter((book) => {
      const matchesSearch =
        !search ||
        [book.title, book.authorName, book.isbn, book.publisher].some((value) =>
          value.toLowerCase().includes(search),
        );
      const matchesCategory =
        this.selectedCategory === 'All' || book.category === this.selectedCategory;
      const matchesPublisher =
        this.selectedPublisher === 'All' || book.publisher === this.selectedPublisher;
      const matchesYearFrom =
        this.yearFrom === null || String(this.yearFrom) === '' || book.publicationYear >= Number(this.yearFrom);
      const matchesYearTo =
        this.yearTo === null || String(this.yearTo) === '' || book.publicationYear <= Number(this.yearTo);

      return (
        matchesSearch && matchesCategory && matchesPublisher && matchesYearFrom && matchesYearTo
      );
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
    this.store.saveBook(this.formBook);
    this.closeForm();
  }

  deleteBook(id?: number): void {
    if (id === undefined || !window.confirm('Remove this book from the catalogue?')) return;
    if (!this.store.removeBook(id)) {
      window.alert('This book has copies or reservations and cannot be removed.');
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
