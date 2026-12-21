import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Book } from '../models/library.models';
import { handleHttpError } from './http-error.util';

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
      .pipe(catchError((err) => handleHttpError(err, 'Failed to load books.')));
  }

  getById(id: number): Observable<Book> {
    return this.http
      .get<Book>(`${this.baseUrl}/${id}`)
      .pipe(catchError((err) => handleHttpError(err, `Failed to load book #${id}.`)));
  }

  create(book: Book): Observable<Book> {
    return this.http
      .post<Book>(this.baseUrl, this.toPayload(book))
      .pipe(catchError((err) => handleHttpError(err, 'Failed to add book.')));
  }

  update(id: number, book: Book): Observable<Book> {
    return this.http
      .put<Book>(`${this.baseUrl}/${id}`, this.toPayload(book))
      .pipe(catchError((err) => handleHttpError(err, `Failed to update book #${id}.`)));
  }

  delete(id: number): Observable<void> {
    return this.http
      .delete<void>(`${this.baseUrl}/${id}`)
      .pipe(catchError((err) => handleHttpError(err, `Failed to delete book #${id}.`)));
  }

  private toPayload(book: Book): Omit<Book, 'bookId'> {
    return {
      isbn: book.isbn.trim(),
      title: book.title.trim(),
      authorName: book.authorName.trim(),
      publisher: book.publisher.trim(),
      category: book.category.trim(),
      publicationYear: Number(book.publicationYear),
    };
  }
}
