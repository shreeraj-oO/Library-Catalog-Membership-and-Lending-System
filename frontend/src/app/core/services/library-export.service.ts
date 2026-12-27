import { Injectable, inject } from '@angular/core';
import { Observable, forkJoin, map } from 'rxjs';
import { Book, BookCopy, Loan, Member, Reservation } from '../models/library.models';
import { ExportColumn, ExportEntity } from './csv-export.service';
import { BookCopiesService } from './book-copies.service';
import { BooksService } from './books.service';
import { LoansService } from './loans.service';
import { MembersService } from './members.service';
import { ReservationsService } from './reservations.service';
import { ExportEntityConfig } from '../../shared/components/export-modal';

export interface CurrentPageExportOverride {
  entity: ExportEntity;
  filteredRows: unknown[];
}

interface ActivePageProvider {
  entity: ExportEntity;
  getFilteredRows: () => unknown[];
}

export interface ExportCopyRow extends BookCopy {
  bookTitle: string;
}

export interface ExportLoanRow extends Loan {
  bookTitle: string;
  accessionNumber: string;
  memberName: string;
  membershipNumber: string;
}

export interface ExportReservationRow extends Reservation {
  bookTitle: string;
  memberName: string;
  membershipNumber: string;
}

@Injectable({ providedIn: 'root' })
export class LibraryExportService {
  private readonly booksService = inject(BooksService);
  private readonly bookCopiesService = inject(BookCopiesService);
  private readonly membersService = inject(MembersService);
  private readonly loansService = inject(LoansService);
  private readonly reservationsService = inject(ReservationsService);
  private activePageProvider: ActivePageProvider | null = null;

  registerActivePage(entity: ExportEntity, getFilteredRows: () => unknown[]): void {
    this.activePageProvider = { entity, getFilteredRows };
  }

  clearActivePage(entity: ExportEntity): void {
    if (this.activePageProvider?.entity === entity) {
      this.activePageProvider = null;
    }
  }

  loadAllConfigs(override?: CurrentPageExportOverride): Observable<ExportEntityConfig[]> {
    const resolvedOverride =
      override ??
      (this.activePageProvider
        ? {
            entity: this.activePageProvider.entity,
            filteredRows: this.activePageProvider.getFilteredRows(),
          }
        : undefined);
    return forkJoin({
      books: this.booksService.getAll(),
      copies: this.bookCopiesService.getAll(),
      members: this.membersService.getAll(),
      loans: this.loansService.getAll(),
      reservations: this.reservationsService.getAll(),
    }).pipe(map((data) => this.buildConfigs(data, resolvedOverride)));
  }

  private buildConfigs(
    data: {
      books: Book[];
      copies: BookCopy[];
      members: Member[];
      loans: Loan[];
      reservations: Reservation[];
    },
    override?: CurrentPageExportOverride,
  ): ExportEntityConfig[] {
    const bookById = new Map<number, Book>();
    for (const b of data.books) {
      if (b.bookId !== undefined) bookById.set(b.bookId, b);
    }

    const copyById = new Map<number, BookCopy>();
    for (const c of data.copies) {
      if (c.copyId !== undefined) copyById.set(c.copyId, c);
    }

    const memberById = new Map<number, Member>();
    for (const m of data.members) {
      if (m.memberId !== undefined) memberById.set(m.memberId, m);
    }

    const copyRows: ExportCopyRow[] = data.copies.map((c) => ({
      ...c,
      bookTitle: bookById.get(c.bookId)?.title ?? `Book #${c.bookId}`,
    }));

    const loanRows: ExportLoanRow[] = data.loans.map((l) => {
      const copy = copyById.get(l.copyId);
      const member = memberById.get(l.memberId);
      return {
        ...l,
        bookTitle: copy ? (bookById.get(copy.bookId)?.title ?? `Book #${copy.bookId}`) : `Copy #${l.copyId}`,
        accessionNumber: copy?.accessionNumber ?? `Copy #${l.copyId}`,
        memberName: member?.fullName ?? `Member #${l.memberId}`,
        membershipNumber: member?.membershipNumber ?? '',
      };
    });

    const reservationRows: ExportReservationRow[] = data.reservations.map((r) => {
      const member = memberById.get(r.memberId);
      return {
        ...r,
        bookTitle: bookById.get(r.bookId)?.title ?? `Book #${r.bookId}`,
        memberName: member?.fullName ?? `Member #${r.memberId}`,
        membershipNumber: member?.membershipNumber ?? '',
      };
    });

    const categories = [
      'All',
      ...new Set([
        'Technology',
        'Fiction',
        'Science',
        'History',
        'Education',
        ...data.books.map((b) => b.category),
      ]),
    ];
    const publishers = ['All', ...new Set(data.books.map((b) => b.publisher))].sort((a, b) =>
      a === 'All' ? -1 : b === 'All' ? 1 : a.localeCompare(b),
    );

    const bookColumns: ExportColumn<Book>[] = [
      { key: 'bookId', label: 'Book ID', value: (b) => b.bookId },
      { key: 'isbn', label: 'ISBN', value: (b) => b.isbn },
      { key: 'title', label: 'Title', value: (b) => b.title },
      { key: 'authorName', label: 'Author', value: (b) => b.authorName },
      { key: 'publisher', label: 'Publisher', value: (b) => b.publisher },
      { key: 'category', label: 'Category', value: (b) => b.category },
      { key: 'publicationYear', label: 'Publication Year', value: (b) => b.publicationYear },
    ];

    const copyColumns: ExportColumn<ExportCopyRow>[] = [
      { key: 'copyId', label: 'Copy ID', value: (c) => c.copyId },
      { key: 'accessionNumber', label: 'Accession Number', value: (c) => c.accessionNumber },
      { key: 'bookTitle', label: 'Book Title', value: (c) => c.bookTitle },
      { key: 'shelfLocation', label: 'Shelf Location', value: (c) => c.shelfLocation },
      { key: 'copyStatus', label: 'Status', value: (c) => c.copyStatus },
      { key: 'conditionNotes', label: 'Condition Notes', value: (c) => c.conditionNotes ?? '' },
    ];

    const memberColumns: ExportColumn<Member>[] = [
      { key: 'memberId', label: 'Member ID', value: (m) => m.memberId },
      { key: 'membershipNumber', label: 'Membership Number', value: (m) => m.membershipNumber },
      { key: 'fullName', label: 'Full Name', value: (m) => m.fullName },
      { key: 'email', label: 'Email', value: (m) => m.email },
      { key: 'phone', label: 'Phone', value: (m) => m.phone },
      { key: 'joinDate', label: 'Join Date', value: (m) => m.joinDate },
      { key: 'memberStatus', label: 'Status', value: (m) => m.memberStatus },
    ];

    const loanColumns: ExportColumn<ExportLoanRow>[] = [
      { key: 'loanId', label: 'Loan ID', value: (l) => l.loanId },
      { key: 'loanNumber', label: 'Loan Number', value: (l) => l.loanNumber },
      { key: 'bookTitle', label: 'Book Title', value: (l) => l.bookTitle },
      { key: 'accessionNumber', label: 'Copy Accession', value: (l) => l.accessionNumber },
      { key: 'memberName', label: 'Member Name', value: (l) => l.memberName },
      { key: 'membershipNumber', label: 'Membership Number', value: (l) => l.membershipNumber },
      { key: 'issueDate', label: 'Issue Date', value: (l) => l.issueDate },
      { key: 'dueDate', label: 'Due Date', value: (l) => l.dueDate },
      { key: 'returnDate', label: 'Return Date', value: (l) => l.returnDate ?? '' },
      { key: 'loanStatus', label: 'Status', value: (l) => l.loanStatus },
    ];

    const reservationColumns: ExportColumn<ExportReservationRow>[] = [
      { key: 'reservationId', label: 'Reservation ID', value: (r) => r.reservationId },
      { key: 'bookTitle', label: 'Book Title', value: (r) => r.bookTitle },
      { key: 'memberName', label: 'Member Name', value: (r) => r.memberName },
      { key: 'membershipNumber', label: 'Membership Number', value: (r) => r.membershipNumber },
      { key: 'reservationDate', label: 'Reservation Date', value: (r) => r.reservationDate },
      { key: 'expiryDate', label: 'Expiry Date', value: (r) => r.expiryDate },
      { key: 'reservationStatus', label: 'Status', value: (r) => r.reservationStatus },
    ];

    const filteredFor = <T>(entity: ExportEntity, fallback: T[]): T[] => {
      if (!override || override.entity !== entity) return fallback;
      const ids = new Set(
        override.filteredRows.map((row: any) =>
          entity === 'books'
            ? row.bookId
            : entity === 'copies'
              ? row.copyId ?? row.id
              : entity === 'members'
                ? row.memberId ?? row.id
                : entity === 'loans'
                  ? row.loanId ?? row.id
                  : row.reservationId ?? row.id,
        ),
      );
      return fallback.filter((row: any) => {
        const id =
          entity === 'books'
            ? row.bookId
            : entity === 'copies'
              ? row.copyId
              : entity === 'members'
                ? row.memberId
                : entity === 'loans'
                  ? row.loanId
                  : row.reservationId;
        return ids.has(id);
      });
    };

    return [
      {
        entity: 'books',
        label: 'Catalogue',
        fileStemPrefix: 'catalogue',
        allRows: data.books,
        filteredRows: filteredFor('books', data.books),
        columns: bookColumns,
        sortOptions: [
          { key: 'title', label: 'Title' },
          { key: 'publicationYear', label: 'Year' },
          { key: 'authorName', label: 'Author' },
          { key: 'publisher', label: 'Publisher' },
        ],
        defaultSortKey: 'title',
        categories,
        publishers,
      },
      {
        entity: 'copies',
        label: 'Copies',
        fileStemPrefix: 'copies',
        allRows: copyRows,
        filteredRows: filteredFor('copies', copyRows),
        columns: copyColumns,
        sortOptions: [
          { key: 'accessionNumber', label: 'Accession #' },
          { key: 'bookTitle', label: 'Book Title' },
          { key: 'shelfLocation', label: 'Shelf' },
          { key: 'copyStatus', label: 'Status' },
        ],
        defaultSortKey: 'accessionNumber',
      },
      {
        entity: 'members',
        label: 'Members',
        fileStemPrefix: 'members',
        allRows: data.members,
        filteredRows: filteredFor('members', data.members),
        columns: memberColumns,
        sortOptions: [
          { key: 'fullName', label: 'Full Name' },
          { key: 'membershipNumber', label: 'Membership #' },
          { key: 'joinDate', label: 'Join Date' },
          { key: 'memberStatus', label: 'Status' },
        ],
        defaultSortKey: 'fullName',
      },
      {
        entity: 'loans',
        label: 'Loans',
        fileStemPrefix: 'loans',
        allRows: loanRows,
        filteredRows: filteredFor('loans', loanRows),
        columns: loanColumns,
        sortOptions: [
          { key: 'loanNumber', label: 'Loan #' },
          { key: 'issueDate', label: 'Issue Date' },
          { key: 'dueDate', label: 'Due Date' },
          { key: 'loanStatus', label: 'Status' },
        ],
        defaultSortKey: 'loanNumber',
      },
      {
        entity: 'reservations',
        label: 'Reservations',
        fileStemPrefix: 'reservations',
        allRows: reservationRows,
        filteredRows: filteredFor('reservations', reservationRows),
        columns: reservationColumns,
        sortOptions: [
          { key: 'reservationDate', label: 'Reserved Date' },
          { key: 'expiryDate', label: 'Expiry Date' },
          { key: 'bookTitle', label: 'Book Title' },
          { key: 'reservationStatus', label: 'Status' },
        ],
        defaultSortKey: 'reservationDate',
      },
    ];
  }
}
