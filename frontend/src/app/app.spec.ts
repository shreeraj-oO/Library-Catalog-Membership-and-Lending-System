import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { App } from './app';
import { routes } from './app.routes';
import { MAX_BRANCH_BOOKS, buildBookBranchLayout } from './features/home/book-branch-layout';
import { LibraryStore } from './core/library-store';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter(routes)],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('should render the four borderless bottom links on the home page', async () => {
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/overview');
    fixture.detectChanges();
    await fixture.whenStable();

    const compiled = fixture.nativeElement as HTMLElement;
    const links = Array.from(compiled.querySelectorAll('.page-nav .nav-links a')).map((el) =>
      el.textContent?.trim(),
    );
    expect(links).toEqual(['Copies', 'Members', 'Loans', 'Reservations']);
    expect(compiled.querySelector('.back-link')).toBeNull();
  });

  it('should show ← BACK on the left and five section links on workspace routes', async () => {
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/books');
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

    // Exceed hard branch cap to ensure overcrowding is prevented
    const manyBooks = Array.from({ length: 14 }, (_, i) => ({
      bookId: i + 1,
      isbn: `97800000000${i}`,
      title: `Book Title ${i + 1}`,
      authorName: 'Author',
      publisher: 'Press',
      category: 'Fiction',
      publicationYear: 2020,
    }));
    const capped = buildBookBranchLayout(manyBooks);
    expect(capped.shownBooks).toBe(MAX_BRANCH_BOOKS);
    expect(capped.hiddenCount).toBe(14 - MAX_BRANCH_BOOKS);
  });
});
