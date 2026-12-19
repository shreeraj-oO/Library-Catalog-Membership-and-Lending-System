import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { LibraryStore } from '../../core/library-store';
import { Book } from '../../core/models/library.models';

@Component({
  selector: 'app-books',
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './books.html',
  styleUrl: './books.css',
})
export class Books {
  private readonly store = inject(LibraryStore);

  searchTerm = '';
  selectedCategory = 'All';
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

  get filteredBooks(): Book[] {
    const search = this.searchTerm.trim().toLowerCase();
    return this.books.filter((book) => {
      const matchesSearch = [book.title, book.authorName, book.isbn].some((value) =>
        value.toLowerCase().includes(search),
      );
      return (
        matchesSearch &&
        (this.selectedCategory === 'All' || book.category === this.selectedCategory)
      );
    });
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
}
