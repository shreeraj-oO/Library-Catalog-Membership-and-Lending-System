import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { environment } from '../environments/environment';
import { App } from './app';
import { routes } from './app.routes';
import { MAX_BRANCH_BOOKS, buildBookBranchLayout } from './features/home/book-branch-layout';
import { LibraryStore } from './core/library-store';

describe('App', () => {
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('should render the four borderless bottom links on the home page', async () => {
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    const store = TestBed.inject(LibraryStore);
    await router.navigateByUrl('/overview');
    fixture.detectChanges();

    httpMock.expectOne(`${environment.apiBaseUrl}/books`).flush(store.books);
    httpMock.expectOne(`${environment.apiBaseUrl}/book-copies`).flush(store.copies);
    httpMock.expectOne(`${environment.apiBaseUrl}/loans`).flush(store.loans);
    fixture.detectChanges();
    await fixture.whenStable();

    const compiled = fixture.nativeElement as HTMLElement;
    const links = Array.from(compiled.querySelectorAll('.page-nav .nav-links a')).map((el) =>
      el.textContent?.trim(),
    );
    expect(links).toEqual(['Copies', 'Members', 'Loans', 'Reservations']);
    expect(compiled.querySelector('.back-link')).toBeNull();

    const stats = Array.from(compiled.querySelectorAll('.folio-stat')).map((el) => ({
      value: el.querySelector('.folio-stat-value')?.textContent?.trim(),
      label: el.querySelector('.folio-stat-label')?.textContent?.trim(),
    }));
    expect(stats).toEqual([
      { value: '2', label: 'Available Copies' },
      { value: '0', label: 'Active Loans' },
      { value: '1', label: 'Overdue' },
    ]);
  });

  it('should show ← BACK on the left and five section links on workspace routes', async () => {
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    const store = TestBed.inject(LibraryStore);
    await router.navigateByUrl('/books');
    fixture.detectChanges();

    httpMock.expectOne(`${environment.apiBaseUrl}/books`).flush(store.books);
    httpMock.expectOne(`${environment.apiBaseUrl}/book-copies`).flush(store.copies);
    fixture.detectChanges();
    await fixture.whenStable();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.back-link')?.textContent?.trim()).toBe('← BACK');
    const links = Array.from(compiled.querySelectorAll('.page-nav .nav-links a')).map((el) =>
      el.textContent?.trim(),
    );
    expect(links).toEqual(['Catalogue', 'Copies', 'Members', 'Loans', 'Reservations']);
  });

  it('should build pure letter-only curved branches capped at MAX_BRANCH_BOOKS', () => {
    const store = TestBed.inject(LibraryStore);
    const initial = buildBookBranchLayout(store.books);
    expect(initial.shownBooks).toBe(store.books.length);
    expect(initial.items.some((item) => item.side === 'left')).toBe(true);
    expect(initial.items.some((item) => item.side === 'right')).toBe(true);
    expect(initial.items.every((item) => item.glyphs.length > 0)).toBe(true);
    expect(new Set(initial.items.map((item) => item.color)).size).toBe(store.books.length);

    // Exceed hard branch cap (15) to verify asymmetric cap and cycling batches
    const manyBooks = Array.from({ length: 20 }, (_, i) => ({
      bookId: i + 1,
      isbn: `97800000000${i}`,
      title: `Book Title ${i + 1}`,
      authorName: 'Author',
      publisher: 'Press',
      category: 'Fiction',
      publicationYear: 2020,
    }));
    const batch0 = buildBookBranchLayout(manyBooks, undefined, 0);
    expect(batch0.shownBooks).toBe(MAX_BRANCH_BOOKS);
    expect(batch0.hiddenCount).toBe(20 - MAX_BRANCH_BOOKS);
    expect(batch0.batchCount).toBe(2);

    const batch1 = buildBookBranchLayout(manyBooks, undefined, 1);
    expect(batch1.batchIndex).toBe(1);
    expect(batch1.shownBooks).toBe(5);
    expect(batch1.items.every((b) => !batch0.items.some((a) => a.bookId === b.bookId))).toBe(true);
  });

  it('should enforce backend-matched loan issue, return, damaged, and delete rules', () => {
    const store = TestBed.inject(LibraryStore);
    // Copy 2 is AVAILABLE, Member 2 is ACTIVE
    const issued = store.saveLoan({
      loanNumber: 'LN-TEST-001',
      copyId: 2,
      memberId: 2,
      issueDate: '2026-12-01',
      dueDate: '2026-12-10',
      loanStatus: 'ACTIVE',
    });
    expect(issued.ok).toBe(true);
    expect(store.copyById(2)?.copyStatus).toBe('ISSUED');

    const newLoan = store.loans.find((l) => l.loanNumber === 'LN-TEST-001')!;
    // Cannot delete an unreturned loan
    expect(store.removeLoan(newLoan.loanId!).ok).toBe(false);

    // Return damaged -> flips copy to MAINTENANCE
    const ret = store.returnLoan(newLoan.loanId!, '2026-12-05', true);
    expect(ret.ok).toBe(true);
    expect(store.copyById(2)?.copyStatus).toBe('MAINTENANCE');

    // Now returned loan can be deleted
    expect(store.removeLoan(newLoan.loanId!).ok).toBe(true);
  });

  it('should enforce copy, member history, and reservation parity guards from origin/main', () => {
    const store = TestBed.inject(LibraryStore);

    // Cannot create a copy directly as ISSUED
    expect(
      store.saveCopy({
        bookId: 1,
        accessionNumber: 'ACC-9999',
        shelfLocation: 'CS-Z9',
        copyStatus: 'ISSUED',
      }).ok,
    ).toBe(false);

    // Cannot change copy 1 away from ISSUED while loan 1 is open
    const copy1 = store.copyById(1)!;
    expect(store.saveCopy({ ...copy1, copyStatus: 'AVAILABLE' }).ok).toBe(false);

    // Issue + return loan on copy 3, then deleting copy 3 or member 2 should be blocked due to history
    const issued = store.saveLoan({
      loanNumber: 'LN-HIST-001',
      copyId: 3,
      memberId: 2,
      issueDate: '2026-12-01',
      dueDate: '2026-12-10',
      loanStatus: 'ACTIVE',
    });
    expect(issued.ok).toBe(true);
    const histLoan = store.loans.find((l) => l.loanNumber === 'LN-HIST-001')!;
    expect(store.returnLoan(histLoan.loanId!, '2026-12-04', false).ok).toBe(true);
    expect(store.removeCopy(3).ok).toBe(false);
    expect(store.removeMember(2).ok).toBe(false);

    // Cannot create reservation for INACTIVE member (member 3)
    expect(
      store.saveReservation({
        bookId: 2,
        memberId: 3,
        reservationDate: '2026-12-10',
        expiryDate: '2026-12-17',
        reservationStatus: 'ACTIVE',
      }).ok,
    ).toBe(false);

    // Cannot create duplicate ACTIVE reservation for member 2 + book 1 (reservation 1 is ACTIVE)
    expect(
      store.saveReservation({
        bookId: 1,
        memberId: 2,
        reservationDate: '2026-12-11',
        expiryDate: '2026-12-18',
        reservationStatus: 'ACTIVE',
      }).ok,
    ).toBe(false);
  });
});
