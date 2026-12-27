import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../environments/environment';
import { routes } from '../../app.routes';
import { LibraryStore } from '../../core/library-store';
import {
  BookLookupService,
  CANONICAL_CATEGORIES,
  isIsbnQuery,
  mapToCanonicalCategory,
  parseBookQuery,
  suggestShelfLocation,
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
        category: 'Self-Help',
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

  it('parses Title/Author/Genre/by queries and ranks Kafka above obscure Metamorphosis hits', () => {
    expect(parseBookQuery('White nights, Dostoevsky')).toEqual(
      expect.objectContaining({ title: 'White nights', authorHint: 'Dostoevsky', genreHint: '' }),
    );
    expect(parseBookQuery('Precious Stars, romance')).toEqual(
      expect.objectContaining({ title: 'Precious Stars', authorHint: '', genreHint: 'romance' }),
    );
    expect(parseBookQuery('Metamorphosis by Kafka')).toEqual(
      expect.objectContaining({ title: 'Metamorphosis', authorHint: 'Kafka', genreHint: '' }),
    );

    let ranked: { title: string; authorName: string }[] = [];
    lookupService.lookup('Metamorphosis').subscribe((res) => (ranked = res.candidates));

    httpMock
      .expectOne((req) => req.url.startsWith('https://openlibrary.org/search.json'))
      .flush({
        docs: [
          {
            title: "David Kibbe's metamorphosis",
            author_name: ['David Kibbe'],
            publisher: ['Atheneum'],
            first_publish_year: 1987,
            edition_count: 1,
            isbn: ['9780689118470'],
            subject: ['Beauty'],
          },
          {
            title: 'Metamorphosis',
            author_name: ['Franz Kafka'],
            publisher: ['Penguin Classics'],
            first_publish_year: 1915,
            edition_count: 15,
            isbn: ['9781979026710'],
            subject: ['Fiction', 'Classics'],
          },
        ],
      });

    expect(ranked[0].authorName).toBe('Franz Kafka');
  });

  it('leaves multi-match candidates unchecked and allows clicking option 0 to confirm', () => {
    const store = TestBed.inject(LibraryStore);
    const fixture = TestBed.createComponent(BatchAdd);
    const comp = fixture.componentInstance;
    fixture.detectChanges();
    flushInitialSnapshots(store);

    const row = comp.bookRows[0];
    row.query = 'Metamorphosis by Kafka';
    comp.triggerBookLookup(row);

    const olReq = httpMock.expectOne((req) => req.url.startsWith('https://openlibrary.org/search.json'));
    expect(olReq.request.params.get('title')).toBe('Metamorphosis');
    expect(olReq.request.params.get('author')).toBe('Kafka');
    olReq.flush({
      docs: [
        {
          title: 'Metamorphosis',
          author_name: ['Franz Kafka'],
          publisher: ['Penguin Classics'],
          first_publish_year: 1915,
          edition_count: 15,
          isbn: ['9781979026710'],
          subject: ['Fiction'],
        },
        {
          title: 'Metamorphosis Annotated',
          author_name: ['Franz Kafka'],
          publisher: ['Indie'],
          first_publish_year: 2020,
          edition_count: 31,
          isbn: ['9798537215806'],
          subject: ['Fiction'],
        },
      ],
    });

    expect(row.selectedCandidateIdx).toBe(-1);
    expect(row.status).toBe('conflict');

    // Selecting option 0 confirms the match and turns row ready
    comp.selectCandidate(row, 0);
    expect(row.selectedCandidateIdx).toBe(0);
    expect(row.confirmedCandidate).toBe(true);
    expect(row.status).toBe('ready');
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
    r2.copiesCount = 2;
    comp.onBookFieldChange(r2);
    expect(r2.shelfLocation).toBe('CS-A5');
    expect(r2.status).toBe('ready');

    comp.onDoneClick();
    expect(comp.showConflictModal).toBe(true);
    expect(comp.canCommit).toBe(false);

    // Skip the DB duplicate row -> Apply & return to list does NOT auto-save
    comp.toggleSkip(r1);
    expect(comp.canCommit).toBe(true);
    comp.applyModalAndReturn();
    expect(comp.showConflictModal).toBe(false);
    httpMock.expectNone(`${environment.apiBaseUrl}/books`);

    // Explicit Done commits r2 (book + 2 physical copies)
    comp.onDoneClick();
    const post = httpMock.expectOne(`${environment.apiBaseUrl}/books`);
    expect(post.request.method).toBe('POST');
    expect(post.request.body.isbn).toBe('9780134757599');
    post.flush({ ...post.request.body, bookId: 99 });

    const copyPosts = httpMock.match(`${environment.apiBaseUrl}/book-copies`);
    expect(copyPosts.length).toBe(2);
    expect(copyPosts[0].request.body.accessionNumber).toBe('ACC-1005');
    expect(copyPosts[1].request.body.accessionNumber).toBe('ACC-1006');
    expect(copyPosts[0].request.body.shelfLocation).toBe('CS-A5');
    copyPosts[0].flush({ ...copyPosts[0].request.body, copyId: 201 });
    copyPosts[1].flush({ ...copyPosts[1].request.body, copyId: 202 });

    expect(comp.bannerSuccess).toContain('Saved 1 book and 2 physical copies');
  });

  it('supports exact quoted title search, expanded categories, and auto-shelf suggestions', () => {
    expect(CANONICAL_CATEGORIES.length).toBeGreaterThanOrEqual(20);
    expect(CANONICAL_CATEGORIES).toContain('Romance');
    expect(suggestShelfLocation('Romance', ['CS-A1'])).toBe('ROM-A1');
    expect(suggestShelfLocation('Technology', ['CS-A1'])).toBe('CS-A2');

    const parsed = parseBookQuery('"Precious Stars"');
    expect(parsed.exactTitle).toBe(true);
    expect(parsed.title).toBe('Precious Stars');

    let resError: string | undefined;
    let resCandidates: unknown[] = [];
    lookupService.lookup('"Precious Stars"').subscribe((res) => {
      resError = res.error;
      resCandidates = res.candidates;
    });

    httpMock
      .expectOne((req) => req.url.startsWith('https://openlibrary.org/search.json'))
      .flush({
        docs: [
          {
            title: 'Precious Momts Brightest Star',
            author_name: ['Samuel J. Butcher'],
            publisher: ['Golden Books'],
            first_publish_year: 1993,
            isbn: ['9780307057020'],
          },
        ],
      });
    httpMock
      .expectOne((req) => req.url.startsWith('https://www.googleapis.com/books/v1/volumes'))
      .flush({ items: [] });

    expect(resCandidates.length).toBe(0);
    expect(resError).toContain('No exact match found for "Precious Stars"');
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

  it('scores category tags cleanly so Southern Gothic and Brief History do not hijack Fiction/Science', () => {
    expect(
      mapToCanonicalCategory([
        'Southern Gothic',
        'fiction',
        'fiction classics',
        'contemporary fiction',
      ]),
    ).toBe('Fiction');

    expect(
      mapToCanonicalCategory([
        'Cosmologie',
        'Cosmology',
        'Universe',
        'Physics',
        'Big Bang',
        'Space and time',
        'History of science',
      ]),
    ).toBe('Science');
  });

  it('flags different-edition title+author matches as already in catalogue and reuses DB shelf/category', () => {
    const store = TestBed.inject(LibraryStore);
    const fixture = TestBed.createComponent(BatchAdd);
    const comp = fixture.componentInstance;
    fixture.detectChanges();

    httpMock.expectOne(`${environment.apiBaseUrl}/books`).flush([
      {
        bookId: 12,
        isbn: '978-0061120084',
        title: 'To Kill a Mockingbird',
        authorName: 'Harper Lee',
        publisher: 'Harper Perennial',
        category: 'Fiction',
        publicationYear: 1960,
      },
    ]);
    httpMock.expectOne(`${environment.apiBaseUrl}/book-copies`).flush([
      {
        copyId: 20,
        bookId: 12,
        accessionNumber: 'ACC-1020',
        shelfLocation: 'FIC-A3',
        copyStatus: 'AVAILABLE',
        conditionNotes: '',
      },
    ]);
    httpMock.expectOne(`${environment.apiBaseUrl}/members`).flush(store.members);
    httpMock.expectOne(`${environment.apiBaseUrl}/loans`).flush(store.loans);
    httpMock.expectOne(`${environment.apiBaseUrl}/reservations`).flush(store.reservations);

    const row = comp.bookRows[0];
    row.query = 'To Kill a Mockingbird';
    comp.onBookQueryBlur(row);

    const olReq = httpMock.expectOne((req) => req.url.startsWith('https://openlibrary.org/search.json'));
    olReq.flush({
      docs: [
        {
          title: 'To Kill a Mockingbird',
          author_name: ['Harper Lee'],
          publisher: ['Grand Central Publishing'],
          first_publish_year: 1988,
          edition_count: 50,
          // Different edition ISBN than DB's 978-0061120084
          isbn: ['9780446310789'],
          subject: ['Southern Gothic', 'fiction', 'fiction classics'],
        },
      ],
    });

    expect(row.status).toBe('conflict');
    expect(row.category).toBe('Fiction');
    expect(row.shelfLocation).toBe('FIC-A3');
    expect(row.issues.some((i) => i.includes('Already in catalogue'))).toBe(true);
    expect(row.issues.some((i) => i.includes('FIC-A3'))).toBe(true);
    expect(row.issues.some((i) => i.includes('Copies tab'))).toBe(true);

    // Calling blur again with the same query must NOT trigger a duplicate API call
    comp.onBookQueryBlur(row);
    httpMock.expectNone((req) => req.url.startsWith('https://openlibrary.org/search.json'));
  });
});
