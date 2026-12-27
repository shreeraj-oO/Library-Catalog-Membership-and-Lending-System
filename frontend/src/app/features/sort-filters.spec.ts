import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { environment } from '../../environments/environment';
import { routes } from '../app.routes';
import { Books } from './books/books';
import { Records } from './records/records';

describe('Granular sort filters', () => {
  async function setup(kind?: 'copies' | 'loans' | 'reservations') {
    const providers = [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()];
    if (kind) {
      providers.push({
        provide: ActivatedRoute,
        useValue: {
          data: of({ kind, title: kind, section: 'Test' }),
          snapshot: { data: { kind, title: kind, section: 'Test' }, queryParamMap: new Map() },
          queryParamMap: of({ get: () => null }),
        },
      } as never);
    }
    await TestBed.configureTestingModule({
      imports: [Books, Records],
      providers,
    }).compileComponents();
    return TestBed.inject(HttpTestingController);
  }

  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
  });

  it('sorts Books by publication year and total copies (asc/desc) and resets cleanly', async () => {
    const httpMock = await setup();
    const fixture = TestBed.createComponent(Books);
    const comp = fixture.componentInstance;
    fixture.detectChanges();

    httpMock.expectOne(`${environment.apiBaseUrl}/books`).flush([
      { bookId: 1, isbn: '1', title: 'Alpha', authorName: 'A', publisher: 'P', category: 'Fiction', publicationYear: 2020 },
      { bookId: 2, isbn: '2', title: 'Beta', authorName: 'B', publisher: 'P', category: 'Fiction', publicationYear: 1995 },
      { bookId: 3, isbn: '3', title: 'Gamma', authorName: 'C', publisher: 'P', category: 'Fiction', publicationYear: 2008 },
    ]);
    httpMock.expectOne(`${environment.apiBaseUrl}/book-copies`).flush([
      { copyId: 10, bookId: 1, accessionNumber: 'ACC-1', shelfLocation: 'A1', copyStatus: 'AVAILABLE' },
      { copyId: 11, bookId: 3, accessionNumber: 'ACC-2', shelfLocation: 'A2', copyStatus: 'AVAILABLE' },
      { copyId: 12, bookId: 3, accessionNumber: 'ACC-3', shelfLocation: 'A2', copyStatus: 'ISSUED' },
      { copyId: 13, bookId: 3, accessionNumber: 'ACC-4', shelfLocation: 'A2', copyStatus: 'AVAILABLE' },
    ]);

    comp.sortBy = 'year-asc';
    expect(comp.activeFilterCount).toBe(1);
    expect(comp.filteredBooks.map((b) => b.bookId)).toEqual([2, 3, 1]);

    comp.sortBy = 'year-desc';
    expect(comp.filteredBooks.map((b) => b.bookId)).toEqual([1, 3, 2]);

    comp.sortBy = 'copies-asc';
    expect(comp.filteredBooks.map((b) => b.bookId)).toEqual([2, 1, 3]);

    comp.sortBy = 'copies-desc';
    expect(comp.filteredBooks.map((b) => b.bookId)).toEqual([3, 1, 2]);

    comp.resetFilters();
    expect(comp.sortBy).toBe('default');
    expect(comp.activeFilterCount).toBe(0);
  });

  it('sorts Copies by book year and total copy count (asc/desc)', async () => {
    const httpMock = await setup('copies');
    const fixture = TestBed.createComponent(Records);
    const comp = fixture.componentInstance;
    fixture.detectChanges();

    httpMock.expectOne(`${environment.apiBaseUrl}/book-copies`).flush([
      { copyId: 1, bookId: 1, accessionNumber: 'ACC-1', shelfLocation: 'A1', copyStatus: 'AVAILABLE' },
      { copyId: 2, bookId: 2, accessionNumber: 'ACC-2', shelfLocation: 'B1', copyStatus: 'AVAILABLE' },
      { copyId: 3, bookId: 2, accessionNumber: 'ACC-3', shelfLocation: 'B1', copyStatus: 'AVAILABLE' },
    ]);
    httpMock.expectOne(`${environment.apiBaseUrl}/loans`).flush([]);
    httpMock.expectOne(`${environment.apiBaseUrl}/members`).flush([]);
    httpMock.expectOne(`${environment.apiBaseUrl}/books`).flush([
      { bookId: 1, isbn: '1', title: 'New Book', authorName: 'A', publisher: 'P', category: 'Fiction', publicationYear: 2022 },
      { bookId: 2, isbn: '2', title: 'Old Book', authorName: 'B', publisher: 'P', category: 'Fiction', publicationYear: 1980 },
    ]);

    comp.copySort = 'year-asc';
    expect(comp.activeFilterCount).toBe(1);
    expect(comp.filteredRows[0].title).toBe('Old Book');

    comp.copySort = 'year-desc';
    expect(comp.filteredRows[0].title).toBe('New Book');

    comp.copySort = 'copies-desc';
    expect(comp.filteredRows.map((r) => r.title)).toEqual(['Old Book', 'Old Book', 'New Book']);

    comp.copySort = 'copies-asc';
    expect(comp.filteredRows[0].title).toBe('New Book');
  });

  it('sorts Loans by issue date and due date (asc/desc)', async () => {
    const httpMock = await setup('loans');
    const fixture = TestBed.createComponent(Records);
    const comp = fixture.componentInstance;
    fixture.detectChanges();

    httpMock.expectOne(`${environment.apiBaseUrl}/loans`).flush([
      { loanId: 1, loanNumber: 'LN-1', copyId: 1, memberId: 1, issueDate: '2026-12-10', dueDate: '2026-12-20', returnDate: null, loanStatus: 'ACTIVE' },
      { loanId: 2, loanNumber: 'LN-2', copyId: 2, memberId: 1, issueDate: '2026-12-01', dueDate: '2026-12-30', returnDate: null, loanStatus: 'ACTIVE' },
      { loanId: 3, loanNumber: 'LN-3', copyId: 3, memberId: 1, issueDate: '2026-12-05', dueDate: '2026-12-15', returnDate: null, loanStatus: 'ACTIVE' },
    ]);
    httpMock.expectOne(`${environment.apiBaseUrl}/book-copies`).flush([]);
    httpMock.expectOne(`${environment.apiBaseUrl}/members`).flush([]);
    httpMock.expectOne(`${environment.apiBaseUrl}/books`).flush([]);

    comp.loanSort = 'issue-asc';
    expect(comp.activeFilterCount).toBe(1);
    expect(comp.filteredRows.map((r) => r.title)).toEqual(['LN-2', 'LN-3', 'LN-1']);

    comp.loanSort = 'issue-desc';
    expect(comp.filteredRows.map((r) => r.title)).toEqual(['LN-1', 'LN-3', 'LN-2']);

    comp.loanSort = 'due-asc';
    expect(comp.filteredRows.map((r) => r.title)).toEqual(['LN-3', 'LN-1', 'LN-2']);

    comp.loanSort = 'due-desc';
    expect(comp.filteredRows.map((r) => r.title)).toEqual(['LN-2', 'LN-1', 'LN-3']);
  });

  it('sorts Reservations by reserved date and expiry date (asc/desc)', async () => {
    const httpMock = await setup('reservations');
    const fixture = TestBed.createComponent(Records);
    const comp = fixture.componentInstance;
    fixture.detectChanges();

    httpMock.expectOne(`${environment.apiBaseUrl}/reservations`).flush([
      { reservationId: 1, bookId: 1, memberId: 1, reservationDate: '2026-12-08', expiryDate: '2026-12-18', reservationStatus: 'ACTIVE' },
      { reservationId: 2, bookId: 2, memberId: 1, reservationDate: '2026-12-02', expiryDate: '2026-12-25', reservationStatus: 'ACTIVE' },
      { reservationId: 3, bookId: 3, memberId: 1, reservationDate: '2026-12-05', expiryDate: '2026-12-12', reservationStatus: 'ACTIVE' },
    ]);
    httpMock.expectOne(`${environment.apiBaseUrl}/members`).flush([]);
    httpMock.expectOne(`${environment.apiBaseUrl}/books`).flush([]);

    comp.reservationSort = 'reserved-asc';
    expect(comp.activeFilterCount).toBe(1);
    expect(comp.filteredRows.map((r) => r.id)).toEqual([2, 3, 1]);

    comp.reservationSort = 'reserved-desc';
    expect(comp.filteredRows.map((r) => r.id)).toEqual([1, 3, 2]);

    comp.reservationSort = 'expiry-asc';
    expect(comp.filteredRows.map((r) => r.id)).toEqual([3, 1, 2]);

    comp.reservationSort = 'expiry-desc';
    expect(comp.filteredRows.map((r) => r.id)).toEqual([2, 1, 3]);
  });
});
