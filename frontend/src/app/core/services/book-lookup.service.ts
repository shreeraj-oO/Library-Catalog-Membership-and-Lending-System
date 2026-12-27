import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of, switchMap, timeout } from 'rxjs';
import { Book } from '../models/library.models';

export type LookupSource = 'openlibrary' | 'google-books' | 'manual';

export interface BookCandidate {
  isbn: string;
  title: string;
  authorName: string;
  publisher: string;
  category: string;
  publicationYear: number | null;
  coverUrl?: string | null;
  source: LookupSource;
}

export interface LookupResult {
  candidates: BookCandidate[];
  error?: string;
}

interface OpenLibraryDoc {
  title?: string;
  author_name?: string[];
  publisher?: string[];
  first_publish_year?: number;
  isbn?: string[];
  subject?: string[];
  cover_i?: number;
}

interface OpenLibraryResponse {
  docs?: OpenLibraryDoc[];
}

interface GoogleVolumeInfo {
  title?: string;
  authors?: string[];
  publisher?: string;
  publishedDate?: string;
  industryIdentifiers?: { type?: string; identifier?: string }[];
  categories?: string[];
  imageLinks?: { smallThumbnail?: string; thumbnail?: string };
}

interface GoogleBooksResponse {
  items?: { volumeInfo?: GoogleVolumeInfo }[];
}

export const CANONICAL_CATEGORIES = [
  'Technology',
  'Fiction',
  'Science',
  'History',
  'Education',
] as const;

const LOOKUP_TIMEOUT_MS = 10_000;
const MAX_CANDIDATES = 5;

export function normalizeIsbn(raw: string | undefined | null): string {
  return (raw ?? '').replace(/[^0-9Xx]/g, '').toUpperCase();
}

export function isIsbnQuery(query: string): boolean {
  const cleaned = normalizeIsbn(query);
  return /^(?:\d{9}[\dX]|\d{13})$/.test(cleaned);
}

export function mapToCanonicalCategory(tags: string[] | undefined): string {
  if (!tags || tags.length === 0) return '';
  const joined = tags.join(' ').toLowerCase();
  if (
    /\b(programming|software|computer|algorithm|database|web|network|java|python|javascript|data|machine learning|artificial intelligence|engineering|technology|devops|cloud|cyber)\b/.test(
      joined,
    )
  ) {
    return 'Technology';
  }
  if (/\b(history|historical|civilization|biography|memoir|war|empire|ancient|medieval)\b/.test(joined)) {
    return 'History';
  }
  if (
    /\b(science|physics|biology|chemistry|astronomy|cosmology|genetics|evolution|nature|mathematics|math|neuroscience)\b/.test(
      joined,
    )
  ) {
    return 'Science';
  }
  if (/\b(education|learning|teaching|study|pedagogy|textbook|writing|style|reference|psychology|self-help|productivity|habit)\b/.test(joined)) {
    return 'Education';
  }
  if (/\b(fiction|novel|fantasy|sci-fi|science fiction|mystery|thriller|romance|classic|literature|poetry|drama)\b/.test(joined)) {
    return 'Fiction';
  }
  return '';
}

export function validateBookFields(book: {
  isbn: string;
  title: string;
  authorName: string;
  publisher: string;
  category: string;
  publicationYear: number | null;
}): string[] {
  const issues: string[] = [];
  const isbn = book.isbn.trim();
  const title = book.title.trim();
  const author = book.authorName.trim();
  const publisher = book.publisher.trim();
  const category = book.category.trim();
  const year = book.publicationYear;

  if (!isbn) issues.push('Missing ISBN');
  else if (isbn.length > 20) issues.push('ISBN exceeds 20 characters');

  if (!title) issues.push('Missing title');
  else if (title.length > 255) issues.push('Title exceeds 255 characters');

  if (!author) issues.push('Missing author');
  else if (author.length > 200) issues.push('Author exceeds 200 characters');

  if (!publisher) issues.push('Missing publisher');
  else if (publisher.length > 150) issues.push('Publisher exceeds 150 characters');

  if (!category) issues.push('Missing category');
  else if (category.length > 100) issues.push('Category exceeds 100 characters');

  if (year === null || !Number.isInteger(year) || year < 1000 || year > 2100) {
    issues.push('Year must be between 1000 and 2100');
  }

  return issues;
}

export function toBookPayload(candidate: BookCandidate): Book {
  return {
    isbn: candidate.isbn.trim(),
    title: candidate.title.trim(),
    authorName: candidate.authorName.trim(),
    publisher: candidate.publisher.trim(),
    category: candidate.category.trim(),
    publicationYear: Number(candidate.publicationYear),
  };
}

@Injectable({
  providedIn: 'root',
})
export class BookLookupService {
  private readonly http = inject(HttpClient);
  private readonly openLibraryUrl = 'https://openlibrary.org/search.json';
  private readonly googleBooksUrl = 'https://www.googleapis.com/books/v1/volumes';

  lookup(rawQuery: string): Observable<LookupResult> {
    const query = rawQuery.trim();
    if (!query) {
      return of({ candidates: [], error: 'Enter a book title or ISBN.' });
    }

    const isbnMode = isIsbnQuery(query);
    const cleanedQuery = isbnMode ? normalizeIsbn(query) : query;

    return this.searchOpenLibrary(cleanedQuery, isbnMode).pipe(
      switchMap((olResult) => {
        const needsFallback =
          olResult.candidates.length === 0 ||
          this.isIncompleteCandidate(olResult.candidates[0]);

        if (!needsFallback) {
          return of(olResult);
        }

        return this.searchGoogleBooks(cleanedQuery, isbnMode).pipe(
          map((gbResult) => {
            const merged = this.deduplicateCandidates([
              ...olResult.candidates,
              ...gbResult.candidates,
            ]).slice(0, MAX_CANDIDATES);

            if (merged.length > 0) {
              return { candidates: merged };
            }

            if (olResult.error && gbResult.error) {
              return {
                candidates: [],
                error: `Metadata lookup failed (${olResult.error}; ${gbResult.error}).`,
              };
            }
            if (olResult.error || gbResult.error) {
              return {
                candidates: [],
                error: `Metadata lookup failed (${olResult.error ?? gbResult.error}).`,
              };
            }
            return { candidates: [], error: 'No matching books found.' };
          }),
        );
      }),
    );
  }

  private searchOpenLibrary(query: string, isIsbn: boolean): Observable<LookupResult> {
    const params = new HttpParams()
      .set(isIsbn ? 'isbn' : 'title', query)
      .set('limit', '6')
      .set('fields', 'key,title,author_name,publisher,first_publish_year,isbn,subject,cover_i');

    return this.http.get<OpenLibraryResponse>(this.openLibraryUrl, { params }).pipe(
      timeout(LOOKUP_TIMEOUT_MS),
      map((res) => {
        const docs = res?.docs ?? [];
        const candidates = docs.map((doc): BookCandidate => {
          const isbn = this.pickBestIsbn(doc.isbn);
          return {
            isbn,
            title: (doc.title ?? '').trim(),
            authorName: (doc.author_name ?? []).slice(0, 3).join(', ').trim(),
            publisher: (doc.publisher?.[0] ?? '').trim(),
            category: mapToCanonicalCategory(doc.subject),
            publicationYear: this.parseYear(doc.first_publish_year),
            coverUrl: doc.cover_i
              ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-S.jpg`
              : null,
            source: 'openlibrary',
          };
        });
        return { candidates: this.deduplicateCandidates(candidates).slice(0, MAX_CANDIDATES) };
      }),
      catchError((err) =>
        of({
          candidates: [],
          error: `Open Library: ${this.formatLookupError(err)}`,
        }),
      ),
    );
  }

  private searchGoogleBooks(query: string, isIsbn: boolean): Observable<LookupResult> {
    const q = isIsbn ? `isbn:${query}` : `intitle:${query}`;
    const params = new HttpParams().set('q', q).set('maxResults', '5');

    return this.http.get<GoogleBooksResponse>(this.googleBooksUrl, { params }).pipe(
      timeout(LOOKUP_TIMEOUT_MS),
      map((res) => {
        const items = res?.items ?? [];
        const candidates = items
          .map((item) => item.volumeInfo)
          .filter((info): info is GoogleVolumeInfo => Boolean(info))
          .map((info): BookCandidate => {
            const isbnList = (info.industryIdentifiers ?? [])
              .map((id) => id.identifier ?? '')
              .filter(Boolean);
            const rawThumb = info.imageLinks?.smallThumbnail ?? info.imageLinks?.thumbnail ?? null;
            return {
              isbn: this.pickBestIsbn(isbnList),
              title: (info.title ?? '').trim(),
              authorName: (info.authors ?? []).slice(0, 3).join(', ').trim(),
              publisher: (info.publisher ?? '').trim(),
              category: mapToCanonicalCategory(info.categories),
              publicationYear: this.parseYear(info.publishedDate),
              coverUrl: rawThumb ? rawThumb.replace(/^http:\/\//i, 'https://') : null,
              source: 'google-books',
            };
          });
        return { candidates: this.deduplicateCandidates(candidates).slice(0, MAX_CANDIDATES) };
      }),
      catchError((err) =>
        of({
          candidates: [],
          error: `Google Books: ${this.formatLookupError(err)}`,
        }),
      ),
    );
  }

  private pickBestIsbn(list: string[] | undefined): string {
    if (!list || list.length === 0) return '';
    const cleaned = list.map(normalizeIsbn).filter((s) => s.length > 0 && s.length <= 20);
    return cleaned.find((s) => s.length === 13) ?? cleaned.find((s) => s.length === 10) ?? cleaned[0] ?? '';
  }

  private parseYear(value: number | string | undefined): number | null {
    if (typeof value === 'number' && Number.isInteger(value) && value >= 1000 && value <= 2100) {
      return value;
    }
    if (typeof value === 'string') {
      const m = /^(\d{4})/.exec(value.trim());
      if (m) {
        const y = Number(m[1]);
        if (y >= 1000 && y <= 2100) return y;
      }
    }
    return null;
  }

  private isIncompleteCandidate(c: BookCandidate): boolean {
    return !c.isbn || !c.publisher || !c.publicationYear || !c.authorName || !c.category;
  }

  private deduplicateCandidates(candidates: BookCandidate[]): BookCandidate[] {
    const seen = new Set<string>();
    const out: BookCandidate[] = [];
    for (const c of candidates) {
      if (!c.title) continue;
      const key = c.isbn
        ? `isbn:${c.isbn}`
        : `ta:${c.title.toLowerCase()}|${c.authorName.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(c);
    }
    return out;
  }

  private formatLookupError(err: unknown): string {
    if (err && typeof err === 'object') {
      const e = err as { name?: string; status?: number; message?: string };
      if (e.name === 'TimeoutError') return 'request timed out';
      if (e.status === 429) return 'rate limit reached (429)';
      if (typeof e.status === 'number' && e.status > 0) return `HTTP ${e.status}`;
      if (e.status === 0) return 'network unavailable';
    }
    return 'unexpected lookup error';
  }
}
