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
  editionCount?: number;
}

export interface LookupResult {
  candidates: BookCandidate[];
  error?: string;
}

export interface ParsedBookQuery {
  raw: string;
  isIsbn: boolean;
  isbn: string;
  title: string;
  exactTitle: boolean;
  authorHint: string;
  genreHint: string;
}

interface ScoredCandidate {
  candidate: BookCandidate;
  rawSubjects: string[];
  score: number;
}

interface OpenLibraryDoc {
  title?: string;
  author_name?: string[];
  publisher?: string[];
  first_publish_year?: number;
  edition_count?: number;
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
  'Romance',
  'Fantasy',
  'Sci-Fi',
  'Mystery & Thriller',
  'Horror',
  'Classics',
  'Biography & Memoir',
  'History',
  'Science',
  'Mathematics',
  'Philosophy',
  'Psychology',
  'Self-Help',
  'Business & Economics',
  'Education',
  'Poetry',
  'Drama',
  'Art & Design',
  'Comics & Graphic Novels',
  'Children & YA',
] as const;

export const CATEGORY_SHELF_PREFIX: Record<string, string> = {
  Technology: 'CS',
  Fiction: 'FIC',
  Romance: 'ROM',
  Fantasy: 'FAN',
  'Sci-Fi': 'SFI',
  'Mystery & Thriller': 'MYS',
  Horror: 'HOR',
  Classics: 'CLA',
  'Biography & Memoir': 'BIO',
  History: 'HIS',
  Science: 'SCI',
  Mathematics: 'MAT',
  Philosophy: 'PHI',
  Psychology: 'PSY',
  'Self-Help': 'SHP',
  'Business & Economics': 'BUS',
  Education: 'EDU',
  Poetry: 'POE',
  Drama: 'DRA',
  'Art & Design': 'ART',
  'Comics & Graphic Novels': 'COM',
  'Children & YA': 'CYA',
};

const LOOKUP_TIMEOUT_MS = 10_000;
const MAX_CANDIDATES = 5;

const GENRE_KEYWORDS = new Set([
  'romance',
  'fiction',
  'non-fiction',
  'nonfiction',
  'sci-fi',
  'scifi',
  'science fiction',
  'fantasy',
  'mystery',
  'thriller',
  'horror',
  'history',
  'historical',
  'science',
  'technology',
  'tech',
  'programming',
  'computer science',
  'software',
  'education',
  'mathematics',
  'math',
  'biography',
  'memoir',
  'classic',
  'classics',
  'poetry',
  'drama',
  'self-help',
  'self help',
  'psychology',
  'philosophy',
  'business',
  'economics',
  'art',
  'design',
  'adventure',
  'crime',
  'young adult',
  'ya',
  'children',
  'comics',
  'graphic novel',
  'manga',
  'reference',
]);

export function normalizeIsbn(raw: string | undefined | null): string {
  return (raw ?? '').replace(/[^0-9Xx]/g, '').toUpperCase();
}

export function isIsbnQuery(query: string): boolean {
  const cleaned = normalizeIsbn(query);
  return /^(?:\d{9}[\dX]|\d{13})$/.test(cleaned);
}

function isGenreToken(text: string): boolean {
  const lower = text.trim().toLowerCase();
  if (GENRE_KEYWORDS.has(lower)) return true;
  return [...GENRE_KEYWORDS].some((kw) => lower === `${kw} novel` || lower === `${kw} book`);
}

export function normalizeExactTitle(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeTitleForMatch(value: string): string {
  return normalizeExactTitle(value).replace(/^(the|a|an)\s+/, '');
}

function normalizeText(value: string): string {
  return normalizeTitleForMatch(value);
}

/** Parses free-form queries like `"Precious Stars"` (exact match),
 *  `White nights, Dostoevsky`, `Metamorphosis by Kafka`,
 *  `Precious Stars, romance`, `Dune, Frank Herbert, sci-fi`, or ISBNs. */
export function parseBookQuery(rawQuery: string): ParsedBookQuery {
  const raw = rawQuery.trim();
  if (isIsbnQuery(raw)) {
    const isbn = normalizeIsbn(raw);
    return { raw, isIsbn: true, isbn, title: '', exactTitle: false, authorHint: '', genreHint: '' };
  }

  // Exact double-quoted title: "Precious Stars", optional ", author" / ", genre" / "by author"
  const quoteMatch = /^[""“]([^""”]+)[""”]\s*(.*)$/.exec(raw);
  if (quoteMatch) {
    const exact = quoteMatch[1].trim();
    const rest = quoteMatch[2].trim();
    let authorHint = '';
    let genreHint = '';

    if (rest.startsWith(',')) {
      const parts = rest
        .slice(1)
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean);
      for (const part of parts) {
        if (!genreHint && isGenreToken(part)) genreHint = part.toLowerCase();
        else if (!authorHint) authorHint = part;
        else if (!genreHint) genreHint = part.toLowerCase();
      }
    } else if (/^by\s+/i.test(rest)) {
      authorHint = rest.replace(/^by\s+/i, '').trim();
    } else if (rest && isGenreToken(rest)) {
      genreHint = rest.toLowerCase();
    } else if (rest) {
      authorHint = rest;
    }

    return {
      raw,
      isIsbn: false,
      isbn: '',
      title: exact,
      exactTitle: true,
      authorHint,
      genreHint,
    };
  }

  // Handle comma-separated hints: "Title, Author", "Title, genre", "Title, Author, genre"
  if (raw.includes(',')) {
    const parts = raw
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    const title = parts[0] ?? raw;
    let authorHint = '';
    let genreHint = '';
    for (const part of parts.slice(1)) {
      if (!genreHint && isGenreToken(part)) {
        genreHint = part.toLowerCase();
      } else if (!authorHint) {
        authorHint = part;
      } else if (!genreHint) {
        genreHint = part.toLowerCase();
      }
    }
    return { raw, isIsbn: false, isbn: '', title, exactTitle: false, authorHint, genreHint };
  }

  // Handle "Title by Author"
  const byMatch = /^(.+?)\s+by\s+([a-zA-Z .'-]{2,})$/i.exec(raw);
  if (byMatch) {
    return {
      raw,
      isIsbn: false,
      isbn: '',
      title: byMatch[1].trim(),
      exactTitle: false,
      authorHint: byMatch[2].trim(),
      genreHint: '',
    };
  }

  return { raw, isIsbn: false, isbn: '', title: raw, exactTitle: false, authorHint: '', genreHint: '' };
}

const CATEGORY_RULES: { category: (typeof CANONICAL_CATEGORIES)[number]; patterns: RegExp[]; weight?: number }[] = [
  {
    category: 'Technology',
    patterns: [/\b(programming|software|computer science|computers?|algorithms?|databases?|web development|networking|java|python|javascript|data science|machine learning|artificial intelligence|devops|cloud computing|cybersecurity|information technology)\b/],
  },
  {
    category: 'Mathematics',
    patterns: [/\b(mathematics|math|calculus|algebra|geometry|statistics|probability|number theory)\b/],
  },
  {
    category: 'Business & Economics',
    patterns: [/\b(business|economics|finance|marketing|management|startups?|entrepreneurship|investing|accounting)\b/],
  },
  {
    category: 'Self-Help',
    patterns: [/\b(self[- ]help|productivity|habits?|personal development|personal growth|motivation|mindfulness)\b/],
  },
  {
    category: 'Psychology',
    patterns: [/\b(psychology|cognitive|behavioral|neuroscience|mental health|psychotherapy|psychoanalysis)\b/],
  },
  {
    category: 'Philosophy',
    patterns: [/\b(philosophy|ethics|metaphysics|existentialism|epistemology|stoicism|logic)\b/],
  },
  {
    category: 'Biography & Memoir',
    patterns: [/\b(biography|biographies|autobiography|memoirs?|diaries|correspondence)\b/],
  },
  {
    category: 'Romance',
    patterns: [/\b(romance|love stories|contemporary romance|historical romance|romantic fiction)\b/],
  },
  {
    category: 'Sci-Fi',
    patterns: [/\b(science fiction|sci[- ]fi|cyberpunk|dystopian|space opera|time travel)\b/],
  },
  {
    category: 'Fantasy',
    patterns: [/\b(fantasy|high fantasy|epic fantasy|urban fantasy|dragons?|sorcery|wizardry)\b/],
  },
  {
    category: 'Mystery & Thriller',
    patterns: [/\b(mystery|detective|crime fiction|thrillers?|suspense|espionage|noir)\b/],
  },
  {
    category: 'Horror',
    patterns: [/\b(horror|horror tales|ghost stories|vampires?|zombies?|occult|gothic fiction|gothic horror)\b/],
    weight: 1,
  },
  {
    category: 'Poetry',
    patterns: [/\b(poetry|poems|verse|sonnets?)\b/],
  },
  {
    category: 'Drama',
    patterns: [/\b(drama|plays|theatre|theater|tragedy|screenplays?)\b/],
  },
  {
    category: 'Comics & Graphic Novels',
    patterns: [/\b(comics|graphic novels?|manga|superhero|comic books?)\b/],
  },
  {
    category: 'Children & YA',
    patterns: [/\b(children'?s fiction|juvenile fiction|young adult|middle grade|picture books?)\b/],
  },
  {
    category: 'Art & Design',
    patterns: [/\b(art history|graphic design|architecture|photography|painting|typography|fine arts?)\b/],
  },
  {
    category: 'Science',
    patterns: [
      /\b(physics|cosmology|cosmologie|astronomy|astrophysics|black holes?|big bang|universe|univers|space and time|relativity|quantum|biology|chemistry|genetics|evolution|natural science|popular science|science)\b/,
    ],
  },
  {
    category: 'History',
    patterns: [/\b(world history|ancient history|medieval history|modern history|history|civilization|empires?|military history|world war)\b/],
  },
  {
    category: 'Education',
    patterns: [/\b(education|teaching|pedagogy|textbooks?|study skills|writing skills|style guides?|english language)\b/],
  },
  {
    category: 'Classics',
    patterns: [/\b(classics?|classic fiction|classic literature|russian literature|german literature|world literature)\b/],
  },
  {
    category: 'Fiction',
    patterns: [/\b(fiction|novels?|short stories|contemporary fiction|literary fiction|bildungsromans?|literature)\b/],
  },
];

/** Scores all categories across subject tags (instead of first-match-wins) so
 *  noisy tags like "Southern Gothic" or "History of..." don't hijack Fiction/Science. */
export function mapToCanonicalCategory(tags: string[] | undefined): string {
  if (!tags || tags.length === 0) return '';

  const scores = new Map<string, number>();
  for (const rawTag of tags) {
    const cleaned = rawTag
      .toLowerCase()
      .replace(/\bsouthern gothic\b/g, ' ')
      .replace(/\b(brief |natural )?history of\b/g, ' ')
      .trim();
    if (!cleaned) continue;

    // Short, clean subject tags carry higher weight than long noisy descriptors
    const tagBonus = cleaned.split(/\s+/).length <= 3 ? 3 : 1;

    for (const rule of CATEGORY_RULES) {
      let matched = false;
      for (const re of rule.patterns) {
        if (re.test(cleaned)) {
          matched = true;
          break;
        }
      }
      if (matched) {
        const pts = tagBonus * (rule.weight ?? 1);
        scores.set(rule.category, (scores.get(rule.category) ?? 0) + pts);
      }
    }
  }

  // Prefer specific Fiction subgenres slightly only when tied closely
  let bestCat = '';
  let bestScore = 0;
  for (const [cat, score] of scores.entries()) {
    if (score > bestScore) {
      bestScore = score;
      bestCat = cat;
    }
  }
  return bestCat;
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

export function suggestShelfLocation(
  category: string,
  existingShelves: string[] = [],
  preferReuse = false,
): string {
  const prefix = CATEGORY_SHELF_PREFIX[category] ?? 'GEN';
  const matches = existingShelves
    .map((s) => new RegExp(`^${prefix}-([A-Z])(\\d+)$`, 'i').exec(s.trim()))
    .filter((m): m is RegExpExecArray => Boolean(m));

  if (preferReuse && matches.length > 0) {
    return `${prefix}-${matches[0][1].toUpperCase()}${matches[0][2]}`;
  }

  let maxIdx = 0;
  for (const m of matches) {
    const letter = m[1].toUpperCase().charCodeAt(0) - 65; // A=0, B=1
    const num = Number(m[2]);
    if (letter === 0 && num > maxIdx) maxIdx = num;
  }
  return `${prefix}-A${maxIdx + 1}`;
}

function isMostlyLatin(value: string): boolean {
  const letters = value.replace(/[^a-zA-Z\u00C0-\u024F\u0400-\u04FF\u0900-\u097F\u4E00-\u9FFF]/g, '');
  if (!letters) return true;
  const latin = value.replace(/[^a-zA-Z\u00C0-\u024F]/g, '').length;
  return latin / letters.length >= 0.6;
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
      return of({ candidates: [], error: 'Enter a book title, author hint, genre, or ISBN.' });
    }

    const parsed = parseBookQuery(query);

    return this.searchOpenLibrary(parsed, false).pipe(
      switchMap((olPrimary) => {
        if (
          olPrimary.scored.length === 0 &&
          !parsed.isIsbn &&
          !parsed.exactTitle &&
          (parsed.authorHint || parsed.genreHint)
        ) {
          return this.searchOpenLibrary(parsed, true);
        }
        return of(olPrimary);
      }),
      switchMap((olResult) => {
        const filteredOl = this.applyExactFilter(olResult.scored, parsed);
        const rankedOl = this.rankAndDedup(filteredOl, parsed);
        const topIncomplete =
          rankedOl.length === 0 || this.isIncompleteCandidate(rankedOl[0]);

        if (!topIncomplete) {
          return of({ candidates: rankedOl.slice(0, MAX_CANDIDATES) });
        }

        return this.searchGoogleBooks(parsed).pipe(
          map((gbResult) => {
            const filteredGb = this.applyExactFilter(gbResult.scored, parsed);
            const combined = this.rankAndDedup(
              [...filteredOl, ...filteredGb],
              parsed,
            ).slice(0, MAX_CANDIDATES);

            if (combined.length > 0) {
              return { candidates: combined };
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
            if (parsed.exactTitle) {
              return {
                candidates: [],
                error: `No exact match found for "${parsed.title}". Fill in details manually or remove quotes to search broadly.`,
              };
            }
            return { candidates: [], error: 'No matching books found.' };
          }),
        );
      }),
    );
  }

  private applyExactFilter(scored: ScoredCandidate[], parsed: ParsedBookQuery): ScoredCandidate[] {
    if (!parsed.exactTitle) return scored;
    const target = normalizeExactTitle(parsed.title);
    return scored.filter((entry) => normalizeExactTitle(entry.candidate.title) === target);
  }

  private searchOpenLibrary(
    parsed: ParsedBookQuery,
    broadFallback: boolean,
  ): Observable<{ scored: ScoredCandidate[]; error?: string }> {
    let params = new HttpParams()
      .set('limit', parsed.exactTitle ? '20' : '12')
      .set('fields', 'key,title,author_name,publisher,first_publish_year,edition_count,isbn,subject,cover_i');

    if (parsed.isIsbn) {
      params = params.set('isbn', parsed.isbn);
    } else if (broadFallback) {
      const q = [parsed.title, parsed.authorHint, parsed.genreHint].filter(Boolean).join(' ');
      params = params.set('q', q);
    } else {
      params = params.set('title', parsed.title);
      if (parsed.authorHint) {
        params = params.set('author', parsed.authorHint);
      }
    }

    return this.http.get<OpenLibraryResponse>(this.openLibraryUrl, { params }).pipe(
      timeout(LOOKUP_TIMEOUT_MS),
      map((res) => {
        const docs = res?.docs ?? [];
        const scored = docs
          .filter((doc) => Boolean(doc.title?.trim()))
          .map((doc): ScoredCandidate => {
            const rawSubjects = doc.subject ?? [];
            const candidate: BookCandidate = {
              isbn: this.pickBestIsbn(doc.isbn),
              title: (doc.title ?? '').trim(),
              authorName: (doc.author_name ?? []).slice(0, 3).join(', ').trim(),
              publisher: (doc.publisher?.[0] ?? '').trim(),
              category: mapToCanonicalCategory(rawSubjects),
              publicationYear: this.parseYear(doc.first_publish_year),
              coverUrl: doc.cover_i
                ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-S.jpg`
                : null,
              source: 'openlibrary',
              editionCount: doc.edition_count ?? 1,
            };
            return { candidate, rawSubjects, score: this.scoreCandidate(candidate, rawSubjects, parsed) };
          });
        return { scored };
      }),
      catchError((err) =>
        of({
          scored: [],
          error: `Open Library: ${this.formatLookupError(err)}`,
        }),
      ),
    );
  }

  private searchGoogleBooks(
    parsed: ParsedBookQuery,
  ): Observable<{ scored: ScoredCandidate[]; error?: string }> {
    let q: string;
    if (parsed.isIsbn) {
      q = `isbn:${parsed.isbn}`;
    } else {
      const titleTerm = parsed.exactTitle ? `intitle:"${parsed.title}"` : `intitle:${parsed.title}`;
      const parts = [titleTerm];
      if (parsed.authorHint) parts.push(`inauthor:${parsed.authorHint}`);
      if (parsed.genreHint) parts.push(`subject:${parsed.genreHint}`);
      q = parts.join('+');
    }

    const params = new HttpParams().set('q', q).set('maxResults', '8');

    return this.http.get<GoogleBooksResponse>(this.googleBooksUrl, { params }).pipe(
      timeout(LOOKUP_TIMEOUT_MS),
      map((res) => {
        const items = res?.items ?? [];
        const scored = items
          .map((item) => item.volumeInfo)
          .filter((info): info is GoogleVolumeInfo => Boolean(info?.title?.trim()))
          .map((info): ScoredCandidate => {
            const rawSubjects = info.categories ?? [];
            const isbnList = (info.industryIdentifiers ?? [])
              .map((id) => id.identifier ?? '')
              .filter(Boolean);
            const rawThumb = info.imageLinks?.smallThumbnail ?? info.imageLinks?.thumbnail ?? null;
            const candidate: BookCandidate = {
              isbn: this.pickBestIsbn(isbnList),
              title: (info.title ?? '').trim(),
              authorName: (info.authors ?? []).slice(0, 3).join(', ').trim(),
              publisher: (info.publisher ?? '').trim(),
              category: mapToCanonicalCategory(rawSubjects),
              publicationYear: this.parseYear(info.publishedDate),
              coverUrl: rawThumb ? rawThumb.replace(/^http:\/\//i, 'https://') : null,
              source: 'google-books',
              editionCount: 2,
            };
            return { candidate, rawSubjects, score: this.scoreCandidate(candidate, rawSubjects, parsed) };
          });
        return { scored };
      }),
      catchError((err) =>
        of({
          scored: [],
          error: `Google Books: ${this.formatLookupError(err)}`,
        }),
      ),
    );
  }

  private scoreCandidate(
    c: BookCandidate,
    rawSubjects: string[],
    parsed: ParsedBookQuery,
  ): number {
    let score = 0;

    if (parsed.isIsbn) {
      if (normalizeIsbn(c.isbn) === parsed.isbn) score += 200;
    } else {
      const qTitle = normalizeText(parsed.title);
      const cTitle = normalizeText(c.title);
      if (cTitle === qTitle) {
        score += 100;
      } else if (cTitle.startsWith(qTitle)) {
        score += 50;
      } else if (qTitle && cTitle.includes(qTitle)) {
        score += 20;
        score -= 15;
      }

      if (parsed.authorHint) {
        const aHint = parsed.authorHint.toLowerCase();
        const cAuth = c.authorName.toLowerCase();
        const tokens = aHint.split(/\s+/).filter((t) => t.length > 1);
        if (cAuth.includes(aHint)) {
          score += 90;
        } else if (tokens.length > 0 && tokens.every((t) => cAuth.includes(t))) {
          score += 75;
        } else if (tokens.some((t) => cAuth.includes(t))) {
          score += 35;
        }
      }

      if (parsed.genreHint) {
        const gHint = parsed.genreHint.toLowerCase();
        const subjectText = `${rawSubjects.join(' ')} ${c.category}`.toLowerCase();
        if (subjectText.includes(gHint)) {
          score += 45;
        } else if (gHint === 'romance' && subjectText.includes('love')) {
          score += 40;
        } else if (mapToCanonicalCategory([gHint]) && c.category === mapToCanonicalCategory([gHint])) {
          score += 25;
        }
      }

      if (isMostlyLatin(parsed.raw) && isMostlyLatin(c.title)) {
        score += 12;
      }
    }

    const eds = Math.max(0, c.editionCount ?? 0);
    score += Math.min(60, Math.log10(eds + 1) * 28);

    if (c.isbn) score += 10;
    if (c.authorName) score += 6;
    if (c.publisher) score += 5;
    if (c.publicationYear) score += 5;
    if (c.category) score += 4;

    return score;
  }

  private rankAndDedup(scored: ScoredCandidate[], parsed: ParsedBookQuery): BookCandidate[] {
    const sorted = [...scored].sort((a, b) => b.score - a.score);
    const seen = new Set<string>();
    const out: BookCandidate[] = [];
    for (const entry of sorted) {
      const c = entry.candidate;
      if (!c.title) continue;
      const key =
        parsed.isIsbn && c.isbn
          ? `isbn:${c.isbn}`
          : `ta:${normalizeText(c.title)}|${normalizeText(c.authorName)}|${c.isbn}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(c);
    }
    return out;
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

  private formatLookupError(err: unknown): string {
    if (err && typeof err === 'object') {
      const e = err as { name?: string; status?: number };
      if (e.name === 'TimeoutError') return 'request timed out';
      if (e.status === 429) return 'rate limit reached (429)';
      if (typeof e.status === 'number' && e.status > 0) return `HTTP ${e.status}`;
      if (e.status === 0) return 'network unavailable';
    }
    return 'unexpected lookup error';
  }
}
