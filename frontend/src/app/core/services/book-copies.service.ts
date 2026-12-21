import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { BookCopy, CopyStatus } from '../models/library.models';
import { handleHttpError } from './http-error.util';

@Injectable({
  providedIn: 'root',
})
export class BookCopiesService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiBaseUrl}/book-copies`;

  getAll(status?: CopyStatus, bookId?: number): Observable<BookCopy[]> {
    let params = new HttpParams();

    if (status) {
      params = params.set('status', status);
    }

    if (bookId !== undefined) {
      params = params.set('bookId', bookId);
    }

    return this.http
      .get<BookCopy[]>(this.baseUrl, { params })
      .pipe(catchError((err) => handleHttpError(err, 'Failed to load book copies.')));
  }

  getById(id: number): Observable<BookCopy> {
    return this.http
      .get<BookCopy>(`${this.baseUrl}/${id}`)
      .pipe(catchError((err) => handleHttpError(err, `Failed to load book copy #${id}.`)));
  }

  create(copy: BookCopy): Observable<BookCopy> {
    return this.http
      .post<BookCopy>(this.baseUrl, this.toPayload(copy))
      .pipe(catchError((err) => handleHttpError(err, 'Failed to add book copy.')));
  }

  update(id: number, copy: BookCopy): Observable<BookCopy> {
    return this.http
      .put<BookCopy>(`${this.baseUrl}/${id}`, this.toPayload(copy))
      .pipe(catchError((err) => handleHttpError(err, `Failed to update book copy #${id}.`)));
  }

  delete(id: number): Observable<void> {
    return this.http
      .delete<void>(`${this.baseUrl}/${id}`)
      .pipe(catchError((err) => handleHttpError(err, `Failed to delete book copy #${id}.`)));
  }

  private toPayload(copy: BookCopy): Omit<BookCopy, 'copyId'> {
    const notes = copy.conditionNotes?.trim();
    return {
      bookId: Number(copy.bookId),
      accessionNumber: copy.accessionNumber.trim(),
      shelfLocation: copy.shelfLocation.trim(),
      copyStatus: copy.copyStatus,
      conditionNotes: notes ? notes : null,
    };
  }
}
