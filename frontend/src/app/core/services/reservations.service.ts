
import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { Reservation, ReservationStatus } from '../models/library.models';

@Injectable({
  providedIn: 'root'
})
export class ReservationsService {

  private readonly http = inject(HttpClient);
  private readonly apiUrl = 'http://localhost:8080/api/reservations';

  // Get all reservations, optionally filtered
  getAll(
    status?: ReservationStatus,
    bookId?: number,
    memberId?: number
  ): Observable<Reservation[]> {

    let params = new HttpParams();

    if (status) {
      params = params.set('status', status);
    }

    if (bookId !== undefined) {
      params = params.set('bookId', bookId);
    }

    if (memberId !== undefined) {
      params = params.set('memberId', memberId);
    }

    return this.http.get<Reservation[]>(this.apiUrl, { params });
  }

  // Get reservation by ID
  getById(id: number): Observable<Reservation> {
    return this.http.get<Reservation>(`${this.apiUrl}/${id}`);
  }

  // Create reservation
  create(reservation: Reservation): Observable<Reservation> {
    return this.http.post<Reservation>(this.apiUrl, reservation);
  }

  // Update reservation
  update(id: number, reservation: Reservation): Observable<Reservation> {
    return this.http.put<Reservation>(`${this.apiUrl}/${id}`, reservation);
  }

  // Delete reservation
  delete(id: number): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${id}`);
  }
}
