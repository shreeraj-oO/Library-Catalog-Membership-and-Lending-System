import { Injectable, signal } from '@angular/core';
import { Book, BookCopy, Loan, Member, Reservation } from './models/library.models';

/** Shared in-memory records for the frontend's sample workspace. */
@Injectable({ providedIn: 'root' })
export class LibraryStore {
  /** Bumped on every mutation so memoized views refresh cleanly even when lengths match. */
  readonly version = signal(0);

  books: Book[] = [
    {
      bookId: 1,
      isbn: '9780132350884',
      title: 'Clean Code',
      authorName: 'Robert C. Martin',
      publisher: 'Prentice Hall',
      category: 'Technology',
      publicationYear: 2008,
    },
    {
      bookId: 2,
      isbn: '9780262033848',
      title: 'Introduction to Algorithms',
      authorName: 'Thomas H. Cormen',
      publisher: 'MIT Press',
      category: 'Technology',
      publicationYear: 2009,
    },
    {
      bookId: 3,
      isbn: '9780141439518',
      title: 'Pride and Prejudice',
      authorName: 'Jane Austen',
      publisher: 'Penguin Classics',
      category: 'Fiction',
      publicationYear: 1813,
    },
    {
      bookId: 4,
      isbn: '9780451524935',
      title: '1984',
      authorName: 'George Orwell',
      publisher: 'Signet Classics',
      category: 'Fiction',
      publicationYear: 1949,
    },
    {
      bookId: 5,
      isbn: '9780201633610',
      title: 'Design Patterns',
      authorName: 'Erich Gamma',
      publisher: 'Addison-Wesley',
      category: 'Technology',
      publicationYear: 1994,
    },
    {
      bookId: 6,
      isbn: '9780134685991',
      title: 'Effective Java',
      authorName: 'Joshua Bloch',
      publisher: 'Addison-Wesley',
      category: 'Technology',
      publicationYear: 2018,
    },
  ];

  copies: BookCopy[] = [
    {
      copyId: 1,
      bookId: 1,
      accessionNumber: 'ACC-1001',
      shelfLocation: 'CS-A1',
      copyStatus: 'ISSUED',
      conditionNotes: 'Good condition',
    },
    {
      copyId: 2,
      bookId: 1,
      accessionNumber: 'ACC-1002',
      shelfLocation: 'CS-A1',
      copyStatus: 'AVAILABLE',
      conditionNotes: 'New copy',
    },
    {
      copyId: 3,
      bookId: 5,
      accessionNumber: 'ACC-1003',
      shelfLocation: 'CS-B2',
      copyStatus: 'AVAILABLE',
      conditionNotes: 'Minor cover wear',
    },
    {
      copyId: 4,
      bookId: 6,
      accessionNumber: 'ACC-1004',
      shelfLocation: 'CS-A3',
      copyStatus: 'MAINTENANCE',
      conditionNotes: 'Loose binding',
    },
  ];

  members: Member[] = [
    {
      memberId: 1,
      membershipNumber: 'MEM-2026-001',
      fullName: 'Aarav Sharma',
      email: 'aarav.sharma@example.com',
      phone: '9876543210',
      joinDate: '2026-01-10',
      memberStatus: 'ACTIVE',
    },
    {
      memberId: 2,
      membershipNumber: 'MEM-2026-002',
      fullName: 'Priya Nair',
      email: 'priya.nair@example.com',
      phone: '9876543211',
      joinDate: '2026-02-15',
      memberStatus: 'ACTIVE',
    },
    {
      memberId: 3,
      membershipNumber: 'MEM-2026-003',
      fullName: 'Rohan Verma',
      email: 'rohan.verma@example.com',
      phone: '9876543212',
      joinDate: '2026-03-01',
      memberStatus: 'INACTIVE',
    },
  ];

  loans: Loan[] = [
    {
      loanId: 1,
      loanNumber: 'LN-2026-001',
      copyId: 1,
      memberId: 1,
      issueDate: '2026-12-01',
      dueDate: '2026-12-15',
      returnDate: null,
      loanStatus: 'OVERDUE',
    },
  ];

  reservations: Reservation[] = [
    {
      reservationId: 1,
      bookId: 1,
      memberId: 2,
      reservationDate: '2026-12-10',
      expiryDate: '2026-12-17',
      reservationStatus: 'ACTIVE',
    },
  ];

  private bookIndex = new Map<number, Book>();
  private memberIndex = new Map<number, Member>();
  private copyIndex = new Map<number, BookCopy>();
  private indexedBooksRef: Book[] | null = null;
  private indexedMembersRef: Member[] | null = null;
  private indexedCopiesRef: BookCopy[] | null = null;

  constructor() {
    this.rebuildIndexesIfNeeded();
  }

  private rebuildIndexesIfNeeded(): void {
    if (this.indexedBooksRef !== this.books) {
      this.bookIndex = new Map(
        this.books
          .filter((b): b is Book & { bookId: number } => b.bookId !== undefined)
          .map((b) => [b.bookId, b]),
      );
      this.indexedBooksRef = this.books;
    }
    if (this.indexedMembersRef !== this.members) {
      this.memberIndex = new Map(
        this.members
          .filter((m): m is Member & { memberId: number } => m.memberId !== undefined)
          .map((m) => [m.memberId, m]),
      );
      this.indexedMembersRef = this.members;
    }
    if (this.indexedCopiesRef !== this.copies) {
      this.copyIndex = new Map(
        this.copies
          .filter((c): c is BookCopy & { copyId: number } => c.copyId !== undefined)
          .map((c) => [c.copyId, c]),
      );
      this.indexedCopiesRef = this.copies;
    }
  }

  bookTitle(id: number): string {
    this.rebuildIndexesIfNeeded();
    return this.bookIndex.get(id)?.title ?? `Book #${id}`;
  }

  memberName(id: number): string {
    this.rebuildIndexesIfNeeded();
    return this.memberIndex.get(id)?.fullName ?? `Member #${id}`;
  }

  copyName(id: number): string {
    this.rebuildIndexesIfNeeded();
    return this.copyIndex.get(id)?.accessionNumber ?? `Copy #${id}`;
  }

  copyById(id: number): BookCopy | undefined {
    this.rebuildIndexesIfNeeded();
    return this.copyIndex.get(id);
  }

  saveBook(book: Book): void {
    if (book.bookId !== undefined) {
      this.books = this.books.map((existing) =>
        existing.bookId === book.bookId ? { ...book } : existing,
      );
    } else {
      const bookId = Math.max(0, ...this.books.map((existing) => existing.bookId ?? 0)) + 1;
      this.books = [...this.books, { ...book, bookId }];
    }
    this.rebuildIndexesIfNeeded();
    this.version.update((v) => v + 1);
  }

  removeBook(id: number): boolean {
    if (
      this.copies.some((copy) => copy.bookId === id) ||
      this.reservations.some((item) => item.bookId === id)
    ) {
      return false;
    }
    this.books = this.books.filter((book) => book.bookId !== id);
    this.rebuildIndexesIfNeeded();
    this.version.update((v) => v + 1);
    return true;
  }
}
