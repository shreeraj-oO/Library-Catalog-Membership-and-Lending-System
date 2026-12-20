import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, throwError } from 'rxjs';
import { Book } from '../models/library.models';
import { environment } from '../../../environments/environment';

export interface BookQueryParams {
  q?: string | null;
  category?: string | null;
}

@Injectable({
  providedIn: 'root',
})
export class BooksService {                       
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiBaseUrl}/books`;

  getAll(params?: BookQueryParams): Observable<Book[]> {
    let httpParams = new HttpParams();

    const q = params?.q?.trim();
    if (q) {
      httpParams = httpParams.set('q', q);
    }

    const category = params?.category?.trim();
    if (category && category !== 'All') {
      httpParams = httpParams.set('category', category);
    }

    return this.http
      .get<Book[]>(this.baseUrl, { params: httpParams })
      .pipe(catchError((err) => this.handleError(err, 'Failed to load books.')));
  }

  getById(id: number): Observable<Book> {
    return this.http
      .get<Book>(`${this.baseUrl}/${id}`)
      .pipe(catchError((err) => this.handleError(err, `Failed to load book #${id}.`)));
  }

  private handleError(error: HttpErrorResponse, fallbackMessage: string): Observable<never> {
    const backendMessage =
      typeof error.error === 'string'
        ? error.error
        : error.error?.message || error.error?.error;

    const message = backendMessage
      ? `${fallbackMessage} (${backendMessage})`
      : `${fallbackMessage} Status: ${error.status || 'network error'}.`;

    return throwError(() => new Error(message));
  }

  create(book: Book): Observable<Book> {
  const payload: Omit<Book, 'bookId'> = {
    isbn: book.isbn.trim(),
    title: book.title.trim(),
    authorName: book.authorName.trim(),
    publisher: book.publisher.trim(),
    category: book.category.trim(),
    publicationYear: Number(book.publicationYear),
  };

  return this.http
    .post<Book>(this.baseUrl, payload)
    .pipe(catchError((err) => this.handleError(err, 'Failed to add book.')));
}

update(id: number, book: Book): Observable<Book> {
  const payload: Omit<Book, 'bookId'> = {
    isbn: book.isbn.trim(),
    title: book.title.trim(),
    authorName: book.authorName.trim(),
    publisher: book.publisher.trim(),
    category: book.category.trim(),
    publicationYear: Number(book.publicationYear),
  };

  return this.http
    .put<Book>(`${this.baseUrl}/${id}`, payload)
    .pipe(catchError((err) => this.handleError(err, `Failed to update book #${id}.`)));
}

delete(id: number): Observable<void> {
  return this.http
    .delete<void>(`${this.baseUrl}/${id}`)
    .pipe(catchError((err) => this.handleError(err, `Failed to delete book #${id}.`)));
}
}