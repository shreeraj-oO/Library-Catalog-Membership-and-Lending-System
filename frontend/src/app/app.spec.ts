import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { App } from './app';
import { routes } from './app.routes';
import { buildBookBranchLayout } from './features/home/book-branch-layout';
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
    const links = Array.from(compiled.querySelectorAll('.page-nav a')).map((el) =>
      el.textContent?.trim(),
    );
    expect(links).toEqual(['Copies', 'Members', 'Loans', 'Reservations']);
  });

  it('should expose all six navigation links on workspace routes', async () => {
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/books');
    fixture.detectChanges();
    await fixture.whenStable();

    const compiled = fixture.nativeElement as HTMLElement;
    const links = Array.from(compiled.querySelectorAll('.page-nav a')).map((el) =>
      el.textContent?.trim(),
    );
    expect(links).toEqual([
      'Overview',
      'Catalogue',
      'Copies',
      'Members',
      'Loans',
      'Reservations',
    ]);
  });

  it('should dynamically build organic curved branches with distinct dark cyan-green shades', () => {
    const store = TestBed.inject(LibraryStore);
    const initial = buildBookBranchLayout(store.books);
    expect(initial.shownBooks).toBe(store.books.length);
    expect(initial.items.some((item) => item.side === 'left')).toBe(true);
    expect(initial.items.some((item) => item.side === 'right')).toBe(true);
    expect(initial.ambientTwigs.length).toBeGreaterThan(0);
    expect(new Set(initial.items.map((item) => item.color)).size).toBe(store.books.length);

    const updated = buildBookBranchLayout([
      ...store.books,
      {
        bookId: 99,
        isbn: '9780441172719',
        title: 'Dune',
        authorName: 'Frank Herbert',
        publisher: 'Chilton Books',
        category: 'Fiction',
        publicationYear: 1965,
      },
    ]);
    expect(updated.shownBooks).toBe(store.books.length + 1);
    expect(updated.items.some((item) => item.book.title === 'Dune')).toBe(true);
  });
});
