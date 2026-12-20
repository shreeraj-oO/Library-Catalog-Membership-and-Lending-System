import { environment } from '../../../environments/environment';
import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { BookCopy,CopyStatus } from '../models/library.models';

@Injectable({
  providedIn: 'root'
})
export class BookCopiesService {     

  private http = inject(HttpClient);

  private readonly baseUrl = `${environment.apiBaseUrl}/book-copies`;

  // GET: Fetch all book copies
  getAll(status?: CopyStatus, bookId?: number): Observable<BookCopy[]> {
    let params = new HttpParams();

    if (status) {
      params = params.set('status', status);
    }

    if (bookId !== undefined) {
      params = params.set('bookId', bookId);
    }

    return this.http.get<BookCopy[]>(this.baseUrl, { params });
  }

  // GET: Fetch a book copy by ID
  getById(id: number): Observable<BookCopy> {
    return this.http.get<BookCopy>(`${this.baseUrl}/${id}`);
  }

  // POST: Create a new book copy
  create(copy: BookCopy): Observable<BookCopy> {
    return this.http.post<BookCopy>(this.baseUrl, copy);
  }

  // PUT: Update an existing book copy
  update(id: number, copy: BookCopy): Observable<BookCopy> {
    return this.http.put<BookCopy>(`${this.baseUrl}/${id}`, copy);
  }

  // DELETE: Delete a book copy
  delete(id: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }
}
