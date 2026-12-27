import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../environments/environment';
import { routes } from '../../app.routes';
import { LibraryStore } from '../../core/library-store';
import {
  BookLookupService,
  isIsbnQuery,
  validateBookFields,
} from '../../core/services/book-lookup.service';
import { Records } from '../records/records';
import { BatchAdd, DEFAULT_LOAN_DAYS } from './batch-add';

describe('BookLookupService & BatchAdd', () => {
  let httpMock: HttpTestingController;
  let lookupService: BookLookupService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [BatchAdd, Records],
      providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    httpMock = TestBed.inject(HttpTestingController);
    lookupService = TestBed.inject(BookLookupService);
  });

  afterEach(() => {
    httpMock.verify();
  });

  function flushInitialSnapshots(store: LibraryStore): void {
    httpMock.expectOne(`${environment.apiBaseUrl}/books`).flush(store.books);
    httpMock.expectOne(`${environment.apiBaseUrl}/book-copies`).flush(store.copies);
    httpMock.expectOne(`${environment.apiBaseUrl}/members`).flush(store.members);
    httpMock.expectOne(`${environment.apiBaseUrl}/loans`).flush(store.loans);
    httpMock.expectOne(`${environment.apiBaseUrl}/reservations`).flush(store.reservations);
  }

  it('detects ISBN queries and validates Book constraints', () => {
    expect(isIsbnQuery('978-0-13-235088-4')).toBe(true);
    expect(isIsbnQuery('Clean Code')).toBe(false);
    const issues = validateBookFields({
      isbn: '123456789012345678901',
      title: '',
      authorName: 'Author',
      publisher: 'Press',
      category: '',
      publicationYear: 999,
    });
    expect(issues).toContain('ISBN exceeds 20 characters');
    expect(issues).toContain('Missing title');
    expect(issues).toContain('Missing category');
    expect(issues).toContain('Year must be between 1000 and 2100');
  });

  it('falls back to Google Books when Open Library returns 0 matches', () => {
    let emitted: unknown = null;
    lookupService.lookup('Atomic Habits').subscribe((res) => (emitted = res));

    const olReq = httpMock.expectOne((req) => req.url.startsWith('https://openlibrary.org/search.json'));
    olReq.flush({ docs: [] });

    const gbReq = httpMock.expectOne((req) => req.url.startsWith('https://www.googleapis.com/books/v1/volumes'));
    gbReq.flush({
      items: [
        {
          volumeInfo: {
            title: 'Atomic Habits',
            authors: ['James Clear'],
            publisher: 'Avery',
            publishedDate: '2018-10-16',
            categories: ['Self-Help'],
            industryIdentifiers: [{ type: 'ISBN_13', identifier: '9780735211292' }],
          },
        },
      ],
    });

    expect((emitted as { candidates: { isbn: string; source: string; category: string }[] }).candidates).toEqual([
      expect.objectContaining({
        isbn: '9780735211292',
        source: 'google-books',
        category: 'Education',
      }),
    ]);
  });

  it('surfaces explicit error when both lookup providers fail', () => {
    let errorMsg: string | undefined;
    lookupService.lookup('Offline Test Book').subscribe((res) => (errorMsg = res.error));

    httpMock
      .expectOne((req) => req.url.startsWith('https://openlibrary.org/search.json'))
      .flush('offline', { status: 0, statusText: 'Network Error' });
    httpMock
      .expectOne((req) => req.url.startsWith('https://www.googleapis.com/books/v1/volumes'))
      .flush('rate limit', { status: 429, statusText: 'Too Many Requests' });

    expect(errorMsg).toContain('Metadata lookup failed');
    expect(errorMsg).toContain('429');
  });

  it('never auto-commits on failed fetch and opens Conflict Resolution Modal on Done', () => {
    const store = TestBed.inject(LibraryStore);
    const fixture = TestBed.createComponent(BatchAdd);
    const comp = fixture.componentInstance;
    fixture.detectChanges();
    flushInitialSnapshots(store);

    const row = comp.bookRows[0];
    row.query = 'Nonexistent Book XYZ';
    comp.onBookQueryInput(row);
    expect(comp.bookRows.length).toBe(2); // auto-appended next blank row

    comp.triggerBookLookup(row);
    httpMock
      .expectOne((req) => req.url.startsWith('https://openlibrary.org/search.json'))
      .flush({ docs: [] });
    httpMock
      .expectOne((req) => req.url.startsWith('https://www.googleapis.com/books/v1/volumes'))
      .flush({ items: [] });

    expect(row.status).toBe('failed');
    comp.onDoneClick();
    expect(comp.showConflictModal).toBe(true);
    expect(comp.canCommit).toBe(false);
    // No POST /api/books should have fired
    httpMock.expectNone(`${environment.apiBaseUrl}/books`);
  });

  it('flags DB and intra-batch duplicate ISBNs and commits only after resolving/skipping', () => {
    const store = TestBed.inject(LibraryStore);
    const fixture = TestBed.createComponent(BatchAdd);
    const comp = fixture.componentInstance;
    fixture.detectChanges();
    flushInitialSnapshots(store);

    const r1 = comp.bookRows[0];
    r1.query = 'Clean Code';
    r1.isbn = store.books[0].isbn; // DB duplicate
    r1.title = 'Clean Code';
    r1.authorName = 'Robert C. Martin';
    r1.publisher = 'Prentice Hall';
    r1.category = 'Technology';
    r1.publicationYear = 2008;
    comp.onBookFieldChange(r1);
    expect(r1.status).toBe('conflict');

    const r2 = comp.bookRows[1];
    r2.query = 'Refactoring';
    r2.isbn = '9780134757599';
    r2.title = 'Refactoring';
    r2.authorName = 'Martin Fowler';
    r2.publisher = 'Addison-Wesley';
    r2.category = 'Technology';
    r2.publicationYear = 2018;
    comp.onBookFieldChange(r2);
    expect(r2.status).toBe('ready');

    comp.onDoneClick();
    expect(comp.showConflictModal).toBe(true);
    expect(comp.canCommit).toBe(false);

    // Skip the DB duplicate row -> Save unlocks and only r2 is posted
    comp.toggleSkip(r1);
    expect(comp.canCommit).toBe(true);
    comp.commitReadyRows();

    const post = httpMock.expectOne(`${environment.apiBaseUrl}/books`);
    expect(post.request.method).toBe('POST');
    expect(post.request.body.isbn).toBe('9780134757599');
    post.flush({ ...post.request.body, bookId: 99 });

    expect(comp.bannerSuccess).toContain('Saved 1 books record');
  });

  it('validates Copies, Members, Loans (+15d default), and Reservations batch tabs', () => {
    const store = TestBed.inject(LibraryStore);
    const fixture = TestBed.createComponent(BatchAdd);
    const comp = fixture.componentInstance;
    fixture.detectChanges();
    flushInitialSnapshots(store);

    // Copies: auto-incremented ACC-xxxx, blocks duplicate accession
    comp.activeTab = 'copies';
    const c1 = comp.copyRows[0];
    c1.shelfLocation = 'CS-Z1';
    comp.onCopyRowChange(c1);
    expect(c1.accessionNumber).toBe('ACC-1005');
    expect(comp.copyRows[1].accessionNumber).toBe('ACC-1006');
    c1.accessionNumber = store.copies[0].accessionNumber;
    comp.onCopyRowChange(c1);
    expect(c1.status).toBe('conflict');

    // Members: duplicate email flagged
    comp.activeTab = 'members';
    const m1 = comp.memberRows[0];
    m1.fullName = 'Dup User';
    m1.email = store.members[0].email;
    m1.phone = '9876500000';
    comp.onMemberRowChange(m1);
    expect(m1.status).toBe('conflict');
    expect(m1.issues.some((i) => i.includes('Email exists in DB'))).toBe(true);

    // Loans: defaults to 15 days and flags duplicate copyId in batch
    comp.activeTab = 'loans';
    const l1 = comp.loanRows[0];
    const diffDays = Math.round(
      (Date.parse(`${l1.dueDate}T00:00:00Z`) - Date.parse(`${l1.issueDate}T00:00:00Z`)) / 86_400_000,
    );
    expect(diffDays).toBe(DEFAULT_LOAN_DAYS);
    l1.copyId = 2;
    l1.memberId = 1;
    comp.onLoanRowChange(l1);
    const l2 = comp.loanRows[1];
    l2.copyId = 2;
    l2.memberId = 2;
    comp.onLoanRowChange(l2);
    expect(l1.status).toBe('conflict');
    expect(l2.status).toBe('conflict');

    // Reservations: duplicate active (bookId, memberId) in DB flagged
    comp.activeTab = 'reservations';
    const res1 = comp.reservationRows[0];
    res1.bookId = 1;
    res1.memberId = 2; // matches seeded ACTIVE reservation #1
    res1.reservationStatus = 'ACTIVE';
    comp.onReservationRowChange(res1);
    expect(res1.status).toBe('conflict');
  });

  it('computes Extended (+Xd) badge and calls PUT /api/loans/{id} on extend', () => {
    const fixture = TestBed.createComponent(Records);
    const comp = fixture.componentInstance;

    const loan = {
      loanId: 10,
      loanNumber: 'LN-2026-010',
      copyId: 1,
      memberId: 1,
      issueDate: '2026-12-01',
      dueDate: '2026-12-23', // 22 days -> +7 extended beyond 15-day default
      returnDate: null,
      loanStatus: 'ACTIVE' as const,
    };
    expect(comp.extensionDays(loan)).toBe(7);

    // Reject due date not after current dueDate
    comp.extendingLoan = { ...loan };
    comp.extendDateInput = '2026-12-23';
    comp.confirmExtend();
    expect(comp.formError).toContain('after the current due date');

    // Valid extension sends PUT
    comp.applyExtendPreset(7);
    expect(comp.extendDateInput).toBe('2026-12-30');
    comp.confirmExtend();
    const put = httpMock.expectOne(`${environment.apiBaseUrl}/loans/10`);
    expect(put.request.method).toBe('PUT');
    expect(put.request.body.dueDate).toBe('2026-12-30');
    put.flush({ ...loan, dueDate: '2026-12-30' });
    httpMock.expectOne(`${environment.apiBaseUrl}/loans`).flush([{ ...loan, dueDate: '2026-12-30' }]);
  });
});
