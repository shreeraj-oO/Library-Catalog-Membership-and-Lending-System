
import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Book } from '../../core/models/library.models';

@Component({
  selector: 'app-books',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './books.html',
  styleUrl: './books.css'
})
export class Books {

  // Temporary sample book records
  books: Book[] = [
    {
      bookId: 1,
      isbn: '9780132350884',
      title: 'Clean Code',
      authorName: 'Robert C. Martin',
      publisher: 'Prentice Hall',
      category: 'Technology',
      publicationYear: 2008
    },
    {
      bookId: 2,
      isbn: '9780262033848',
      title: 'Introduction to Algorithms',
      authorName: 'Thomas H. Cormen',
      publisher: 'MIT Press',
      category: 'Technology',
      publicationYear: 2009
    },
    {
      bookId: 3,
      isbn: '9780141439518',
      title: 'Pride and Prejudice',
      authorName: 'Jane Austen',
      publisher: 'Penguin Classics',
      category: 'Fiction',
      publicationYear: 1813
    },
    {
      bookId: 4,
      isbn: '9780451524935',
      title: '1984',
      authorName: 'George Orwell',
      publisher: 'Signet Classics',
      category: 'Fiction',
      publicationYear: 1949
    }
    
  ];

  searchTerm = '';
  selectedCategory = 'All';
  showForm = false;
  editingBookId: number | null = null;

  categories = [
    'All',
    'Technology',
    'Fiction',
    'Science',
    'History',
    'Education'
  ];
  currentYear = new Date().getFullYear();
  formBook: Book = this.emptyBook();

  // Return books matching the search and category
  get filteredBooks(): Book[] {
    return this.books.filter(book => {
      const search = this.searchTerm.toLowerCase();

      const matchesSearch =
        book.title.toLowerCase().includes(search) ||
        book.authorName.toLowerCase().includes(search) ||
        book.isbn.toLowerCase().includes(search);

      const matchesCategory =
        this.selectedCategory === 'All' ||
        book.category === this.selectedCategory;

      return matchesSearch && matchesCategory;
    });
  }

  // Create an empty book object
  emptyBook(): Book {
    return {
      isbn: '',
      title: '',
      authorName: '',
      publisher: '',
      category: 'Technology',
      publicationYear: new Date().getFullYear()
    };
  }

  // Open the form for adding a book
  addBook(): void {
    this.editingBookId = null;
    this.formBook = this.emptyBook();
    this.showForm = true;
  }

  // Open the form with existing book details
  editBook(book: Book): void {
    this.editingBookId = book.bookId ?? null;
    this.formBook = { ...book };
    this.showForm = true;
  }

  // Save a new book or update an existing book
  saveBook(): void {
    if (this.editingBookId !== null) {
      this.books = this.books.map(book =>
        book.bookId === this.editingBookId
          ? { ...this.formBook, bookId: this.editingBookId }
          : book
      );
    } else {
      const newId = Math.max(
        0,
        ...this.books.map(book => book.bookId ?? 0)
      ) + 1;

      this.books = [
        ...this.books,
        { ...this.formBook, bookId: newId }
      ];
    }

    this.closeForm();
  }

  // Delete a book
  deleteBook(id?: number): void {
    if (id === undefined) return;

    const confirmed = window.confirm(
      'Are you sure you want to delete this book?'
    );

    if (confirmed) {
      this.books = this.books.filter(
        book => book.bookId !== id
      );
    }
  }

  // Close the form
  closeForm(): void {
    this.showForm = false;
    this.editingBookId = null;
    this.formBook = this.emptyBook();
  }
}
