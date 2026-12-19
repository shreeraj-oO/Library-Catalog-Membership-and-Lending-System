import { Injectable, signal } from '@angular/core';
import {
  Book,
  BookCopy,
  Loan,
  LoanStatus,
  Member,
  Reservation,
} from './models/library.models';

export interface StoreResult {
  ok: boolean;
  error?: string;
}

export interface CopyCounts {
  total: number;
  available: number;
  issued: number;
  maintenance: number;
}

const OPEN_LOAN_STATUSES: LoanStatus[] = ['ACTIVE', 'OVERDUE'];
const MS_PER_DAY = 86_400_000;

function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseUtcDay(iso: string): number {
  return Date.parse(`${iso}T00:00:00Z`);
}

/** Shared in-memory store aligned with main's Spring Boot DTOs and business rules. */
@Injectable({ providedIn: 'root' })
export class LibraryStore {
  /** Bumped on every mutation so memoized views refresh cleanly. */
  readonly version = signal(0);

  /** Persists home-page branch batch cycling across visits to secondary pages. */
  branchVisitOffset = 0;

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

  private bump(): void {
    this.rebuildIndexesIfNeeded();
    this.version.update((v) => v + 1);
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

  // --- O(1) Lookups & Cross-links ---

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

  bookTitleForCopy(copyId: number): string {
    const copy = this.copyById(copyId);
    return copy ? this.bookTitle(copy.bookId) : this.copyName(copyId);
  }

  copyCountsForBook(bookId: number): CopyCounts {
    let total = 0;
    let available = 0;
    let issued = 0;
    let maintenance = 0;
    for (const copy of this.copies) {
      if (copy.bookId !== bookId) continue;
      total++;
      if (copy.copyStatus === 'AVAILABLE') available++;
      else if (copy.copyStatus === 'ISSUED') issued++;
      else maintenance++;
    }
    return { total, available, issued, maintenance };
  }

  activeLoanForCopy(copyId: number): Loan | undefined {
    return this.loans.find(
      (loan) => loan.copyId === copyId && OPEN_LOAN_STATUSES.includes(loan.loanStatus),
    );
  }

  activeLoansForMember(memberId: number): Loan[] {
    return this.loans.filter(
      (loan) => loan.memberId === memberId && OPEN_LOAN_STATUSES.includes(loan.loanStatus),
    );
  }

  daysBetween(fromIso: string, toIso: string): number {
    return Math.max(0, Math.round((parseUtcDay(toIso) - parseUtcDay(fromIso)) / MS_PER_DAY));
  }

  loanDurationLabel(loan: Loan): string {
    if (loan.loanStatus === 'RETURNED' && loan.returnDate) {
      const days = this.daysBetween(loan.issueDate, loan.returnDate);
      return `Returned in ${days}d`;
    }
    const today = todayIso();
    const held = this.daysBetween(loan.issueDate, today);
    const overdue = Math.round((parseUtcDay(today) - parseUtcDay(loan.dueDate)) / MS_PER_DAY);
    if (overdue > 0) {
      return `${held}d held · ${overdue}d overdue`;
    }
    return `${held}d held`;
  }

  nextLoanNumber(): string {
    const year = new Date().getFullYear();
    const next = Math.max(0, ...this.loans.map((l) => l.loanId ?? 0)) + 1;
    return `LN-${year}-${String(next).padStart(3, '0')}`;
  }

  nextAccessionNumber(): string {
    const maxNum = this.copies.reduce((max, c) => {
      const m = /(\d+)$/.exec(c.accessionNumber);
      return m ? Math.max(max, Number(m[1])) : max;
    }, 1000);
    return `ACC-${maxNum + 1}`;
  }

  nextMembershipNumber(): string {
    const year = new Date().getFullYear();
    const next = Math.max(0, ...this.members.map((m) => m.memberId ?? 0)) + 1;
    return `MEM-${year}-${String(next).padStart(3, '0')}`;
  }

  // --- Books CRUD (/api/books) ---

  saveBook(book: Book): StoreResult {
    const isbn = book.isbn.trim();
    if (
      this.books.some(
        (existing) => existing.isbn === isbn && existing.bookId !== book.bookId,
      )
    ) {
      return { ok: false, error: `ISBN already exists: ${isbn}` };
    }
    const normalized: Book = {
      ...book,
      isbn,
      title: book.title.trim(),
      authorName: book.authorName.trim(),
      publisher: book.publisher.trim(),
      publicationYear: Number(book.publicationYear),
    };
    if (normalized.bookId !== undefined) {
      this.books = this.books.map((existing) =>
        existing.bookId === normalized.bookId ? normalized : existing,
      );
    } else {
      const bookId = Math.max(0, ...this.books.map((existing) => existing.bookId ?? 0)) + 1;
      this.books = [...this.books, { ...normalized, bookId }];
    }
    this.bump();
    return { ok: true };
  }

  removeBook(id: number): boolean {
    if (
      this.copies.some((copy) => copy.bookId === id) ||
      this.reservations.some((item) => item.bookId === id)
    ) {
      return false;
    }
    this.books = this.books.filter((book) => book.bookId !== id);
    this.bump();
    return true;
  }

  // --- Book Copies CRUD (/api/book-copies) ---

  saveCopy(copy: BookCopy): StoreResult {
    const accessionNumber = copy.accessionNumber.trim();
    if (
      this.copies.some(
        (existing) =>
          existing.accessionNumber === accessionNumber && existing.copyId !== copy.copyId,
      )
    ) {
      return { ok: false, error: `Accession number already exists: ${accessionNumber}` };
    }
    const normalized: BookCopy = {
      ...copy,
      bookId: Number(copy.bookId),
      accessionNumber,
      shelfLocation: copy.shelfLocation.trim(),
      conditionNotes: (copy.conditionNotes ?? '').trim(),
    };
    if (normalized.copyId !== undefined) {
      const existing = this.copyById(normalized.copyId);
      if (
        existing &&
        existing.copyStatus === 'ISSUED' &&
        normalized.copyStatus !== 'ISSUED' &&
        this.activeLoanForCopy(normalized.copyId)
      ) {
        return {
          ok: false,
          error: `Return the active loan before changing copy status: ${existing.accessionNumber}`,
        };
      }
      this.copies = this.copies.map((item) =>
        item.copyId === normalized.copyId ? normalized : item,
      );
    } else {
      if (normalized.copyStatus === 'ISSUED') {
        return {
          ok: false,
          error: 'New copies cannot be created with ISSUED status; issue a loan instead.',
        };
      }
      const copyId = Math.max(0, ...this.copies.map((existing) => existing.copyId ?? 0)) + 1;
      this.copies = [...this.copies, { ...normalized, copyId }];
    }
    this.bump();
    return { ok: true };
  }

  removeCopy(id: number): StoreResult {
    const copy = this.copyById(id);
    if (!copy) return { ok: false, error: 'Copy not found.' };
    if (this.activeLoanForCopy(id)) {
      return { ok: false, error: `Cannot delete copy with an active loan: ${copy.accessionNumber}` };
    }
    if (this.loans.some((loan) => loan.copyId === id)) {
      return { ok: false, error: `Cannot delete copy with loan history: ${copy.accessionNumber}` };
    }
    this.copies = this.copies.filter((c) => c.copyId !== id);
    this.bump();
    return { ok: true };
  }

  // --- Members CRUD (/api/members) ---

  saveMember(member: Member): StoreResult {
    const membershipNumber = member.membershipNumber.trim();
    const email = member.email.trim();
    if (
      this.members.some(
        (existing) =>
          existing.membershipNumber === membershipNumber &&
          existing.memberId !== member.memberId,
      )
    ) {
      return { ok: false, error: `Membership number already exists: ${membershipNumber}` };
    }
    if (
      this.members.some(
        (existing) =>
          existing.email.toLowerCase() === email.toLowerCase() &&
          existing.memberId !== member.memberId,
      )
    ) {
      return { ok: false, error: `Email already exists: ${email}` };
    }
    const normalized: Member = {
      ...member,
      membershipNumber,
      fullName: member.fullName.trim(),
      email,
      phone: member.phone.trim(),
    };
    if (normalized.memberId !== undefined) {
      this.members = this.members.map((existing) =>
        existing.memberId === normalized.memberId ? normalized : existing,
      );
    } else {
      const memberId = Math.max(0, ...this.members.map((existing) => existing.memberId ?? 0)) + 1;
      this.members = [...this.members, { ...normalized, memberId }];
    }
    this.bump();
    return { ok: true };
  }

  removeMember(id: number): StoreResult {
    const member = this.memberIndex.get(id);
    const label = member?.membershipNumber ?? this.memberName(id);
    if (this.activeLoansForMember(id).length > 0) {
      return { ok: false, error: `Cannot delete member with active loans: ${label}` };
    }
    if (this.loans.some((l) => l.memberId === id)) {
      return {
        ok: false,
        error: `Cannot delete member with loan history (deactivate instead): ${label}`,
      };
    }
    if (this.reservations.some((r) => r.memberId === id && r.reservationStatus === 'ACTIVE')) {
      return { ok: false, error: `Cannot delete member with active reservations: ${label}` };
    }
    if (this.reservations.some((r) => r.memberId === id)) {
      return {
        ok: false,
        error: `Cannot delete member with reservation history (deactivate instead): ${label}`,
      };
    }
    this.members = this.members.filter((m) => m.memberId !== id);
    this.bump();
    return { ok: true };
  }

  // --- Loans CRUD (/api/loans — mirrors LoanService rules on main) ---

  saveLoan(loan: Loan): StoreResult {
    if (loan.dueDate < loan.issueDate) {
      return { ok: false, error: 'Due date cannot be before issue date.' };
    }

    if (loan.loanId === undefined) {
      const loanNumber = loan.loanNumber.trim();
      if (this.loans.some((existing) => existing.loanNumber === loanNumber)) {
        return { ok: false, error: `Loan number already exists: ${loanNumber}` };
      }
      const copy = this.copyById(Number(loan.copyId));
      if (!copy) return { ok: false, error: 'Selected copy not found.' };
      if (copy.copyStatus !== 'AVAILABLE' || this.activeLoanForCopy(copy.copyId!)) {
        return { ok: false, error: `Copy is not available for loan: ${copy.accessionNumber}` };
      }
      const member = this.memberIndex.get(Number(loan.memberId));
      if (!member) return { ok: false, error: 'Selected member not found.' };
      if (member.memberStatus !== 'ACTIVE') {
        return { ok: false, error: `Member is not ACTIVE: ${member.membershipNumber}` };
      }

      // Mark copy ISSUED atomically with new ACTIVE loan
      this.copies = this.copies.map((c) =>
        c.copyId === copy.copyId ? { ...c, copyStatus: 'ISSUED' } : c,
      );
      const loanId = Math.max(0, ...this.loans.map((l) => l.loanId ?? 0)) + 1;
      this.loans = [
        ...this.loans,
        {
          loanId,
          loanNumber,
          copyId: Number(loan.copyId),
          memberId: Number(loan.memberId),
          issueDate: loan.issueDate,
          dueDate: loan.dueDate,
          returnDate: null,
          loanStatus: 'ACTIVE',
        },
      ];
      this.bump();
      return { ok: true };
    }

    // Update existing loan (matches LoanService.update)
    const existing = this.loans.find((l) => l.loanId === loan.loanId);
    if (!existing) return { ok: false, error: 'Loan not found.' };
    if (existing.loanStatus === 'RETURNED' && loan.loanStatus !== 'RETURNED') {
      return {
        ok: false,
        error: 'Returned loans cannot be reopened; create a new loan instead.',
      };
    }

    const returning = loan.loanStatus === 'RETURNED' || Boolean(loan.returnDate);
    let nextStatus = loan.loanStatus;
    let nextReturnDate = existing.returnDate ?? null;

    if (returning && existing.loanStatus !== 'RETURNED') {
      nextReturnDate = loan.returnDate || todayIso();
      nextStatus = 'RETURNED';
      this.copies = this.copies.map((c) =>
        c.copyId === existing.copyId
          ? { ...c, copyStatus: loan.damaged ? 'MAINTENANCE' : 'AVAILABLE' }
          : c,
      );
    }

    this.loans = this.loans.map((l) =>
      l.loanId === existing.loanId
        ? {
            ...l,
            issueDate: loan.issueDate,
            dueDate: loan.dueDate,
            returnDate: nextReturnDate,
            loanStatus: nextStatus,
          }
        : l,
    );
    this.bump();
    return { ok: true };
  }

  returnLoan(loanId: number, returnDate?: string, damaged = false): StoreResult {
    const existing = this.loans.find((l) => l.loanId === loanId);
    if (!existing) return { ok: false, error: 'Loan not found.' };
    return this.saveLoan({
      ...existing,
      returnDate: returnDate || todayIso(),
      loanStatus: 'RETURNED',
      damaged,
    });
  }

  removeLoan(id: number): StoreResult {
    const existing = this.loans.find((l) => l.loanId === id);
    if (!existing) return { ok: false, error: 'Loan not found.' };
    if (existing.loanStatus !== 'RETURNED') {
      return { ok: false, error: `Return ${existing.loanNumber} before deleting it.` };
    }
    this.loans = this.loans.filter((l) => l.loanId !== id);
    this.bump();
    return { ok: true };
  }

  // --- Reservations CRUD (/api/reservations) ---

  saveReservation(reservation: Reservation): StoreResult {
    if (reservation.expiryDate < reservation.reservationDate) {
      return { ok: false, error: 'Expiry date cannot be before reservation date.' };
    }
    const normalized: Reservation = {
      ...reservation,
      bookId: Number(reservation.bookId),
      memberId: Number(reservation.memberId),
    };

    if (normalized.reservationId !== undefined) {
      const existing = this.reservations.find(
        (r) => r.reservationId === normalized.reservationId,
      );
      if (!existing) return { ok: false, error: 'Reservation not found.' };
      const nextStatus = normalized.reservationStatus ?? existing.reservationStatus;
      if (
        nextStatus === 'ACTIVE' &&
        this.reservations.some(
          (r) =>
            r.reservationId !== normalized.reservationId &&
            r.bookId === existing.bookId &&
            r.memberId === existing.memberId &&
            r.reservationStatus === 'ACTIVE',
        )
      ) {
        return {
          ok: false,
          error: 'Member already has an active reservation for this book.',
        };
      }
      this.reservations = this.reservations.map((item) =>
        item.reservationId === normalized.reservationId
          ? {
              ...existing,
              reservationDate: normalized.reservationDate,
              expiryDate: normalized.expiryDate,
              reservationStatus: nextStatus,
            }
          : item,
      );
    } else {
      const member = this.memberIndex.get(normalized.memberId);
      if (!member) return { ok: false, error: 'Selected member not found.' };
      if (member.memberStatus !== 'ACTIVE') {
        return { ok: false, error: `Member is not ACTIVE: ${member.membershipNumber}` };
      }
      if (
        this.reservations.some(
          (r) =>
            r.bookId === normalized.bookId &&
            r.memberId === normalized.memberId &&
            r.reservationStatus === 'ACTIVE',
        )
      ) {
        return {
          ok: false,
          error: 'Member already has an active reservation for this book.',
        };
      }
      const reservationId =
        Math.max(0, ...this.reservations.map((existing) => existing.reservationId ?? 0)) + 1;
      this.reservations = [...this.reservations, { ...normalized, reservationId }];
    }
    this.bump();
    return { ok: true };
  }

  removeReservation(id: number): StoreResult {
    this.reservations = this.reservations.filter((r) => r.reservationId !== id);
    this.bump();
    return { ok: true };
  }
}
